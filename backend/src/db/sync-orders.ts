import { and, eq, sql } from "drizzle-orm";
import { business, menus, orders, pricingRules, products, type OrderItem, users } from "../../drizzle/schema.ts";
import { dailySales, locations, paymentRecords, receiptOrders, reversals, syncReceipts, workspaceSnapshots } from "../../drizzle/workflow-schema.ts";
import { parsePaymentMethod } from "../helper/payment-method.ts";
import { allocateSaleTotal, computeOrderTotals, reconcileSaleTotals } from "../helper/order-totals.ts";
import { menuAvailableAt, menuItemPrice, type SaleMenu } from "../helper/menu-schedule.ts";
import { postCashMovement } from "./sync-cash.ts";
import { boolean, int, list, object, text, uuid } from "./sync-input.ts";
import { applyStock, flagReceipt, ReceiptIssue, type Receipt } from "./sync-stock.ts";
import type { TradingTransaction } from "./workflow-connections.ts";
import { queueTradingNotice } from "./workflow-delivery.ts";

type User = typeof users.$inferSelect;
type Order = typeof orders.$inferSelect;
const money = (value: unknown, key: string) => int(value, key, 0, Number.MAX_SAFE_INTEGER);
const amountShare = (amount: number, numerator: number, denominator: number) =>
  denominator === 0 ? 0 : Number((BigInt(amount) * BigInt(numerator) * 2n + BigInt(denominator)) / (2n * BigInt(denominator)));

async function projectSale(tx: TradingTransaction, receipt: Receipt, order: Order, timezone: string,
  reversal?: { kind: "cancel" | "return"; amount: number }) {
  // A sale counts on its confirmation day. A return reduces revenue on the day it is
  // recorded (RULE-07). A cancellation corrects the original sale day, because a
  // cancelled order never counts as a sale.
  const at = reversal?.kind === "return" ? receipt.occurred_at : order.confirmed_at ?? receipt.occurred_at;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(at);
  const day = ["year", "month", "day"].map((field) => parts.find((part) => part.type === field)?.value).join("-");
  const grand = order.totals?.grand_minor ?? 0;
  const sales = reversal === undefined ? grand : reversal.kind === "cancel" ? -grand : 0;
  const count = reversal === undefined ? 1 : reversal.kind === "cancel" ? -1 : 0;
  const reversed = reversal?.kind === "return" ? reversal.amount : 0;
  await tx.insert(dailySales).values({
    location_id: receipt.location_id, day, currency_code: order.currency_code, order_type: order.order_type,
    sales_minor: sales, sales_count: count, reversed_minor: reversed, last_applied_at: new Date(),
  }).onConflictDoUpdate({
    target: [dailySales.location_id, dailySales.day, dailySales.currency_code, dailySales.order_type],
    set: {
      sales_minor: sql`${dailySales.sales_minor} + ${sales}`, sales_count: sql`${dailySales.sales_count} + ${count}`,
      reversed_minor: sql`${dailySales.reversed_minor} + ${reversed}`, last_applied_at: new Date(),
    },
  });
}

async function orderFromReceipt(tx: TradingTransaction, receipt: Receipt) {
  const orderUuid = uuid(receipt.payload.orderUuid, "orderUuid");
  const [order] = await tx.select().from(orders).where(eq(orders.uuid, orderUuid)).for("update");
  const [recorded] = await tx.select({ id: receiptOrders.id }).from(receiptOrders).where(eq(receiptOrders.order_id, orderUuid));
  if (!order || !recorded || order.location.id !== receipt.location_id || order.status === "draft") {
    throw new ReceiptIssue("order_unavailable", "Recorded sale is unavailable at this location.");
  }
  return order;
}

