/**
 * Cancellation (F-16) — an immutable reversal record.
 *
 * The order itself moves to `cancelled`; this document records who cancelled
 * it, why, and that stock was restored. Nothing is deleted (F-16 business rules)
 * and the order number is never reused (EC-09).
 *
 * `refund_due` is the "Refund due (manual)" flag from FR-048: Bizly never
 * moves money, so a human settles it offline and then sets `refund_settled_at`
 * on the *order*. This record stays immutable once written.
 */

import mongoose, { Schema } from "mongoose";
import { immutableDocument } from "../../shared/immutable.ts";
import {
  actorFields,
  moneyField,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export interface ICancellation {
  customer_id: mongoose.Types.ObjectId;
  order_id: mongoose.Types.ObjectId;
  /** F-16 / FR-047: reason is mandatory. */
  reason_code: string;
  reason_note?: string;
  /** Amount a human still needs to refund outside the platform. */
  refund_due_minor: number;
  refund_due: boolean;
  /** Quantities added back to stock, recorded for the ledger cross-check. */
  restocked_items: {
    product_id: mongoose.Types.ObjectId;
    quantity: number;
  }[];
  created_date?: Date;
  created_by: mongoose.Types.ObjectId;
}

export type CancellationDocument = mongoose.Document<unknown, object, ICancellation> & ICancellation;

const restockedItemSchema = new Schema(
  {
    product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

export const cancellationSchema = new Schema<CancellationDocument>(
  {
    customer_id: customerField(),
    order_id: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    reason_code: { type: String, required: true, trim: true, maxlength: 100 },
    reason_note: { type: String, trim: true, maxlength: 500 },
    refund_due_minor: { ...moneyField(), default: 0 },
    refund_due: { type: Boolean, default: false },
    restocked_items: { type: [restockedItemSchema], default: [] },
    created_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { ...timestampOptions, collection: "cancellation" }
);

cancellationSchema.index({ customer_id: 1, order_id: 1 });
// F-18 analytics: cancellation count and value.
cancellationSchema.index({ customer_id: 1, created_date: -1 });

immutableDocument(cancellationSchema);
