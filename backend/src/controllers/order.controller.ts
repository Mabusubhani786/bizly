import mongoose from "mongoose";
import type { FastifyReply, FastifyRequest } from "fastify";
import RestController from "@/helper/rest.controller.ts";
import {
  cancelOrder,
  confirmOrder,
  returnOrderItems,
} from "@/helper/order-engine.ts";
import { OrderError } from "@/helper/order-engine.ts";
import type { AuthedRequest } from "@/helper/auth.guard.ts";
import { formatSuccessResponse } from "@/helper/response-formatter.ts";
import Order, { type IOrder } from "@/schemas/order.schema.ts";

/**
 * The actor comes from the verified token, never the request body. `requireAuth`
 * has already rejected anything unsigned, so `sub` is trustworthy here — and the
 * audit trail must not be forgeable by a client that posts a different `_id`.
 */
const actorFrom = (request: FastifyRequest) => {
  const claims = (request as AuthedRequest).auth;
  return {
    _id: new mongoose.Types.ObjectId(claims?.sub ?? ""),
    name: String(claims?.email ?? ""),
  };
};

/**
 * Draft CRUD plus the three lifecycle routes.
 *
 * The CRUD half only ever holds a `draft`: PUT can move a draft's items, but
 * nothing here assigns `order_number`, `bill_code`, `totals` or `confirmed_at`,
 * because those come from the `withTransaction` engine in `order-engine.ts` and
 * a generic `findOneAndUpdate` cannot do any of it. Confirm / cancel / return
 * are therefore exposed as explicit POST routes below that delegate to it.
 */
class OrderController extends RestController<IOrder, Partial<IOrder>> {
  protected override readonly model = Order;

  /**
   * Orders have no `is_deleted` — a cancelled order is a status, not a deletion,
   * and a bill must stay retrievable forever. So no `hasSoftDelete`.
   */
  protected override getSearchFields(): string[] {
    return ["order_number", "bill_code", "customer_name", "customer_phone"];
  }

  /**
   * Newest-first, confirmed orders ahead of drafts. A draft has no order number
   * yet, so sorting on `order_number` alone orders the till view arbitrarily.
   */
  constructor() {
    super({
      tableName: "orders",
      schema: "orders",
      lookupID: "_id",
      searchAble: true,
      orderBy: "-confirmed_at -created_date",
    });
  }

  // ---- Lifecycle: confirm / cancel / return --------------------------------
  //
  // Handlers only. The transaction itself lives in `order-engine.ts`, because
  // it spans `order`, `product`, `counter` and `stock_ledger` and a controller
  // has no business owning that. Each one resolves the actor from the verified
  // token — never from the body, which a client could set to anything.

  /** POST /orders/:id/confirm  { discount?, idempotency_key? } */
  public readonly confirm = async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) => {
    const actor = actorFrom(request);
    const body = (request.body ?? {}) as {
      discount?: { type: "percent" | "fixed"; value: number };
      idempotency_key?: string;
    };
    const order = await confirmOrder({
      orderId: new mongoose.Types.ObjectId(request.params.id),
      actor,
      ...(body.idempotency_key ? { idempotencyKey: body.idempotency_key } : {}),
      discount: body.discount ?? null,
    });
    return reply.code(200).send(
      formatSuccessResponse({ message: "Order confirmed", data: order }),
    );
  };

  /** POST /orders/:id/cancel  { reason_code, reason_note? } */
  public readonly cancel = async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) => {
    const actor = actorFrom(request);
    const body = (request.body ?? {}) as {
      reason_code?: string;
      reason_note?: string;
    };
    if (!body.reason_code) {
      throw new OrderError(
        "A cancellation reason_code is required",
        "REASON_REQUIRED",
        422,
      );
    }
    const order = await cancelOrder({
      orderId: new mongoose.Types.ObjectId(request.params.id),
      actor,
      reasonCode: body.reason_code,
      ...(body.reason_note ? { reasonNote: body.reason_note } : {}),
    });
    return reply.code(200).send(
      formatSuccessResponse({ message: "Order cancelled", data: order }),
    );
  };

  /** POST /orders/:id/returns  { items: [{ item_id, qty, restock }], reason_note? } */
  public readonly returnItems = async (
    request: FastifyRequest<{ Params: { id: string } }>,
    reply: FastifyReply,
  ) => {
    const actor = actorFrom(request);
    const body = (request.body ?? {}) as {
      items?: { item_id: string; qty: number; restock?: boolean }[];
      reason_note?: string;
    };
    const order = await returnOrderItems({
      orderId: new mongoose.Types.ObjectId(request.params.id),
      actor,
      items: (body.items ?? []).map((i) => ({
        itemId: new mongoose.Types.ObjectId(i.item_id),
        qty: i.qty,
        restock: i.restock ?? false,
      })),
      ...(body.reason_note ? { reasonNote: body.reason_note } : {}),
    });
    return reply.code(200).send(
      formatSuccessResponse({ message: "Order returned", data: order }),
    );
  };
}

export default new OrderController();
