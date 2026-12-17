import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { auditEvents, business, counters, orders, products, stockLedger, users, type NamedRef, type PaymentMethod } from "../../drizzle/schema.ts";
import { locations, realtimeOutbox, receiptOrders, reversals, stockBalances } from "../../drizzle/workflow-schema.ts";
import { recordConnectedStock } from "../db/sync-stock.ts";
import { sellableName, soldStockUnits } from "../db/product-units.ts";
import { queueTradingNotice } from "../db/workflow-delivery.ts";
import { allocateSaleTotal, computeOrderTotals, type OrderDiscount } from "./order-totals.ts";
import { databaseErrorCode, isSequentialId, isUuid, recordIdentity, RequestError } from "./rest.controller.ts";
import { staffHas } from "../router/tenant-access.ts";

export class OrderError extends RequestError {
  constructor(message: string, readonly code: string, statusCode: number) {
    super(message, statusCode);
  }
}

type Transaction = Parameters<Parameters<ReturnType<typeof getTradingDatabase>["transaction"]>[0]>[0];
type Order = typeof orders.$inferSelect;
type Product = typeof products.$inferSelect;
type OrderContext = { orderId: string; actor: NamedRef };
type StockReason = "order_confirmed" | "order_cancelled" | "return_restocked" | "order_edited";

async function lockOrder(tx: Transaction, orderId: string) {
  const [order] = await tx.select().from(orders).where(recordIdentity(orders, orderId)).for("update");
  if (!order) throw new OrderError("Order not found", "ORDER_NOT_FOUND", 404);
  return order;
}

export async function settleOrderRefund(orderId: string, refundId: string, actor: NamedRef) {
  return getTradingDatabase().transaction(async tx => {
    const order = await lockOrder(tx, orderId);
    const now = new Date();
    const entry = order.returns.find(item => item.id === refundId);
    const cancellation = refundId === "cancellation" ? order.cancellation : null;
    let changed = false;
    if (entry && entry.refund_minor > 0 && !entry.refund_settled_at) {
      entry.refund_settled_at = now.toISOString();
      changed = true;
    } else if (cancellation && cancellation.refund_due_minor > 0 && !cancellation.refund_settled_at) {
      cancellation.refund_settled_at = now.toISOString();
      changed = true;
    } else if (!entry && !cancellation && isUuid(refundId)) {
      const [reversal] = await tx.select().from(reversals)
        .where(and(eq(reversals.order_id, order.uuid), eq(reversals.uuid, refundId)));
      if (!reversal || !reversal.refund_due_minor) throw new OrderError("Refund not found", "REFUND_NOT_FOUND", 404);
      if (!reversal.refund_settled_at) {
        await tx.update(reversals).set({ refund_settled_at: now, updated_by: String(actor.id), updated_time: now })
          .where(eq(reversals.id, reversal.id));
        changed = true;
      }
    } else if (!(entry?.refund_minor || cancellation?.refund_due_minor)) {
      throw new OrderError("Refund not found", "REFUND_NOT_FOUND", 404);
    }
    if (!changed) return order;
    const outstanding = await tx.$count(reversals,
      and(eq(reversals.order_id, order.uuid), isNull(reversals.refund_settled_at), gt(reversals.refund_due_minor, 0)));
    const refund_pending = outstanding > 0 ||
      order.returns.some(item => item.refund_minor > 0 && !item.refund_settled_at) ||
      !!(order.cancellation?.refund_due_minor && !order.cancellation.refund_settled_at);
    await tx.insert(auditEvents).values({
      actor: { ...actor, role: "VENDOR_OWNER" }, action: "order.refund.settled", entity: { type: "order", id: order.uuid },
      after: { refund_id: refundId }, created_by: String(actor.id),
    });
    return saveOrder(tx, order.id, actor, { refund_pending, cancellation: order.cancellation, returns: order.returns });
  });
}

async function lockProducts(tx: Transaction, order: Pick<Order, "items">) {
  const references = order.items.map((item) => item.product_id);
  const ids = references.filter(isSequentialId);
  const uuids = references.filter(isUuid);
  const condition = or(
    ids.length ? inArray(products.id, ids) : undefined,
    uuids.length ? inArray(products.uuid, uuids) : undefined,
  );
  const rows = condition
    ? await tx.select().from(products).where(condition).orderBy(products.id).for("update")
    : [];
  const locked = new Map<string | number, Product>();
  for (const product of rows) {
    locked.set(product.id, product);
    locked.set(product.uuid, product);
  }
  return locked;
}

