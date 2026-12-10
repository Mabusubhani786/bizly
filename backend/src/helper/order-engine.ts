/**
 * Order confirm / cancel / return — the `withTransaction` engine from SCHEMA.md §5.
 *
 * Everything here is one atomic unit per operation:
 *   confirm — counter `$inc` for the number, bill_code, RULE-03 totals snapshot,
 *             a guarded stock decrement and one append-only ledger row per line
 *   cancel  — status flip, restock, ledger reversal, `cancellation{}`
 *   return  — guarded `returned_qty` `$inc`, proportional refund, optional restock
 *
 * Why a transaction and not application-level checks: two Staff confirming at
 * the same till must not read the same sequence number (counter `$inc` is the
 * only thing that prevents it), and stock must not go negative between a read
 * and a write. MongoDB's single-document atomicity cannot span `order`,
 * `product`, `counter` and `stock_ledger`, so `withTransaction` is the floor,
 * not a nicety. Verified available on this Atlas cluster (`atlas-*` replica set).
 *
 * Rule references: RULE-03 (totals), RULE-04 (discount clamp), RULE-06 (the
 * snapshot is what makes later rule edits harmless), RULE-07 (cancelled orders
 * are not sales; returns reduce the period of the return), RULE-08 (stock moves
 * only through these paths), AC-26 (returned ≤ purchased), FR-035 (confirm is
 * idempotent).
 *
 * ponytail: `negative_stock_policy` is a per-business setting and is NOT read
 * here — a short stock guard rejects the confirmation outright. If an operator
 * needs to oversell, add the policy read to the guard rather than removing it.
 */

import mongoose from "mongoose";
import { computeOrderTotals } from "@/helper/order-totals.ts";
import type { OrderDocument } from "@/schemas/order.schema.ts";
import Order from "@/schemas/order.schema.ts";
import Counter from "@/schemas/counter.schema.ts";
import Product from "@/schemas/product.schema.ts";
import StockLedger from "@/schemas/stock-ledger.schema.ts";

export class OrderError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "OrderError";
  }
}

type ActorRef = { _id: mongoose.Types.ObjectId; name: string };

/** `order:<location_code>:<yyyymmdd>` — one row per location per day. */
const counterId = (locationCode: string, at: Date) =>
  `order:${locationCode}:${at.toISOString().slice(0, 10).replace(/-/g, "")}`;

const yyyymmdd = (at: Date) =>
  at.toISOString().slice(0, 10).replace(/-/g, "");

interface ConfirmInput {
  orderId: mongoose.Types.ObjectId;
  actor: ActorRef;
  /** FR-035: a repeated confirm with the same key returns the same order. */
  idempotencyKey?: string;
  /** The discount the actor applied, already authorised against RULE-04. */
  discount?: { type: "percent" | "fixed"; value: number } | null;
}

