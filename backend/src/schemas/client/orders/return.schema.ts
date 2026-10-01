/**
 * Return (F-17) — a partial reversal of a completed order.
 *
 * The original order stays intact (F-17 business rules); only its status
 * becomes `partially_returned` or `fully_returned`. This document holds the
 * per-item quantities, reasons and refund amounts.
 *
 * `refund_minor` defaults to the item's proportional share of the order total —
 * including its share of discount, tax and charges (FR-050, EC-08) — computed
 * by the service layer and stored here. Owner-only adjustment is also recorded
 * here as the difference between computed and recorded, so the audit trail shows
 * that a human changed it.
 *
 * `restock` is per item, not per return: a returned item may be unsellable
 * (F-17 restock flag), in which case stock is not restored.
 *
 * Immutable per PRD §16.
 */

import mongoose, { Schema } from "mongoose";
import { immutableDocument } from "../../shared/immutable.ts";
import {
  actorFields,
  moneyField,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export interface IReturnItem {
  order_item_product_id: mongoose.Types.ObjectId;
  quantity: number;
  reason_code: string;
  restock: boolean;
  /** FR-050: proportional share of the paid value. */
  refund_minor: number;
  /** Set when an Owner overrode the computed refund (FR-050). */
  is_adjusted: boolean;
}

export interface IReturn {
  customer_id: mongoose.Types.ObjectId;
  order_id: mongoose.Types.ObjectId;
  items: IReturnItem[];
  total_refund_minor: number;
  reason_note?: string;
  /** BR-012: refunded in cash offline, never processed online. */
  is_refund_settled: boolean;
  created_date?: Date;
  created_by: mongoose.Types.ObjectId;
}

export type ReturnDocument = mongoose.Document<unknown, object, IReturn> & IReturn;

const returnItemSchema = new Schema<IReturnItem>(
  {
    order_item_product_id: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      // FR-051 / AC-26: exceeding purchased-minus-returned is rejected in the
      // service layer; the schema only guarantees a positive whole number.
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 1,
        message: "Return quantity must be an integer of at least 1",
      },
    },
    reason_code: { type: String, required: true, trim: true, maxlength: 100 },
    restock: { type: Boolean, default: true },
    refund_minor: moneyField(),
    is_adjusted: { type: Boolean, default: false },
  },
  { _id: false }
);

export const returnSchema = new Schema<ReturnDocument>(
  {
    customer_id: customerField(),
    order_id: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    items: { type: [returnItemSchema], default: [] },
    total_refund_minor: moneyField(),
    reason_note: { type: String, trim: true, maxlength: 500 },
    is_refund_settled: { type: Boolean, default: false },
    created_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { ...timestampOptions, collection: "return" }
);

returnSchema.index({ customer_id: 1, order_id: 1 });
// RULE-07: returns reduce revenue in the period the return occurs.
returnSchema.index({ customer_id: 1, created_date: -1 });

immutableDocument(returnSchema);