async function applyMovement(
  tx: Transaction, product: Product, delta: number, orderUuid: string, actor: NamedRef, reason: StockReason, location?: string,
) {
  const { before, after } = location
    ? await recordConnectedStock(tx, { location, product: product.uuid, actor: String(actor.id), delta, reason })
    : { before: product.stock, after: product.stock + delta };
  if (!location) {
    await tx.update(products).set({ stock: after, updated_by: String(actor.id) }).where(eq(products.id, product.id));
    product.stock = after;
  }
  // A later count can already include a movement if their timestamps match.
  if (after === before) return;
  await tx.insert(stockLedger).values({
    product: { id: product.id, name: product.name }, delta: after - before, before, after,
    reason, order_id: orderUuid, actor, created_by: String(actor.id), updated_by: String(actor.id),
  });
}

async function restockLine(tx: Transaction, order: Order, product: Product, line: Order["items"][number],
  quantity: number, actor: NamedRef, reason: StockReason) {
  let location: string | undefined;
  if (line.inventory?.source === "location") {
    const [site] = await tx.select({ uuid: locations.uuid }).from(locations).where(recordIdentity(locations, String(order.location.id)));
    if (!site) throw new OrderError("Order stock location not found", "LOCATION_NOT_FOUND", 409);
    location = site.uuid;
  }
  await applyMovement(tx, product, soldStockUnits(quantity, line.inventory?.units_per_sale ?? 1), order.uuid, actor, reason, location);
}

async function saveOrder(tx: Transaction, orderId: number, actor: NamedRef, changes: Partial<typeof orders.$inferInsert>) {
  const [updated] = await tx.update(orders).set({ ...changes, updated_by: String(actor.id) })
    .where(eq(orders.id, orderId)).returning();
  const locationId = updated?.location.id;
  if (updated && isUuid(locationId)) {
    // Older orders can have location snapshots without a corresponding location row.
    const [location] = await tx.select({ uuid: locations.uuid }).from(locations).where(eq(locations.uuid, locationId));
    if (location) await tx.insert(realtimeOutbox).values({ order_id: updated.uuid, location_id: location.uuid, created_by: String(actor.id) });
  }
  return updated!;
}

export function priceOrder(
  order: Pick<Order, "items" | "rules">,
  discount: OrderDiscount | null,
  account: { role: string; discountBps: number; discountMax: number | null },
) {
  if (!order.items.length) throw new OrderError("Add an item to price the order", "EMPTY_ORDER", 422);
  const totals = computeOrderTotals(order.items, order.rules, discount);
  if (!Object.values(totals).every(Number.isSafeInteger)) {
    throw new OrderError("Order totals exceed the supported range", "TOTAL_RANGE", 422);
  }
  if (discount?.type === "fixed" && discount.value > totals.subtotal_minor) {
    throw new OrderError("Discount cannot exceed the order subtotal", "DISCOUNT_LIMIT", 422);
  }
  if (account.role === "VENDOR_STAFF") {
    const percentageCap = BigInt(totals.subtotal_minor) * BigInt(account.discountBps) / 10000n;
    if ((totals.grand_minor === 0 && totals.discount_minor > 0) || BigInt(totals.discount_minor) > percentageCap ||
        (account.discountMax !== null && totals.discount_minor > account.discountMax)) {
      throw new OrderError("Discount exceeds your allowed limit", "DISCOUNT_LIMIT", 403);
    }
  }
  return totals;
}

function allocateLineAmounts(items: Order["items"], totals: ReturnType<typeof priceOrder>) {
  const grand = allocateSaleTotal(items, totals);
  const discount = allocateSaleTotal(items, { ...totals, grand_minor: totals.discount_minor });
  const tax = allocateSaleTotal(items, { ...totals, grand_minor: totals.tax_minor });
  return items.map((line, index) => ({ ...line, total_minor: grand[index]!,
    discount_minor: discount[index]!, tax_minor: tax[index]! }));
}

