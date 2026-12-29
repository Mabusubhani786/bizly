import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import RestController, { isObject, isRecordReference, isUuid, recordIdentity, RequestError, respondToError } from "@/helper/rest.controller.ts";
import { cancelOrder, completeOrder, confirmOrder, priceOrder, recordOrderPayment, returnOrderItems, reviseConfirmedOrder, settleOrderRefund } from "@/helper/order-engine.ts";
import { parsePaymentMethod } from "@/helper/payment-method.ts";
import type { AuthedRequest } from "@/helper/auth.guard.ts";
import { formatSuccessResponse } from "@/helper/response-formatter.ts";
import { business, menus, orders, pricingRules, products, type NamedRef, type OrderDiscount } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { sellableName } from "../db/product-units.ts";
import { menuAvailableAt, menuItemPrice } from "../helper/menu-schedule.ts";
import { staffHas, staffOrderLocation, tenantAccount } from "../router/tenant-access.ts";
import { reportPeriod } from "../db/report-period.ts";

function actorFrom(request: FastifyRequest): NamedRef {
  const claims = (request as AuthedRequest).auth;
  if (!isUuid(claims?.sub)) throw new RequestError("Invalid session", 401);
  return { id: claims.sub, name: String(claims.email ?? "") };
}

function namedRef(value: unknown): NamedRef {
  if (!isObject(value) || !isRecordReference(value.id) || typeof value.name !== "string" || !value.name.trim()) {
    throw new RequestError("Invalid order reference");
  }
  return { id: value.id, name: value.name.trim() };
}

function readDiscount(input: unknown): OrderDiscount | null {
  if (input == null) return null;
  if (!isObject(input) || (input.type !== "percent" && input.type !== "fixed") ||
      typeof input.value !== "number" || !Number.isSafeInteger(input.value) ||
      input.value < 0 || (input.type === "percent" && input.value > 10000)) {
    throw new RequestError("Invalid discount");
  }
  return { type: input.type, value: input.value };
}

function pricingVersion(order: Pick<typeof orders.$inferSelect, "items" | "rules">, discount: OrderDiscount | null) {
  return createHash("sha256").update(JSON.stringify([
    order.items.map(line => [line.product_id, line.qty, line.unit_price_minor]),
    order.rules.map(rule => [rule.rule_id, rule.rule_version, rule.kind, rule.value_type, rule.value,
      rule.is_inclusive, rule.is_taxable ?? false]),
    discount && [discount.type, discount.value],
  ])).digest("hex");
}

function checkQuotedTotals(quote: unknown, totals: ReturnType<typeof priceOrder>, version: string) {
  if (quote === undefined) return;
  if (!isObject(quote) || (quote.pricing_version !== undefined && quote.pricing_version !== version) ||
      Object.entries(totals).some(([key, value]) => quote[key] !== value)) {
    throw new RequestError("Order totals have changed. Review the latest totals and try again.", 409);
  }
}

type OrderRequest = FastifyRequest<{ Params: { id: string } }>;

function orderAction(
  message: string,
  run: (id: string, actor: NamedRef, body: Record<string, unknown>) => Promise<unknown>,
  options?: { locationCheckedInTransaction: true },
) {
  return async (request: OrderRequest, reply: FastifyReply) => {
    try {
      const id = request.params.id;
      const account = tenantAccount(request);
      if (!options?.locationCheckedInTransaction && account?.role_code === "VENDOR_STAFF") {
        const [order] = await getTradingDatabase().select({ id: orders.id }).from(orders)
          .where(and(recordIdentity(orders, id), staffOrderLocation(request)));
        if (!order) throw new RequestError("Order not found", 404);
      }
      const body = request.body ?? {};
      if (!isObject(body)) throw new RequestError("Expected an object body");
      const order = await run(id, actorFrom(request), body);
      return reply.send(formatSuccessResponse({ message, data: order }));
    } catch (error) {
      return respondToError(reply, "orders", error);
    }
  };
}

