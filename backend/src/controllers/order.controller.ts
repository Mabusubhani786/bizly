import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import RestController, { isObject, isRecordReference, isUuid, RequestError, respondToError } from "@/helper/rest.controller.ts";
import { cancelOrder, confirmOrder, recordOrderPayment, returnOrderItems } from "@/helper/order-engine.ts";
import { parsePaymentMethod } from "@/helper/payment-method.ts";
import type { AuthedRequest } from "@/helper/auth.guard.ts";
import { formatSuccessResponse } from "@/helper/response-formatter.ts";
import { orders, type NamedRef } from "../../drizzle/schema.ts";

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
      prepare(values, operation, { request }) {
        if (operation === "create") values.creator = actorFrom(request);
        if (values.location !== undefined) values.location = namedRef(values.location);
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