export async function confirmOrder({
  orderId,
  actor,
  idempotencyKey,
  discount = null,
}: ConfirmInput): Promise<OrderDocument> {
  const session = await mongoose.startSession();
  try {
    let result!: OrderDocument;
    await session.withTransaction(async () => {
      // FR-035: an idempotent replay returns the order that already exists
      // instead of confirming a second one.
      if (idempotencyKey) {
        const replay = await Order.findOne({ idempotency_key: idempotencyKey })
          .session(session);
        if (replay) {
          result = replay;
          return;
        }
      }

      const order = await Order.findById(orderId).session(session);
      if (!order) {
        throw new OrderError("Order not found", "ORDER_NOT_FOUND", 404);
      }
      if (order.status === "confirmed") {
        throw new OrderError(
          "Order is already confirmed",
          "ALREADY_CONFIRMED",
          409,
        );
      }
      if (order.status !== "draft") {
        throw new OrderError(
          `Cannot confirm an order in status "${order.status}"`,
          "INVALID_STATUS",
          409,
        );
      }
      if (order.items.length === 0) {
        throw new OrderError(
          "Cannot confirm an order with no items",
          "EMPTY_ORDER",
          422,
        );
      }

      const at = new Date();

      // --- counter $inc: the ONLY way to get an uncontested sequence number --
      const key = counterId(order.location.name, at);
      const counter = await Counter.findByIdAndUpdate(
        key,
        { $inc: { seq: 1 } },
        { new: true, upsert: true, session },
      );
      const orderNumber = `${order.location.name.replace(/[^A-Za-z0-9]/g, "").toUpperCase()}-${yyyymmdd(at)}-${String(counter.seq).padStart(4, "0")}`;

      // --- RULE-03: snapshot the totals with the rules as they are NOW ------
      // RULE-06 holds because these numbers are written once and never
      // recomputed; editing a tax rule later cannot rewrite this bill.
      const rules = order.rules.map((r) => ({
        kind: r.kind,
        value_type: r.value_type,
        value: r.value,
        is_inclusive: r.is_inclusive,
      }));
      const totals = computeOrderTotals(
        order.items.map((i) => ({
          unit_price_minor: i.unit_price_minor,
          qty: i.qty,
        })),
        rules,
        discount,
      );

      // --- guarded stock decrement, per line, one query each ----------------
      for (const line of order.items) {
        const product = await Product.findById(line.product_id).session(session);
        if (!product) {
          throw new OrderError(
            `Product no longer exists for line "${line.name}"`,
            "PRODUCT_MISSING",
            409,
          );
        }
        // Untracked products are not stock-managed (F-15) — skip them entirely.
        if (!product.track_inventory) continue;

        // The guard is in the filter, so two concurrent confirms of the last
        // two units cannot both pass.
        const decremented = await Product.updateOne(
          { _id: product._id, stock: { $gte: line.qty } },
          { $inc: { stock: -line.qty } },
          { session },
        );
        if (decremented.modifiedCount !== 1) {
          throw new OrderError(
            `Not enough stock for "${line.name}" (need ${line.qty}, have ${product.stock})`,
            "INSUFFICIENT_STOCK",
            409,
          );
        }

        await new StockLedger({
          product: { _id: product._id, name: product.name },
          delta: -line.qty,
          before: product.stock,
          after: product.stock - line.qty,
          reason: "order_confirmed",
          order_id: order._id,
          actor,
        }).save({ session });
      }

      order.order_number = orderNumber;
      order.bill_code = orderNumber;
      order.status = "confirmed";
      order.totals = totals;
      order.confirmed_at = at;
      order.discount = discount
        ? { ...discount, rule_id: null, limit_bps: null }
        : null;
      if (idempotencyKey) order.idempotency_key = idempotencyKey;
      await order.save({ session });

      result = order;
    });
    return result;
  } finally {
    await session.endSession();
  }
}

interface CancelInput {
  orderId: mongoose.Types.ObjectId;
  actor: ActorRef;
  reasonCode: string;
  reasonNote?: string;
}

/**
 * RULE-07: a cancelled order never counted as sales, so the stock goes back and
 * the ledger gets an opposing entry. A correction is never an edit (FR-044).
 */
export async function cancelOrder({
  orderId,
  actor,
  reasonCode,
  reasonNote,
}: CancelInput): Promise<OrderDocument> {
  const session = await mongoose.startSession();
  try {
    let result!: OrderDocument;
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new OrderError("Order not found", "ORDER_NOT_FOUND", 404);
      if (order.status === "cancelled") {
        throw new OrderError("Order is already cancelled", "ALREADY_CANCELLED", 409);
      }
      if (order.status !== "confirmed" && order.status !== "partially_returned") {
        throw new OrderError(
          `Cannot cancel an order in status "${order.status}"`,
          "INVALID_STATUS",
          409,
        );
      }

      const at = new Date();

      // Restock only what was never returned. Restocking returned units would
      // double-count them: the return already put them back.
      for (const line of order.items) {
        const restockQty = line.qty - line.returned_qty;
        if (restockQty <= 0) continue;
        const product = await Product.findById(line.product_id).session(session);
        if (!product || !product.track_inventory) continue;
        await Product.updateOne(
          { _id: product._id },
          { $inc: { stock: restockQty } },
          { session },
        );
        await new StockLedger({
          product: { _id: product._id, name: product.name },
          delta: restockQty,
          before: product.stock,
          after: product.stock + restockQty,
          reason: "order_cancelled",
          order_id: order._id,
          actor,
        }).save({ session });
      }

      order.status = "cancelled";
      order.cancellation = {
        reason_code: reasonCode,
        // exactOptionalPropertyTypes: an absent note must be absent, not undefined.
        ...(reasonNote ? { reason_note: reasonNote } : {}),
        by: actor,
        at,
        refund_due_minor: order.totals?.grand_minor ?? 0,
      };
      // A refund owed keeps the daily reminder running.
      order.refund_pending = (order.totals?.grand_minor ?? 0) > 0;
      await order.save({ session });

      result = order;
    });
    return result;
  } finally {
    await session.endSession();
  }
}

interface ReturnLine {
  itemId: mongoose.Types.ObjectId;
  qty: number;
  restock: boolean;
}

interface ReturnInput {
  orderId: mongoose.Types.ObjectId;
  actor: ActorRef;
  items: ReturnLine[];
  reasonNote?: string;
}

/**
 * AC-26: returning more than was bought is impossible, and it must be impossible
 * under concurrency. The `returned_qty < qty` guard lives in the `$inc` filter,
 * so a read-then-write race cannot let two returns each pass a check that only
 * one should.
 */