export async function reviseConfirmedOrder({ orderId, actor, expectedVersion, prepare }: OrderContext & {
  expectedVersion: string;
  prepare: (tx: Transaction, order: Order, site: Pick<typeof locations.$inferSelect, "id" | "uuid" | "name">) => Promise<typeof orders.$inferInsert>;
}) {
  return getTradingDatabase().transaction(async tx => {
    const order = await lockOrder(tx, orderId);
    const [account] = await tx.select().from(users)
      .where(and(eq(users.uuid, String(actor.id)), eq(users.status, "active"))).for("share");
    if (!account || (account.role_code !== "VENDOR_OWNER" &&
        (account.role_code !== "VENDOR_STAFF" || !staffHas(account, "order.edit")))) {
      throw new OrderError("Order edit access denied", "ORDER_FORBIDDEN", 403);
    }
    const [site] = await tx.select({ id: locations.id, uuid: locations.uuid, name: locations.name }).from(locations)
      .where(and(recordIdentity(locations, String(order.location.id)), eq(locations.is_active, true))).for("share");
    if (account.role_code === "VENDOR_STAFF" && !account.locations.some(assigned =>
      assigned.id === site?.uuid || String(assigned.id) === String(site?.id))) {
      throw new OrderError("Order not found", "ORDER_NOT_FOUND", 404);
    }
    if (order.status !== "confirmed" || order.payment_status !== "unpaid" || order.payments.length ||
        await tx.$count(receiptOrders, eq(receiptOrders.order_id, order.uuid))) {
      throw new OrderError("Only unpaid connected orders can be edited", "INVALID_STATUS", 409);
    }
    if (order.updated_time.toISOString() !== expectedVersion) {
      throw new OrderError("This order has changed. Reopen it before editing.", "ORDER_CHANGED", 409);
    }
    if (!site) throw new OrderError("Choose an active order location", "INACTIVE_LOCATION", 409);
    const changes = await prepare(tx, order, site);
    const items = (changes.items ?? order.items).map(line => ({ ...line }));
    const rules = changes.rules ?? order.rules;
    const discount = changes.discount === undefined ? order.discount : changes.discount;
    const totals = priceOrder({ items, rules }, discount, {
      role: account.role_code, discountBps: account.discount_limit_bps, discountMax: account.discount_max_minor,
    });
    const locked = await lockProducts(tx, { items: [...order.items, ...items] });
    const deltas = new Map<string, { product: Product; location?: string; delta: number }>();
    const addDelta = (product: Product, inventory: NonNullable<Order["items"][number]["inventory"]>, qty: number) => {
      const location = inventory.source === "location" ? site.uuid : undefined;
      const key = product.uuid + ":" + inventory.source;
      const delta = (deltas.get(key)?.delta ?? 0) + soldStockUnits(Math.abs(qty), inventory.units_per_sale) * Math.sign(qty);
      if (!Number.isSafeInteger(delta)) throw new OrderError("Stock quantity exceeds the supported range", "STOCK_RANGE", 422);
      deltas.set(key, { product, ...(location ? { location } : {}), delta });
    };
    for (const line of order.items) {
      const product = locked.get(line.product_id);
      if (product && line.inventory) addDelta(product, line.inventory, line.qty);
    }
    for (const line of items) {
      const product = locked.get(line.product_id);
      if (!product?.is_available || product.is_deleted) {
        throw new OrderError("A product in this order is unavailable", "PRODUCT_UNAVAILABLE", 409);
      }
      const prior = order.items.find(item => item.id === line.id && locked.get(item.product_id)?.uuid === product.uuid);
      if (prior) {
        // Before tracking was enabled this line had no stock to reverse.
        if (prior.inventory) line.inventory = prior.inventory;
        else if (product.track_inventory && line.qty > prior.qty) {
          throw new OrderError("Add a new line for additional units of this tracked product.", "STOCK_SNAPSHOT_MISSING", 409);
        }
      } else if (product.track_inventory) {
        const locationStock = product.units_per_sale !== 1 || product.stock_unit !== "unit" ||
          await tx.$count(stockBalances, eq(stockBalances.product_id, product.uuid)) > 0;
        line.inventory = { source: locationStock ? "location" : "legacy", units_per_sale: product.units_per_sale };
      }
      if (line.inventory) addDelta(product, line.inventory, -line.qty);
    }
    for (const { product, location, delta } of deltas.values()) {
      if (!delta) continue;
      const [balance] = location ? await tx.select({ quantity: stockBalances.quantity }).from(stockBalances)
        .where(and(eq(stockBalances.location_id, location), eq(stockBalances.product_id, product.uuid))).for("update") : [];
      if (delta < 0 && (location ? balance?.quantity ?? 0 : product.stock) < -delta) {
        throw new OrderError(`Not enough stock for "${product.name}"`, "INSUFFICIENT_STOCK", 409);
      }
      await applyMovement(tx, product, delta, order.uuid, actor, "order_edited", location);
    }
    const updated = await saveOrder(tx, order.id, actor, { ...changes, items: allocateLineAmounts(items, totals), totals });
    const snapshot = (value: Order) => ({ items: value.items, totals: value.totals, discount: value.discount,
      order_type: value.order_type, menu: value.menu });
    await tx.insert(auditEvents).values({
      actor: { ...actor, role: account.role_code }, action: "order.edited", entity: { type: "order", id: order.uuid },
      before: snapshot(order), after: snapshot(updated), created_by: String(actor.id),
    });
    return updated;
  });
}