async function applySale(tx: TradingTransaction, receipt: Receipt, user: User) {
  const data = receipt.payload;
  const orderUuid = uuid(data.orderUuid, "orderUuid");
  const number = text(data.number, "bill number", 64);
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/i.test(number)) throw new ReceiptIssue("invalid_bill_number", "Invalid bill number.");
  const type = data.orderType;
  if (type !== "dine_in" && type !== "take_away") throw new ReceiptIssue("invalid_payload", "Invalid order type.");
  const [existing] = await tx.select({ id: orders.id }).from(orders).where(sql`
    ${orders.uuid} = ${orderUuid}::uuid or ${orders.order_number} = ${number} or ${orders.bill_code} = ${number}
  `).limit(1);
  if (existing) throw new ReceiptIssue("duplicate_bill", "Bill number or order identity belongs to an earlier receipt.");
  const [location] = await tx.select().from(locations).where(eq(locations.uuid, receipt.location_id));
  if (!location) throw new ReceiptIssue("invalid_location", "Location is unavailable.");
  const [settings] = await tx.select().from(business).where(eq(business.uuid, location.business_id));
  if (!settings) throw new ReceiptIssue("invalid_settings", "Trading settings are unavailable.");
  if (settings.setup_required && !settings.setup_completed) {
    throw new ReceiptIssue("setup_incomplete", "Complete workspace setup before recording sales.");
  }
  const currency = text(data.currencyCode, "currency code", 3);
  if (!/^[A-Z]{3}$/.test(currency)) throw new ReceiptIssue("invalid_currency", "Currency code must use three letters.");
  const currencyExponent = int(data.currencyExponent, "currency exponent", 0, 4);
  const snapshotId = data.snapshotUuid === undefined ? undefined : uuid(data.snapshotUuid, "snapshot UUID");
  const [snapshot] = snapshotId ? await tx.select().from(workspaceSnapshots).where(and(
    eq(workspaceSnapshots.uuid, snapshotId), eq(workspaceSnapshots.location_id, receipt.location_id),
  )) : [];
  if (snapshotId && (!snapshot || snapshot.created_time > receipt.occurred_at)) {
    throw new ReceiptIssue("snapshot_unavailable", "The sale requires a snapshot for this device's location and sale time.");
  }
  const snapshotProducts = Array.isArray(snapshot?.payload.products) ? snapshot.payload.products as {
    id?: number; uuid: string; price_minor: number; is_available: boolean; units_per_sale: number; track_inventory: boolean;
  }[] : [];
  const snapshotSettings = snapshot?.payload.settings as { currency_code?: string; currency_exponent?: number; timezone?: string } | undefined;
  const menuId = data.menuUuid === undefined ? undefined : uuid(data.menuUuid, "menu UUID");
  const menu = menuId && Array.isArray(snapshot?.payload.menus)
    ? (snapshot.payload.menus as SaleMenu[]).find(candidate => candidate.uuid === menuId && "schedule" in candidate) : undefined;
  if (menuId && (!menu || !snapshotSettings?.timezone || !menuAvailableAt(menu.schedule, snapshotSettings.timezone, receipt.occurred_at))) {
    throw new ReceiptIssue("snapshot_menu", "The menu was unavailable at the recorded sale time.");
  }
  const [currentMenu] = menuId ? await tx.select().from(menus).where(eq(menus.uuid, menuId)) : [];
  if (menuId && (!currentMenu?.is_active || currentMenu.is_deleted)) {
    await flagReceipt(tx, receipt, "outdated_menu", { menuId });
  }
  if (snapshot && (!snapshotSettings || snapshotSettings.currency_code !== currency || snapshotSettings.currency_exponent !== currencyExponent)) {
    throw new ReceiptIssue("snapshot_currency", "The recorded currency disagrees with the device snapshot.");
  }
  if (currency !== settings.currency_code || currencyExponent !== settings.currency_exponent) {
    await flagReceipt(tx, receipt, "outdated_currency", { currency });
  }
  const requestedTotals = object(data.totals, "totals");
  const totals = {
    subtotal_minor: money(requestedTotals.subtotal, "subtotal"),
    discount_minor: money(requestedTotals.discount, "discount"),
    taxable_base_minor: money(requestedTotals.taxableBase, "taxable base"),
    tax_minor: money(requestedTotals.tax, "tax"),
    charge_minor: money(requestedTotals.charges, "charges"),
    rounding_minor: int(requestedTotals.rounding ?? 0, "rounding", -100, 100),
    grand_minor: money(requestedTotals.grand, "grand total"),
  };
  const rules: Order["rules"] = [];
  if (data.rules !== undefined) {
    if (!Array.isArray(data.rules) || data.rules.length > 250) throw new ReceiptIssue("invalid_rules", "Invalid rule snapshots.");
    for (const value of data.rules) {
      const rule = object(value, "rule");
      const ruleUuid = uuid(rule.uuid, "rule UUID");
      const version = int(rule.version, "rule version", 1);
      if ((rule.kind !== "tax" && rule.kind !== "discount" && rule.kind !== "charge") ||
          (rule.valueType !== "percent" && rule.valueType !== "fixed")) {
        throw new ReceiptIssue("invalid_rules", "Invalid rule snapshot type.");
      }
      const valueMinor = money(rule.value, "rule value");
      const inclusive = boolean(rule.inclusive, "rule inclusive flag");
      const taxable = rule.taxable === undefined ? undefined : boolean(rule.taxable, "rule taxable flag");
      const [current] = await tx.select().from(pricingRules).where(eq(pricingRules.uuid, ruleUuid));
      if (!current || current.version !== version || current.is_deleted || !current.is_active) {
        await flagReceipt(tx, receipt, "outdated_rule", { ruleUuid, version }, "outdated_rule:" + receipt.reference + ":" + ruleUuid);
      } else if (current.kind !== rule.kind || current.value_type !== rule.valueType ||
          current.value !== valueMinor || current.is_inclusive !== inclusive) {
        await flagReceipt(tx, receipt, "rule_snapshot_mismatch", { ruleUuid, version }, `rule_snapshot_mismatch:${receipt.reference}:${ruleUuid}`);
      }
      rules.push({
        rule_id: ruleUuid, kind: rule.kind, name: text(rule.name, "rule name", 150), value_type: rule.valueType,
        value: valueMinor, is_inclusive: inclusive,
        amount_minor: money(rule.amountMinor, "rule amount"), rule_version: version,
        ...(taxable !== undefined ? { is_taxable: taxable } : {}),
      });
    }
  }
  const quantities = new Map<string, number>();
  const items: OrderItem[] = [];
  for (const value of list(data.items, "order items")) {
    const line = object(value, "order item");
    const lineId = uuid(line.uuid, "line UUID");
    const productId = uuid(line.productUuid, "product UUID");
    const qty = int(line.quantity, "quantity", 1, 1000000);
    const unit = money(line.unitPriceMinor, "unit price");
    const [product] = await tx.select().from(products).where(eq(products.uuid, productId));
    const captured = snapshotProducts.find(product => product.uuid === productId);
    if (menu && (!captured?.is_available || menuItemPrice(menu, captured) !== unit)) {
      throw new ReceiptIssue("snapshot_menu_price", "The recorded price disagrees with the menu snapshot.");
    }
    if (!menu && snapshot && (!captured?.is_available || captured.price_minor !== unit)) {
      throw new ReceiptIssue("snapshot_product", "The recorded product or price disagrees with the device snapshot.");
    }
    // Retain a legitimate historic sale, even when the current catalog no longer matches it.
    if (!product || menuItemPrice(menu ? currentMenu : undefined, product) !== unit || product.is_deleted || !product.is_available) {
      await flagReceipt(tx, receipt, "outdated_product", { productUuid: productId }, "outdated_product:" + receipt.reference + ":" + productId);
    }
    const stock = (captured ?? product)?.track_inventory && product?.track_inventory;
    const units = captured?.units_per_sale ?? product?.units_per_sale ?? 1;
    if (stock) quantities.set(productId,
      int((quantities.get(productId) ?? 0) + qty * units, "stock quantity", 1, 2147483647));
    items.push({
      id: lineId, product_id: productId, name: text(line.name, "product name", 300), qty, unit_price_minor: unit,
      discount_minor: money(line.discountMinor ?? 0, "line discount"), tax_minor: money(line.taxMinor ?? 0, "line tax"),
      total_minor: money(line.totalMinor, "line total"), returned_qty: 0,
      ...(stock ? { inventory: { units_per_sale: units, source: "location" as const } } : {}),
    });
  }
  if (new Set(items.map((item) => item.id)).size !== items.length) throw new ReceiptIssue("duplicate_line", "Order lines must be unique.");
  const grand = items.reduce((sum, line) => sum + BigInt(line.total_minor), 0n);
  if (grand !== BigInt(totals.grand_minor)) throw new ReceiptIssue("invalid_totals", "Line totals do not add up to the recorded sale total.");
  if (snapshot) {
    if (!Array.isArray(snapshot.payload.rules)) throw new ReceiptIssue("snapshot_rules", "The device snapshot has no pricing rules.");
    const eligible = (snapshot.payload.rules as (typeof pricingRules.$inferSelect)[]).filter(rule =>
      rule.is_auto_apply && rule.applies_to === "all" && rule.scope === "order" && rule.order_types.includes(type));
    if (eligible.length !== rules.length || eligible.some((expected, index) => {
      const applied = rules[index];
      return !applied || expected.uuid !== applied.rule_id || expected.version !== applied.rule_version || expected.kind !== applied.kind ||
        expected.value_type !== applied.value_type || expected.value !== applied.value ||
        expected.is_inclusive !== applied.is_inclusive || expected.is_taxable !== (applied.is_taxable ?? false);
    })) throw new ReceiptIssue("snapshot_rules", "The recorded rules disagree with the device snapshot.");
    const expected = computeOrderTotals(items, eligible, null);
    if ((Object.keys(expected) as (keyof typeof expected)[]).some(key => expected[key] !== totals[key])) {
      throw new ReceiptIssue("snapshot_totals", "The recorded totals disagree with the device snapshot.");
    }
    if (allocateSaleTotal(items, expected).some((amount, index) => amount !== items[index]?.total_minor)) {
      throw new ReceiptIssue("snapshot_line_totals", "The recorded line totals disagree with the device snapshot.");
    }
  }
  if (user.role_code === "VENDOR_STAFF" &&
      (BigInt(totals.discount_minor) * 10000n > BigInt(totals.subtotal_minor) * BigInt(user.discount_limit_bps) ||
       (user.discount_max_minor !== null && totals.discount_minor > user.discount_max_minor))) {
    if (snapshot) throw new ReceiptIssue("discount_limit", "The recorded discount exceeds this user's allowed limit.");
    await flagReceipt(tx, receipt, "discount_limit", { discountMinor: totals.discount_minor });
  }
  // The sale is kept even when a component disagrees; the Owner reviews the exception.
  const mismatched = reconcileSaleTotals(
    items.map((line) => ({ unit_price_minor: line.unit_price_minor, qty: line.qty, discount_minor: line.discount_minor,
      tax_minor: line.tax_minor, total_minor: line.total_minor })),
    rules.map((rule) => ({ kind: rule.kind, value_type: rule.value_type, value: rule.value, is_inclusive: rule.is_inclusive })),
    totals,
  );
  if (!snapshot && mismatched.length) {
    await flagReceipt(tx, receipt, "totals_mismatch", { fields: mismatched }, "totals_mismatch:" + receipt.reference);
  }
  const [order] = await tx.insert(orders).values({
    uuid: orderUuid, order_number: number, bill_code: number, receipt_code: orderUuid, idempotency_key: receipt.reference,
    order_type: type, status: "confirmed", confirmed_at: receipt.occurred_at,
    currency_code: currency, currency_exponent: currencyExponent, location: { id: location.uuid, name: location.name },
    creator: { id: user.uuid, name: user.name ?? "Staff" }, items, totals, rules, created_by: user.uuid,
    ...(menu && { menu: { id: menu.uuid, name: menu.name } }),
  }).onConflictDoNothing().returning();
  if (!order) throw new ReceiptIssue("duplicate_bill", "Bill number or order identity belongs to an earlier receipt.");
  await tx.insert(receiptOrders).values({ receipt_id: receipt.uuid, order_id: orderUuid, created_by: user.uuid });
  for (const [productUuid, quantity] of quantities) {
    await applyStock(tx, receipt, productUuid, { delta: -quantity }, "sale");
  }
  await projectSale(tx, receipt, order, settings.timezone);
}

