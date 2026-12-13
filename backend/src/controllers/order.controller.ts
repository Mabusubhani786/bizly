import { randomUUID } from "node:crypto";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import RestController, { isObject, isRecordReference, isUuid, recordIdentity, RequestError, respondToError } from "@/helper/rest.controller.ts";
import { cancelOrder, completeOrder, confirmOrder, recordOrderPayment, returnOrderItems, settleOrderRefund } from "@/helper/order-engine.ts";
import { parsePaymentMethod } from "@/helper/payment-method.ts";
import type { AuthedRequest } from "@/helper/auth.guard.ts";
import { formatSuccessResponse } from "@/helper/response-formatter.ts";
import { business, orders, pricingRules, products, type NamedRef } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { staffOrderLocation, tenantAccount } from "../router/tenant-access.ts";
import { computeOrderTotals } from "../helper/order-totals.ts";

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

type OrderRequest = FastifyRequest<{ Params: { id: string } }>;

function orderAction(
  message: string,
  run: (id: string, actor: NamedRef, body: Record<string, unknown>) => Promise<unknown>,
) {
  return async (request: OrderRequest, reply: FastifyReply) => {
    try {
      const id = request.params.id;
      const account = tenantAccount(request);
      if (account?.role_code === "VENDOR_STAFF") {
        const [order] = await getTradingDatabase().select({ items: orders.items, rules: orders.rules }).from(orders)
          .where(and(recordIdentity(orders, id), staffOrderLocation(request)));
        if (!order) throw new RequestError("Order not found", 404);
        const discount = isObject(request.body) && isObject(request.body.discount) ? request.body.discount : null;
        if (message === "Order confirmed") {
          const selected = discount && (discount.type === "fixed" || discount.type === "percent") &&
            typeof discount.value === "number" && Number.isSafeInteger(discount.value) && discount.value >= 0
            ? { type: discount.type, value: discount.value } as Parameters<typeof computeOrderTotals>[2] : null;
          const totals = computeOrderTotals(order.items, order.rules, selected);
          if (!Number.isSafeInteger(totals.subtotal_minor)) throw new RequestError("Order total exceeds the supported range.", 422);
          const discountMaximum = Number(BigInt(totals.subtotal_minor) * BigInt(account.discount_limit_bps) / 10000n);
          if (totals.discount_minor > Math.min(discountMaximum, account.discount_max_minor ?? Infinity)) {
            throw new RequestError("Discount exceeds your allowed limit.", 403);
          }
        }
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
  constructor() {
    super(orders, {
      resource: "orders",
      searchable: ["order_number", "bill_code", "customer_name", "customer_phone"],
      order: ["-confirmed_at", "-created_time"],
      writable: ["order_type", "location", "menu", "table_ref", "note", "customer_name", "customer_phone",
        "currency_code", "currency_exponent", "items", "rules"],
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
          throw new RequestError("Order location is unavailable.", 403);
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
            if (line.total_minor !== undefined && (!Number.isSafeInteger(line.total_minor) || line.total_minor < 0)) {
              throw new RequestError("Invalid order item total");
            }
            return { id: lineId, product_id: line.product_id, name: line.name.trim(), qty: line.qty,
              unit_price_minor: line.unit_price_minor, discount_minor: 0, tax_minor: 0, total_minor: line.total_minor ?? 0, returned_qty: 0 };
          });
          if (new Set(values.items.map((line) => line.id)).size !== values.items.length) throw new RequestError("Duplicate order item identifier");
        }
        if (values.rules !== undefined && (!Array.isArray(values.rules) || !values.rules.every((rule) =>
          isObject(rule) && ["discount", "tax", "charge"].includes(rule.kind) &&
          ["percent", "fixed"].includes(rule.value_type) && Number.isSafeInteger(rule.value) &&
          rule.value >= 0 && (rule.value_type !== "percent" || rule.value <= 10000)
        ))) throw new RequestError("Invalid order rules");
        if (account?.role_code === "VENDOR_STAFF") {
          if (values.rules !== undefined) throw new RequestError("Only a Vendor Owner can supply custom order rules.", 403);
          if (values.items?.length) {
            const references = values.items.map(item => item.product_id);
            const records = await tx.select().from(products).where(and(eq(products.is_deleted, false), eq(products.is_available, true), or(
              inArray(products.id, references.filter((id): id is number => typeof id === "number")),
              inArray(products.uuid, references.filter(isUuid)),
            )));
            for (const item of values.items) {
              const product = records.find(row => row.id === item.product_id || row.uuid === item.product_id);
              if (!product) throw new RequestError("A product in this order is unavailable.", 409);
              item.name = product.name;
              item.unit_price_minor = product.price_minor;
            }
          }
          if (operation === "create" || values.currency_code !== undefined || values.currency_exponent !== undefined) {
            const [profile] = await tx.select({ currency_code: business.currency_code, currency_exponent: business.currency_exponent })
              .from(business).where(eq(business.business_key, "business"));
            if (!profile) throw new RequestError("Business profile is unavailable.", 409);
            Object.assign(values, existing ? { currency_code: existing.currency_code, currency_exponent: existing.currency_exponent } : profile);
          }
        }
        if (values.order_type && values.rules === undefined &&
            (operation === "create" || values.order_type !== existing?.order_type)) {
          const rules = await tx.select().from(pricingRules).where(and(
            eq(pricingRules.is_active, true), eq(pricingRules.is_deleted, false), eq(pricingRules.is_auto_apply, true),
            eq(pricingRules.applies_to, "all"), eq(pricingRules.scope, "order"),
            sql`${values.order_type}::order_type = any(${pricingRules.order_types})`,
          ));
          values.rules = rules.map(rule => ({
            rule_id: rule.uuid, rule_version: rule.version, name: rule.name, kind: rule.kind, value_type: rule.value_type,
            value: rule.value, is_inclusive: rule.is_inclusive, is_taxable: rule.is_taxable, amount_minor: 0,
          }));
        }
        return values;
      },
    });
  }

  readonly confirm = orderAction("Order confirmed", (orderId, actor, body) => {
    const key = body.idempotency_key;
    if (key !== undefined && (typeof key !== "string" || !key.trim() || key.trim().length > 128)) {
      throw new RequestError("Invalid confirmation reference");
    }
    const discount = body.discount;
    if (discount != null && (!isObject(discount) || (discount.type !== "percent" && discount.type !== "fixed") ||
        typeof discount.value !== "number" || !Number.isSafeInteger(discount.value) ||
        discount.value < 0 || (discount.type === "percent" && discount.value > 10000))) {
      throw new RequestError("Invalid discount");
    }
    return confirmOrder({
      orderId, actor,
      ...(typeof key === "string" ? { idempotencyKey: key.trim() } : {}),
      discount: discount as Parameters<typeof confirmOrder>[0]["discount"] ?? null,
    });
  });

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
    return returnOrderItems({
      orderId, actor, items,
      ...(typeof body.reason_note === "string" ? { reasonNote: body.reason_note } : {}),
    });
  });
}

export default new OrderController();