export async function confirmOrder({
  orderId, actor, idempotencyKey, expectedVersion, discount: requestedDiscount,
}: OrderContext & { idempotencyKey?: string; expectedVersion?: string; discount?: OrderDiscount | null }) {
  try {
    return await getTradingDatabase().transaction(async (tx) => {
      const order = await lockOrder(tx, orderId);
      const discount = requestedDiscount === undefined ? order.discount : requestedDiscount;
      const [account] = await tx.select({ role: users.role_code, locations: users.locations,
        discountBps: users.discount_limit_bps, discountMax: users.discount_max_minor,
      }).from(users).where(and(eq(users.uuid, String(actor.id)), eq(users.status, "active"))).for("share");
      if (!account || (account.role !== "VENDOR_OWNER" && account.role !== "VENDOR_STAFF")) {
        throw new OrderError("Workspace access denied", "WORKSPACE_ACCESS_DENIED", 403);
      }
      if (account.role === "VENDOR_STAFF" && !account.locations.some(site => String(site.id) === String(order.location.id))) {
        throw new OrderError("Order not found", "ORDER_NOT_FOUND", 404);
      }
      if (idempotencyKey && order.idempotency_key === idempotencyKey) {
        if (order.discount?.type !== discount?.type || order.discount?.value !== discount?.value) {
          throw new OrderError("Confirmation reference was used with a different discount", "REFERENCE_MISMATCH", 409);
        }
        return order;
      }
      if (order.status !== "draft") {
        throw new OrderError("Only draft orders can be confirmed", "INVALID_STATUS", 409);
      }
      if (expectedVersion !== undefined && order.updated_time.toISOString() !== expectedVersion) {
        throw new OrderError("This draft has changed. Reopen it before confirming.", "ORDER_CHANGED", 409);
      }
      if (!order.items.length) throw new OrderError("Cannot confirm an order with no items", "EMPTY_ORDER", 422);

      const [site] = await tx.select({ uuid: locations.uuid }).from(locations)
        .where(and(recordIdentity(locations, String(order.location.id)), eq(locations.is_active, true))).for("share");
      if (!site) throw new OrderError("Choose an active order location", "INACTIVE_LOCATION", 409);
      const totals = priceOrder(order, discount, account);

      const at = new Date();
      const day = at.toISOString().slice(0, 10).replaceAll("-", "");
      const location = order.location.name.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
      const [counter] = await tx.insert(counters).values({ counter_key: `order:${location}:${day}`, seq: 1 })
        .onConflictDoUpdate({ target: counters.counter_key, set: { seq: sql`${counters.seq} + 1` } })
        .returning();
      const number = `${location}-${day}-${String(counter!.seq).padStart(4, "0")}`;

      const locked = await lockProducts(tx, order);
      for (const line of order.items) {
        const product = locked.get(line.product_id);
        if (!product || product.is_deleted || !product.is_available) {
          throw new OrderError("A product in this order is unavailable", "PRODUCT_UNAVAILABLE", 409);
        }
        if (product.variant_name) line.name = sellableName(product);
        if (!product.track_inventory) continue;
        const [balance] = await tx.select({ quantity: stockBalances.quantity }).from(stockBalances)
          .where(and(eq(stockBalances.location_id, site.uuid), eq(stockBalances.product_id, product.uuid))).for("update");
        const usesLocation = Boolean(balance) || product.units_per_sale !== 1 || product.stock_unit !== "unit" ||
          await tx.$count(stockBalances, eq(stockBalances.product_id, product.uuid)) > 0;
        const units = soldStockUnits(line.qty, product.units_per_sale);
        if ((usesLocation ? balance?.quantity ?? 0 : product.stock) < units) {
          throw new OrderError(`Not enough stock for "${line.name}"`, "INSUFFICIENT_STOCK", 409);
        }
        line.inventory = { units_per_sale: product.units_per_sale, source: usesLocation ? "location" : "legacy" };
        await applyMovement(tx, product, -units, order.uuid, actor, "order_confirmed", usesLocation ? site.uuid : undefined);
      }

      await tx.insert(auditEvents).values({
        actor: { id: actor.id, name: account.role === "VENDOR_OWNER" ? "Vendor Owner" : "Vendor Staff", role: account.role },
        action: "order.confirmed", entity: { type: "order", id: order.uuid },
        before: { status: order.status, discount: order.discount, totals: order.totals },
        after: { status: "confirmed", order_number: number, discount, totals },
        created_by: String(actor.id),
      });
      return saveOrder(tx, order.id, actor, {
        order_number: number, bill_code: number, status: "confirmed", totals, items: allocateLineAmounts(order.items, totals), confirmed_at: at,
        discount: discount ? { ...discount, rule_id: null, limit_bps: null } : null,
        idempotency_key: idempotencyKey ?? null,
      });
    });
  } catch (error) {
    if (databaseErrorCode(error) === "23505" && idempotencyKey) {
      throw new OrderError("Confirmation reference is already in use", "REFERENCE_IN_USE", 409);
    }
    throw error;
  }
}