async function totalPaid(tx: TradingTransaction, orderUuid: string) {
  const [result] = await tx.select({
    paid: sql<number>`coalesce(sum(${paymentRecords.amount_minor} - ${paymentRecords.change_minor}), 0)::bigint`.mapWith(Number),
  }).from(paymentRecords).where(eq(paymentRecords.order_id, orderUuid));
  return result?.paid ?? 0;
}

async function applyPayment(tx: TradingTransaction, receipt: Receipt, order: Order) {
  if (order.status !== "confirmed") throw new ReceiptIssue("payment_unavailable", "Only a confirmed order accepts payments.");
  const method = parsePaymentMethod(receipt.payload.method);
  if (!method) throw new ReceiptIssue("invalid_payment_method", "Choose Cash, UPI or Card.");
  const amount = money(receipt.payload.amountMinor, "amount");
  const change = money(receipt.payload.changeMinor ?? 0, "change");
  if (amount <= change || (change > 0 && method !== "Cash")) {
    throw new ReceiptIssue("invalid_payment", "Change is allowed only for cash and must be less than the amount.");
  }
  const paid = await totalPaid(tx, order.uuid) + amount - change;
  if (paid > (order.totals?.grand_minor ?? 0)) throw new ReceiptIssue("overpayment", "Payment exceeds the unpaid order amount.");
  await tx.insert(paymentRecords).values({
    receipt_id: receipt.uuid, order_id: order.uuid, method, amount_minor: amount, change_minor: change, created_by: receipt.user_id,
  });
  if (method === "Cash" && receipt.payload.cashSession !== undefined) {
    await postCashMovement(tx, receipt, text(receipt.payload.cashSession, "cash session"), "sale", amount - change);
  }
  await tx.update(orders).set({
    payment_status: paid === order.totals?.grand_minor ? "paid" : "partial", updated_by: receipt.user_id,
  }).where(eq(orders.uuid, order.uuid));
}