class OrderController extends RestController<typeof orders> {
  readonly activity = async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { period = "today", location } = (request.query ?? {}) as Record<string, unknown>;
      if (location !== undefined && typeof location !== "string") throw new RequestError("Invalid location.");
      const db = getTradingDatabase();
      const [profile] = await db.select({ zone: business.timezone, weekStart: business.week_starts_on })
        .from(business).where(eq(business.business_key, "business"));
      if (!profile) throw new RequestError("Business profile is unavailable.", 404);
      const { today, start } = reportPeriod(profile.zone, profile.weekStart, period);
      const startAt = sql`((${start})::timestamp at time zone ${profile.zone})`;
      const todayAt = sql`((${today})::timestamp at time zone ${profile.zone})`;
      const priorAt = sql`(((${start})::date - (${today} - (${start})::date + 1))::timestamp at time zone ${profile.zone})`;
      const open = sql`${orders.status} in ('draft', 'confirmed')`;
      const [summary] = await db.select({
        today: sql<number>`count(*) filter (where ${orders.created_time} >= ${todayAt})::integer`,
        open: sql<number>`count(*) filter (where ${open})::integer`,
        completed_today: sql<number>`count(*) filter (where ${orders.created_time} >= ${todayAt} and ${orders.status} = 'completed')::integer`,
        cancelled_today: sql<number>`count(*) filter (where ${orders.created_time} >= ${todayAt} and ${orders.status} = 'cancelled')::integer`,
        period_total: sql<number>`count(*) filter (where ${orders.created_time} >= ${startAt})::integer`,
        period_open: sql<number>`count(*) filter (where ${orders.created_time} >= ${startAt} and ${open})::integer`,
        prior_total: sql<number>`count(*) filter (where ${orders.created_time} >= ${priorAt} and ${orders.created_time} < ${startAt})::integer`,
      }).from(orders).where(and(staffOrderLocation(request),
        location ? sql`${orders.location}->>'id' = ${location}` : undefined,
        sql`${orders.created_time} <= now() and (${orders.created_time} >= ${priorAt} or ${open})`));
      return reply.send(formatSuccessResponse({ message: "Order activity fetched.", data: summary }));
    } catch (error) {
      return respondToError(reply, "orders", error);
    }
  };

  constructor() {
    super(orders, {
      resource: "orders",
      searchable: ["order_number", "bill_code", "customer_name", "customer_phone"],
      order: ["-confirmed_at", "-created_time"],
      writable: ["order_type", "location", "menu", "table_ref", "note", "customer_name", "customer_phone",
        "currency_code", "currency_exponent", "items", "rules", "discount"],
      writeFilter: eq(orders.status, "draft"),
      filter: staffOrderLocation,
      async preSave(values, operation, { request, tx, existing }) {
        if (operation === "create") {
          const [profile] = await tx.select({ required: business.setup_required, complete: business.setup_completed })
            .from(business).where(eq(business.business_key, "business"));
          if (profile?.required && !profile.complete) throw new RequestError("Complete workspace setup in Settings before starting orders.", 409);
          values.creator = actorFrom(request);
        }
        if (values.location !== undefined) values.location = namedRef(values.location);
        const account = tenantAccount(request);
        if (account?.role_code === "VENDOR_STAFF" && values.location &&
            !account.locations.some(location => String(location.id) === String(values.location!.id))) {
          throw new RequestError("Order location not found.", 404);
        }
        if (values.location) {
          const [site] = await tx.select({ uuid: locations.uuid, name: locations.name }).from(locations)
            .where(and(recordIdentity(locations, String(values.location.id)), eq(locations.is_active, true))).for("share");
          if (!site) throw new RequestError("Choose an active order location.", 409);
          values.location = { id: site.uuid, name: site.name };
        }
        if (values.menu != null) values.menu = namedRef(values.menu);
        if (values.currency_code !== undefined) values.currency_code = values.currency_code.toUpperCase();
        if (values.items !== undefined) {
          if (!Array.isArray(values.items)) throw new RequestError("Invalid order items");
          values.items = values.items.map((line) => {
            if (!isObject(line) || !isRecordReference(line.product_id) || typeof line.name !== "string" || !line.name.trim() ||
                !Number.isSafeInteger(line.qty) || line.qty < 1 || !Number.isSafeInteger(line.unit_price_minor) ||
                line.unit_price_minor < 0) throw new RequestError("Invalid order item");
            const lineId = line.id ?? randomUUID();
            if (!isUuid(lineId)) throw new RequestError("Invalid order item identifier");
            return { id: lineId, product_id: line.product_id, name: line.name.trim(), qty: line.qty,
              unit_price_minor: line.unit_price_minor, discount_minor: 0, tax_minor: 0, total_minor: 0, returned_qty: 0 };
          });
          if (new Set(values.items.map((line) => line.id)).size !== values.items.length) throw new RequestError("Duplicate order item identifier");
        }
        if (values.rules !== undefined && (!Array.isArray(values.rules) || !values.rules.every((rule) =>
          isObject(rule) && ["discount", "tax", "charge"].includes(rule.kind) &&
          ["percent", "fixed"].includes(rule.value_type) && Number.isSafeInteger(rule.value) &&
          rule.value >= 0 && (rule.value_type !== "percent" || rule.value <= 10000)
        ))) throw new RequestError("Invalid order rules");
        const menuRef = values.menu === undefined ? existing?.menu : values.menu;
        if (operation !== "delete" && (values.items || values.menu !== undefined)) {
          const items = values.items ?? existing?.items;
          const sameConfirmedMenu = existing?.status === "confirmed" && String(menuRef?.id) === String(existing.menu?.id);
          const [menu] = menuRef ? await tx.select().from(menus).where(and(
            recordIdentity(menus, String(menuRef.id)), eq(menus.is_active, true), eq(menus.is_deleted, false),
          )).for("share") : [];
          let eligible = false;
          if (menuRef) {
            const [profile] = await tx.select({ timezone: business.timezone }).from(business).where(eq(business.business_key, "business"));
            eligible = !!menu && !!profile && menuAvailableAt(menu.schedule, profile.timezone);
            if (!eligible && !sameConfirmedMenu) {
              throw new RequestError("The selected menu is unavailable at this time.", 409);
            }
            if (menu && !sameConfirmedMenu) values.menu = { id: menu.uuid, name: menu.name };
            else if (sameConfirmedMenu) values.menu = existing?.menu;
          }
          const priceItems = menuRef || values.menu === null || account?.role_code === "VENDOR_STAFF" || existing?.status === "confirmed";
          if (items?.length && priceItems) {
            const references = items.map(item => item.product_id);
            const records = await tx.select().from(products).where(and(eq(products.is_deleted, false), eq(products.is_available, true), or(
              inArray(products.id, references.filter((id): id is number => typeof id === "number")),
              inArray(products.uuid, references.filter(isUuid)),
            )));
            values.items = items.map(item => {
              const product = records.find(row => row.id === item.product_id || row.uuid === item.product_id);
              if (!product) throw new RequestError("A product in this order is unavailable.", 409);
              const captured = sameConfirmedMenu ? existing?.items.find(line => line.id === item.id &&
                (product.id === line.product_id || product.uuid === line.product_id)) : undefined;
              if (captured) return { ...item, name: captured.name, unit_price_minor: captured.unit_price_minor };
              if (menuRef && !eligible) throw new RequestError("Choose an available menu before adding a new item.", 409);
              return { ...item, name: sellableName(product), unit_price_minor: menuItemPrice(menu, product) };
            });
          }
        }
        if (account?.role_code === "VENDOR_STAFF") {
          if (values.rules !== undefined) throw new RequestError("Only a Vendor Owner can supply custom order rules.", 403);
          if (operation === "create" || values.currency_code !== undefined || values.currency_exponent !== undefined) {
            const [profile] = await tx.select({ currency_code: business.currency_code, currency_exponent: business.currency_exponent })
              .from(business).where(eq(business.business_key, "business"));
            if (!profile) throw new RequestError("Business profile is unavailable.", 409);
            Object.assign(values, existing ? { currency_code: existing.currency_code, currency_exponent: existing.currency_exponent } : profile);
          }
        }
        if (values.order_type && values.rules === undefined &&
            (operation === "create" || values.order_type !== existing?.order_type ||
              (existing?.status === "draft" && values.menu !== undefined))) {
          const rules = await tx.select().from(pricingRules).where(and(
            eq(pricingRules.is_active, true), eq(pricingRules.is_deleted, false), eq(pricingRules.is_auto_apply, true),
            eq(pricingRules.applies_to, "all"), eq(pricingRules.scope, "order"),
            sql`${values.order_type}::order_type = any(${pricingRules.order_types})`,
          )).orderBy(pricingRules.uuid);
          values.rules = rules.map(rule => ({
            rule_id: rule.uuid, rule_version: rule.version, name: rule.name, kind: rule.kind, value_type: rule.value_type,
            value: rule.value, is_inclusive: rule.is_inclusive, is_taxable: rule.is_taxable, amount_minor: 0,
          }));
        }
        if (values.discount !== undefined) {
          const discount = readDiscount(values.discount);
          values.discount = discount ? { ...discount, rule_id: null, limit_bps: null } : null;
        }
        if (operation !== "delete" && account && isObject(request.body)) {
          const discount = values.discount === undefined ? existing?.discount ?? null : values.discount;
          if (discount || request.body.expected_totals !== undefined) {
            const order = { items: values.items ?? existing?.items ?? [], rules: values.rules ?? existing?.rules ?? [] };
            const totals = priceOrder(order, discount,
              { role: account.role_code, discountBps: account.discount_limit_bps, discountMax: account.discount_max_minor });
            checkQuotedTotals(request.body.expected_totals, totals, pricingVersion(order, discount));
          }
        }
        return values;
      },
    });
  }

  readonly availableMenus = (_request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const db = getTradingDatabase();
    const [profile] = await db.select({ timezone: business.timezone }).from(business).where(eq(business.business_key, "business"));
    const rows = await db.select({ uuid: menus.uuid, name: menus.name, items: menus.items, schedule: menus.schedule })
      .from(menus).where(and(eq(menus.is_active, true), eq(menus.is_deleted, false), sql`exists (
        select 1 from jsonb_array_elements(${menus.items}) as item
        join ${products} on (${products.uuid}::text = item->>'product_id' or ${products.id}::text = item->>'product_id')
        where ${products.is_available} and not ${products.is_deleted}
      )`)).orderBy(menus.name, menus.uuid);
    const data = profile ? rows.filter(row => menuAvailableAt(row.schedule, profile.timezone)) : [];
    return reply.header("Cache-Control", "no-store").send(formatSuccessResponse({ message: "Eligible menus loaded.", data }));
  });

  readonly preview = (request: FastifyRequest, reply: FastifyReply) => this.run(reply, async () => {
    const account = tenantAccount(request);
    if (!account) throw new RequestError("Workspace access denied", 403);
    const body = request.body;
    if (!isObject(body)) throw new RequestError("Expected an object body");
    if (!["dine_in", "take_away"].includes(String(body.order_type))) throw new RequestError("Invalid order type");
    if (!body.location) throw new RequestError("An order location is required");
    const draftId = body.draft_id;
    if (draftId !== undefined && !isUuid(draftId)) throw new RequestError("Invalid draft identifier");
    const values = this.parseValues(body);
    const discount = readDiscount(body.discount);
    const data = await getTradingDatabase().transaction(async tx => {
      const [existing] = draftId ? await tx.select().from(orders).where(and(eq(orders.uuid, draftId),
        staffOrderLocation(request))) : [];
      if (draftId && !existing) throw new RequestError("Draft order not found", 404);
      if (existing && existing.status !== "draft" && (existing.status !== "confirmed" || existing.payment_status !== "unpaid" ||
          (account.role_code !== "VENDOR_OWNER" && !staffHas(account, "order.edit")))) {
        throw new RequestError("Order is unavailable for editing.", 409);
      }
      const draft = await this.prepareValues(values, existing ? "update" : "create", { request, tx, ...(existing ? { existing } : {}) });
      const order = { items: draft.items ?? existing?.items ?? [], rules: draft.rules ?? existing?.rules ?? [] };
      const totals = priceOrder(order, discount,
        { role: account.role_code, discountBps: account.discount_limit_bps, discountMax: account.discount_max_minor });
      return { ...totals, pricing_version: pricingVersion(order, discount) };
    });
    return reply.header("Cache-Control", "no-store").send(formatSuccessResponse({ message: "Order totals calculated.", data }));
  });

  readonly revise = (request: OrderRequest, reply: FastifyReply) => this.run(reply, async () => {
    const body = request.body;
    if (!isObject(body) || typeof body.expected_version !== "string") throw new RequestError("An order version is required");
    const input = this.parseValues(body);
    const data = await reviseConfirmedOrder({
      orderId: request.params.id, actor: actorFrom(request), expectedVersion: body.expected_version,
      prepare: async (tx, existing, site) => {
        if ((input.location && input.location.id !== site.uuid && String(input.location.id) !== String(site.id)) ||
            (input.currency_code !== undefined && input.currency_code !== existing.currency_code) ||
            (input.currency_exponent !== undefined && input.currency_exponent !== existing.currency_exponent)) {
          throw new RequestError("A confirmed order keeps its location and currency.", 409);
        }
        const changes = await this.prepareValues({ ...input, location: { id: site.uuid, name: site.name }, currency_code: existing.currency_code,
          currency_exponent: existing.currency_exponent }, "update", { request, tx, existing });
        return { ...changes, location: { id: site.uuid, name: existing.location.name } };
      },
    });
    return reply.send(formatSuccessResponse({ message: "Order updated.", data }));
  });

  readonly confirm = orderAction("Order confirmed", (orderId, actor, body) => {
    const key = body.idempotency_key;
    if (body.expected_version !== undefined && typeof body.expected_version !== "string") {
      throw new RequestError("Invalid order version");
    }
    if (key !== undefined && (typeof key !== "string" || !key.trim() || key.trim().length > 128)) {
      throw new RequestError("Invalid confirmation reference");
    }
    return confirmOrder({
      orderId, actor,
      ...(typeof key === "string" ? { idempotencyKey: key.trim() } : {}),
      ...(typeof body.expected_version === "string" ? { expectedVersion: body.expected_version } : {}),
      ...(Object.hasOwn(body, "discount") ? { discount: readDiscount(body.discount) } : {}),
    });
  }, { locationCheckedInTransaction: true });

  readonly cancel = orderAction("Order cancelled", (orderId, actor, body) => {
    if (typeof body.reason_code !== "string" || !body.reason_code.trim()) throw new RequestError("A cancellation reason is required", 422);
    return cancelOrder({
      orderId, actor, reasonCode: body.reason_code.trim(),
      ...(typeof body.reason_note === "string" ? { reasonNote: body.reason_note } : {}),
    });
  });

  readonly complete = orderAction("Order completed", (orderId, actor) => completeOrder({ orderId, actor }));

  readonly settleRefund = async (request: FastifyRequest<{ Params: { id: string; refund_id: string } }>, reply: FastifyReply) => {
    try {
      if (tenantAccount(request)?.role_code !== "VENDOR_OWNER") throw new RequestError("Owner access required.", 403);
      const { id, refund_id } = request.params;
      const order = await settleOrderRefund(id, refund_id, actorFrom(request));
      return reply.send(formatSuccessResponse({ message: "Refund settlement recorded.", data: order }));
    } catch (error) {
      return respondToError(reply, "orders", error);
    }
  };

  readonly recordPayment = orderAction("Payment recorded", (orderId, actor, body) => {
    const method = parsePaymentMethod(body.method);
    if (!method) throw new RequestError("Choose Cash, UPI or Card", 422);
    return recordOrderPayment({ orderId, actor, method });
  });

  readonly returnItems = orderAction("Order returned", (orderId, actor, body) => {
    if (!Array.isArray(body.items)) throw new RequestError("Return items are required", 422);
    const items = body.items.map((item) => {
      if (!isObject(item) || !isUuid(item.item_id) || typeof item.qty !== "number" ||
          (item.restock !== undefined && typeof item.restock !== "boolean")) throw new RequestError("Invalid return item", 422);
      return { itemId: item.item_id, qty: item.qty, restock: item.restock ?? false };
    });
    if (body.refund_minor !== undefined && (typeof body.refund_minor !== "number" || !Number.isSafeInteger(body.refund_minor))) {
      throw new RequestError("Invalid adjusted refund", 422);
    }
    if (typeof body.reason_note === "string" && body.reason_note.length > 500) throw new RequestError("Return reason is too long", 422);
    return returnOrderItems({
      orderId, actor, items,
      ...(typeof body.reason_note === "string" ? { reasonNote: body.reason_note.trim() } : {}),
      ...(typeof body.refund_minor === "number" ? { refundOverride: body.refund_minor } : {}),
    });
  });
}

export default new OrderController();