export async function cancelOrder({
  orderId, actor, reasonCode, reasonNote,
}: OrderContext & { reasonCode: string; reasonNote?: string }) {
  return getTradingDatabase().transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (order.status !== "confirmed") {
      throw new OrderError("This order cannot be cancelled", "INVALID_STATUS", 409);
    }

    const locked = await lockProducts(tx, order);
    for (const line of order.items) {
      const product = locked.get(line.product_id);
      const quantity = line.qty - line.returned_qty;
      if (!product?.track_inventory || quantity <= 0) continue;
      await restockLine(tx, order, product, line, quantity, actor, "order_cancelled");
    }

    const amount = amountReceived(order);
    const reference = { kind: "order", id: order.uuid };
    const [account] = await tx.select({ role: users.role_code }).from(users).where(eq(users.uuid, String(actor.id)));
    if (!account) throw new OrderError("An active vendor account is required", "ORDER_FORBIDDEN", 403);
    if (account.role === "VENDOR_STAFF") await queueTradingNotice(tx, "staff_cancellation", order.uuid, reference);
    if (amount > 0) await queueTradingNotice(tx, "refund_due", `${order.uuid}:cancellation`, reference);
    const saved = await saveOrder(tx, order.id, actor, {
      status: "cancelled",
      cancellation: {
        reason_code: reasonCode, ...(reasonNote ? { reason_note: reasonNote } : {}),
        by: actor, at: new Date().toISOString(), refund_due_minor: amount,
      },
      refund_pending: amount > 0,
    });
    await tx.insert(auditEvents).values({
      actor: { ...actor, role: account.role }, action: "order.cancelled", entity: { type: "order", id: order.uuid },
      before: { status: order.status, refund_pending: order.refund_pending },
      after: { status: saved.status, reason_code: reasonCode, refund_due_minor: amount },
      created_by: String(actor.id),
    });
    return saved;
  });
}

function amountReceived(order: Order) {
  return order.payments.reduce((sum, payment) =>
    payment.is_pay_later ? sum : sum + payment.amount_minor - payment.change_minor, 0);
}