async function recordSettlement(tx: TradingTransaction, receipt: Receipt, order: Order) {
  if ((order.status !== "confirmed" && order.status !== "completed") || order.payment_status === "paid" || !order.totals) {
    throw new ReceiptIssue("settlement_unavailable", "Only an open balance on a confirmed or completed order can be settled.");
  }
  const method = parsePaymentMethod(receipt.payload.method);
  if (!method) throw new ReceiptIssue("invalid_payment_method", "Choose Cash, UPI or Card.");
  if (receipt.payload.cashSession !== undefined && method !== "Cash") {
    throw new ReceiptIssue("invalid_cash_session", "Only Cash can be recorded in a cash drawer.");
  }
  const remaining = order.totals.grand_minor - await totalPaid(tx, order.uuid);
  if (remaining < 0) throw new ReceiptIssue("invalid_settlement", "Recorded settlement exceeds the order total.");
  if (remaining > 0) {
    await tx.insert(paymentRecords).values({
      receipt_id: receipt.uuid, order_id: order.uuid, method, amount_minor: remaining, created_by: receipt.user_id,
    });
    if (receipt.payload.cashSession !== undefined) {
      await postCashMovement(tx, receipt, text(receipt.payload.cashSession, "cash session"), "sale", remaining);
    }
  }
  await tx.update(orders).set({ payment_status: "paid", updated_by: receipt.user_id })
    .where(eq(orders.uuid, order.uuid));
}