export async function returnOrderItems({
  orderId,
  actor,
  items,
  reasonNote,
}: ReturnInput): Promise<OrderDocument> {
  if (items.length === 0) {
    throw new OrderError("A return must contain at least one line", "EMPTY_RETURN", 422);
  }
  const session = await mongoose.startSession();
  try {
    let result!: OrderDocument;
    await session.withTransaction(async () => {
      const order = await Order.findById(orderId).session(session);
      if (!order) throw new OrderError("Order not found", "ORDER_NOT_FOUND", 404);
      if (order.status !== "confirmed" && order.status !== "partially_returned") {
        throw new OrderError(
          `Cannot return items from an order in status "${order.status}"`,
          "INVALID_STATUS",
          409,
        );
      }
      if (order.returns.length >= 20) {
        throw new OrderError(
          "This order has reached the 20-return limit",
          "RETURN_LIMIT",
          422,
        );
      }

      const at = new Date();
      const returnedItems: {
        item_id: mongoose.Types.ObjectId;
        name: string;
        qty: number;
        restock: boolean;
        refund_minor: number;
      }[] = [];
      let refundMinor = 0;

      for (const req of items) {
        const index = order.items.findIndex((i) => i._id.equals(req.itemId));
        if (index === -1) {
          throw new OrderError(
            "A returned line does not belong to this order",
            "ITEM_MISMATCH",
            422,
          );
        }
        const line = order.items[index];
        if (!line) {
          throw new OrderError(
            "A returned line does not belong to this order",
            "ITEM_MISMATCH",
            422,
          );
        }

        // AC-26 guard. The bound is a NUMBER, not `"$items.$[el].qty"` — MongoDB
        // does not evaluate aggregation expressions inside a plain filter, so a
        // `$lt` against a field path there matches nothing rather than comparing.
        //
        // A numeric `$lte` is still correct under concurrency: this runs inside a
        // transaction, so a competing return either commits first (and our write
        // hits the guard) or lands after we commit and sees the incremented value.
        // There is no read-then-write window here because the snapshot we read
        // `line` from is the same snapshot our write is validated against.
        const remaining = line.qty - line.returned_qty;
        if (req.qty > remaining) {
          throw new OrderError(
            `Returning ${req.qty} of "${line.name}" exceeds the ${remaining} remaining`,
            "OVER_RETURN",
            409,
          );
        }
        const updated = await Order.updateOne(
          {
            _id: order._id,
            items: {
              $elemMatch: {
                _id: line._id,
                returned_qty: { $lte: line.qty - req.qty },
              },
            },
          },
          { $inc: { "items.$[el].returned_qty": req.qty } },
          { arrayFilters: [{ "el._id": line._id }], session },
        );
        if (updated.modifiedCount !== 1) {
          throw new OrderError(
            `Returning ${req.qty} of "${line.name}" exceeds the ${line.qty - line.returned_qty} remaining`,
            "OVER_RETURN",
            409,
          );
        }
        line.returned_qty += req.qty;

        // Proportional refund from the line's own totals (EC-08): the schema
        // keeps per-line discount and tax precisely so this stays exact.
        const perUnit = line.qty === 0 ? 0 : line.total_minor / line.qty;
        const lineRefund = Math.round(perUnit * req.qty);
        refundMinor += lineRefund;

        if (req.restock) {
          const product = await Product.findById(line.product_id).session(session);
          if (product?.track_inventory) {
            await Product.updateOne(
              { _id: product._id },
              { $inc: { stock: req.qty } },
              { session },
            );
            await new StockLedger({
              product: { _id: product._id, name: product.name },
              delta: req.qty,
              before: product.stock,
              after: product.stock + req.qty,
              reason: "return_restocked",
              order_id: order._id,
              actor,
            }).save({ session });
          }
        }

        returnedItems.push({
          item_id: line._id,
          name: line.name,
          qty: req.qty,
          restock: req.restock,
          refund_minor: lineRefund,
        });
      }

      order.returns.push({
        _id: new mongoose.Types.ObjectId(),
        at,
        by: actor,
        // exactOptionalPropertyTypes: absent note must be absent, not undefined.
        ...(reasonNote ? { reason_note: reasonNote } : {}),
        items: returnedItems,
        refund_minor: refundMinor,
      });

      // RULE-07: partial vs full decides whether the order is fully returned.
      const allReturned = order.items.every((i) => i.returned_qty >= i.qty);
      order.status = allReturned ? "fully_returned" : "partially_returned";
      order.refund_pending = refundMinor > 0;
      await order.save({ session });

      result = order;
    });
    return result;
  } finally {
    await session.endSession();
  }
}