export function completeOrder({ orderId, actor }: OrderContext) {
  return getTradingDatabase().transaction(async tx => {
    const order = await lockOrder(tx, orderId);
    if (order.status === "completed") return order;
    if (order.status !== "confirmed") throw new OrderError("Only confirmed orders can be completed", "INVALID_STATUS", 409);
    const [user] = await tx.select({ role: users.role_code }).from(users)
      .where(and(eq(users.uuid, String(actor.id)), eq(users.status, "active")));
    if (!user) throw new OrderError("An active vendor account is required", "ORDER_FORBIDDEN", 403);
    const updated = await saveOrder(tx, order.id, actor, { status: "completed", completed_at: new Date() });
    await tx.insert(auditEvents).values({
      actor: { ...actor, role: user.role }, action: "order.completed", entity: { type: "order", id: order.uuid },
      before: { status: order.status }, after: { status: "completed" }, created_by: String(actor.id),
    });
    return updated;
  });
}

export function recordOrderPayment({ orderId, actor, method }: OrderContext & { method: PaymentMethod }) {
  return getTradingDatabase().transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(and(eq(users.uuid, String(actor.id)), eq(users.status, "active")));
    if (!user || (user.role_code !== "VENDOR_OWNER" && user.role_code !== "VENDOR_STAFF")) {
      throw new OrderError("An active vendor account is required", "PAYMENT_FORBIDDEN", 403);
    }

    const order = await lockOrder(tx, orderId);
    if (user.role_code === "VENDOR_STAFF" && !user.locations.some((location) => location.id === order.location.id)) {
      throw new OrderError("Order not found", "ORDER_NOT_FOUND", 404);
    }
    const [deviceSale] = await tx.select({ id: receiptOrders.id }).from(receiptOrders).where(eq(receiptOrders.order_id, order.uuid));
    if (deviceSale) throw new OrderError("Record this sale through device sync", "DEVICE_SALE", 409);

    const lastPayment = order.payments.at(-1);
    if (order.payment_status === "paid" && lastPayment?.method === method) return order;
    if ((order.status !== "confirmed" && order.status !== "completed") || order.payment_status === "paid" || !order.totals) {
      throw new OrderError("This order cannot accept a payment", "INVALID_STATUS", 409);
    }
    const paid = amountReceived(order);
    const amount = order.totals.grand_minor - paid;
    if (amount <= 0) throw new OrderError("This order has no outstanding amount", "NO_AMOUNT_DUE", 409);

    const now = new Date().toISOString();
    const payment = { method, amount_minor: amount, change_minor: 0, is_pay_later: false, by: actor, at: now };
    const updated = await saveOrder(tx, order.id, actor, { payments: [...order.payments, payment], payment_status: "paid" });
    await tx.insert(auditEvents).values({
      actor: { ...actor, role: user.role_code }, action: "order.payment_recorded", entity: { type: "order", id: order.uuid },
      before: { payment_status: order.payment_status }, after: { payment_status: "paid", method, amount_minor: amount }, created_by: String(actor.id),
    });
    return updated;
  });
}