async function applyReversal(tx: TradingTransaction, receipt: Receipt, order: Order, user: User) {
  const cancel = receipt.kind === "cancel";
  if ((cancel && order.status !== "confirmed") ||
      (!cancel && order.status !== "completed" && order.status !== "partially_returned")) {
    throw new ReceiptIssue("invalid_reversal_status", "Order status does not allow this reversal.");
  }
  if (user.role_code !== "VENDOR_OWNER" && !user.permissions.includes("tenant.order." + (cancel ? "cancel" : "return"))) {
    throw new ReceiptIssue("reversal_permission", "Staff permission is required for this reversal.");
  }
  const [original] = await tx.select({ device: syncReceipts.device_id }).from(receiptOrders)
    .innerJoin(syncReceipts, eq(syncReceipts.uuid, receiptOrders.receipt_id)).where(eq(receiptOrders.order_id, order.uuid));
  if (original?.device !== receipt.device_id) {
    throw new ReceiptIssue("different_device_refund", "An offline reversal for another device's sale requires review.");
  }

  const reason = text(receipt.payload.reason, "reason", 500);
  const [settings] = await tx.select().from(business);
  if (!settings || (!cancel && (!order.completed_at || receipt.occurred_at < order.completed_at ||
      receipt.occurred_at.getTime() - order.completed_at.getTime() > settings.return_window_days * 86400000))) {
    throw new ReceiptIssue("return_window_expired", "Return window has expired.");
  }
  const previous = await tx.select().from(reversals).where(eq(reversals.order_id, order.uuid));
  const remaining = new Map(order.items.map((line) => [line.id, line.qty]));
  for (const event of previous) for (const line of event.items) {
    remaining.set(line.line_id, (remaining.get(line.line_id) ?? 0) - line.quantity);
  }
  const requested = cancel ? order.items.map((line) => ({
    lineUuid: line.id, quantity: line.qty, restock: boolean(receipt.payload.restock, "restock"),
  })) : list(receipt.payload.items, "return items").map((value) => {
    const line = object(value, "return item");
    return { lineUuid: uuid(line.lineUuid, "return line"), quantity: int(line.quantity, "return quantity", 1), restock: boolean(line.restock, "restock") };
  });
  const paid = await totalPaid(tx, order.uuid);
  const gross = order.totals?.grand_minor ?? 0;
  const stock = new Map<string, number>();
  let reversed = 0;
  let refund = 0;
  for (const request of requested) {
    const line = order.items.find((item) => item.id === request.lineUuid);
    const left = remaining.get(request.lineUuid) ?? 0;
    if (!line || request.quantity > left) throw new ReceiptIssue("over_return", "Return exceeds the remaining quantity.");
    const before = amountShare(line.total_minor, line.qty - left, line.qty);
    const after = amountShare(line.total_minor, line.qty - left + request.quantity, line.qty);
    reversed += after - before;
    refund += amountShare(after, paid, gross) - amountShare(before, paid, gross);
    remaining.set(line.id, left - request.quantity);
    if (request.restock && typeof line.product_id === "string") {
      stock.set(line.product_id, int((stock.get(line.product_id) ?? 0) + request.quantity * (line.inventory?.units_per_sale ?? 1),
        "stock quantity", 1, 2147483647));
    }
  }
  if (cancel) refund = paid;
  if (receipt.payload.refundMinor !== undefined) {
    const override = money(receipt.payload.refundMinor, "refund");
    if (override !== refund && user.role_code !== "VENDOR_OWNER") {
      throw new ReceiptIssue("refund_override", "Only the Owner can adjust the suggested refund.");
    }
    refund = override;
  }
  const already = previous.reduce((sum, row) => sum + row.refund_due_minor, 0);
  if (refund > paid - already) throw new ReceiptIssue("over_refund", "The refund exceeds the remaining paid value.");
  const settled = receipt.payload.settled === undefined ? false : boolean(receipt.payload.settled, "settled");
  await tx.insert(reversals).values({
    order_id: order.uuid, receipt_id: receipt.uuid, kind: cancel ? "cancel" : "return",
    reason, refund_due_minor: refund, refund_settled_at: settled ? receipt.occurred_at : null,
    items: requested.map((line) => ({ line_id: line.lineUuid, quantity: line.quantity, restock: line.restock })),
    created_by: receipt.user_id,
  });
  if (settled && refund > 0 && receipt.payload.cashSession !== undefined) {
    await postCashMovement(tx, receipt, text(receipt.payload.cashSession, "cash session"), "refund", -refund);
  }
  for (const [productUuid, quantity] of stock) {
    const [product] = await tx.select({ track: products.track_inventory }).from(products).where(eq(products.uuid, productUuid));
    if (product?.track) await applyStock(tx, receipt, productUuid, { delta: quantity }, cancel ? "cancel" : "return");
  }
  await tx.update(orders).set({
    status: cancel ? "cancelled" : [...remaining.values()].every((remaining) => remaining === 0) ? "fully_returned" : "partially_returned",
    refund_pending: order.refund_pending || (!settled && refund > 0), updated_by: receipt.user_id,
  }).where(eq(orders.uuid, order.uuid));
  const reference = { kind: "order", id: order.uuid };
  if (cancel && user.role_code === "VENDOR_STAFF") await queueTradingNotice(tx, "staff_cancellation", receipt.uuid, reference);
  if (!settled && refund > 0) await queueTradingNotice(tx, "refund_due", receipt.uuid, reference);
  await projectSale(tx, receipt, order, settings.timezone, { kind: cancel ? "cancel" : "return", amount: reversed });
}

export async function applyOrderReceipt(tx: TradingTransaction, receipt: Receipt, user: User) {
  if (receipt.kind === "sale") return applySale(tx, receipt, user);
  const order = await orderFromReceipt(tx, receipt);
  if (receipt.kind === "payment") return applyPayment(tx, receipt, order);
  if (receipt.kind === "settlement") return recordSettlement(tx, receipt, order);
  if (receipt.kind === "complete") {
    if (order.status !== "confirmed" || (order.payment_status !== "paid" && receipt.payload.payLater !== true &&
        order.totals?.grand_minor !== 0)) throw new ReceiptIssue("cannot_complete", "Record payment or choose pay later before completion.");
    await tx.update(orders).set({ status: "completed", completed_at: receipt.occurred_at, updated_by: receipt.user_id })
      .where(eq(orders.uuid, order.uuid));
    return;
  }
  return applyReversal(tx, receipt, order, user);
}