export async function returnOrderItems({
  orderId, actor, items, reasonNote, refundOverride,
}: OrderContext & { items: { itemId: string; qty: number; restock: boolean }[]; reasonNote?: string; refundOverride?: number }) {
  return getTradingDatabase().transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    const [account] = await tx.select({ role: users.role_code }).from(users)
      .where(and(eq(users.uuid, String(actor.id)), eq(users.status, "active"))).for("share");
    if (!account) throw new OrderError("An active vendor account is required", "ORDER_FORBIDDEN", 403);
    if (refundOverride !== undefined && account.role !== "VENDOR_OWNER") {
      throw new OrderError("Only the Owner can adjust the refund", "REFUND_FORBIDDEN", 403);
    }
    if (order.status !== "completed" && order.status !== "partially_returned") {
      throw new OrderError("This order cannot be returned", "INVALID_STATUS", 409);
    }
    const [profile] = await tx.select({ returnDays: business.return_window_days }).from(business)
      .where(eq(business.business_key, "business"));
    const completed = order.completed_at ?? order.confirmed_at;
    if (!completed || Date.now() > completed.getTime() + (profile?.returnDays ?? 7) * 86400000) {
      throw new OrderError("This order is outside the return window", "RETURN_WINDOW", 409);
    }
    if (!items.length || order.returns.length >= 20) {
      throw new OrderError("A return must contain items and the order allows at most 20 returns", "RETURN_LIMIT", 422);
    }

    const locked = await lockProducts(tx, order);
    const subtotal = order.items.reduce((sum, line) => sum + line.unit_price_minor * line.qty, 0);
    const returnedValue = () => order.items.reduce((sum, line) => sum + line.unit_price_minor * line.returned_qty, 0);
    const paid = amountReceived(order);
    if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(paid) || paid < 0) {
      throw new OrderError("Order totals exceed the supported range", "TOTAL_RANGE", 422);
    }
    const prorated = () => subtotal > 0
      ? Number((BigInt(paid) * BigInt(returnedValue()) + BigInt(subtotal) / 2n) / BigInt(subtotal)) : 0;
    let remainingRefund = Math.max(0, paid - order.returns.reduce((sum, entry) => sum + entry.refund_minor, 0));
    if (refundOverride !== undefined && (!Number.isSafeInteger(refundOverride) ||
        refundOverride < 0 || refundOverride > remainingRefund || !reasonNote?.trim())) {
      throw new OrderError("An adjusted refund needs a reason and must fit within the remaining payment", "REFUND_OVERRIDE", 422);
    }
    const returned: Order["returns"][number]["items"] = [];
    for (const item of items) {
      const line = order.items.find((entry) => entry.id === item.itemId);
      if (!line) throw new OrderError("A returned line does not belong to this order", "ITEM_MISMATCH", 422);
      if (!Number.isSafeInteger(item.qty) || item.qty < 1 || item.qty > line.qty - line.returned_qty) {
        throw new OrderError(`Invalid return quantity for "${line.name}"`, "OVER_RETURN", 409);
      }
      const previouslyReturned = prorated();
      line.returned_qty += item.qty;
      const refund = Math.min(prorated() - previouslyReturned, remainingRefund);
      remainingRefund -= refund;
      const product = locked.get(line.product_id);
      if (item.restock && product?.track_inventory) {
        await restockLine(tx, order, product, line, item.qty, actor, "return_restocked");
      }
      returned.push({ item_id: line.id, name: line.name, qty: item.qty, restock: item.restock, refund_minor: refund });
    }

    const proportionalAmount = returned.reduce((sum, item) => sum + item.refund_minor, 0);
    const amount = refundOverride ?? proportionalAmount;
    if (refundOverride !== undefined) {
      const weight = (line: typeof returned[number]) => proportionalAmount ? line.refund_minor : line.qty;
      const totalWeight = BigInt(returned.reduce((sum, line) => sum + weight(line), 0));
      let cumulativeWeight = 0n;
      let allocated = 0;
      for (const line of returned) {
        cumulativeWeight += BigInt(weight(line));
        const cumulativeRefund = Number(BigInt(amount) * cumulativeWeight / totalWeight);
        line.refund_minor = cumulativeRefund - allocated;
        allocated = cumulativeRefund;
      }
    }
    const returnId = randomUUID();
    if (amount > 0) await queueTradingNotice(tx, "refund_due", returnId, { kind: "order", id: order.uuid });
    const saved = await saveOrder(tx, order.id, actor, {
      items: order.items,
      returns: [...order.returns, {
        id: returnId, at: new Date().toISOString(), by: actor,
        ...(reasonNote ? { reason_note: reasonNote } : {}), items: returned, refund_minor: amount,
      }],
      status: order.items.every((line) => line.returned_qty === line.qty) ? "fully_returned" : "partially_returned",
      refund_pending: order.refund_pending || amount > 0,
    });
    await tx.insert(auditEvents).values({
      actor: { ...actor, role: account.role }, action: "order.returned", entity: { type: "order", id: order.uuid },
      before: { status: order.status, refund_pending: order.refund_pending },
      after: { status: saved.status, return_id: returnId, refund_due_minor: amount,
        ...(refundOverride !== undefined ? { proportional_refund_minor: proportionalAmount, override_reason: reasonNote } : {}),
        items: returned.map(({ item_id, qty, restock, refund_minor }) => ({ item_id, qty, restock, refund_minor })) },
      created_by: String(actor.id),
    });
    return saved;
  });
}
