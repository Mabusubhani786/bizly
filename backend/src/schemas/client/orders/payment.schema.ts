/**
 * Payment record (F-14) — **recorded, never processed** (BR-012, RULE-12).
 *
 * `method` is a vendor-defined offline label such as "Cash" or "Card at
 * external terminal". There is no gateway, no provider id, no card data and no
 * online refund anywhere in this collection, by client directive.
 *
 * Change is computed for cash (AC-21) and stored rather than recalculated.
 *
 * Immutable per PRD §16: correcting a payment means appending a reversing
 * record, not editing one (BR-015).
 */

import mongoose, { Schema } from "mongoose";
import { immutableDocument } from "../../shared/immutable.ts";
import {
  actorFields,
  moneyField,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export interface IPayment {
  customer_id: mongoose.Types.ObjectId;
  order_id: mongoose.Types.ObjectId;
  /** Vendor-configured offline label. F-14 keeps history even if later disabled. */
  method: string;
  amount_minor: number;
  /** Cash overpayment returned to the customer (AC-21). */
  change_minor: number;
  reference?: string;
  /** A-03: an unpaid or pay-later order is permitted. */
  is_pay_later: boolean;
  created_date?: Date;
  created_by?: mongoose.Types.ObjectId;
}

export type PaymentDocument = mongoose.Document<unknown, object, IPayment> & IPayment;

export const paymentSchema = new Schema<PaymentDocument>(
  {
    customer_id: customerField(),
    order_id: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    method: { type: String, required: true, trim: true, maxlength: 100 },
    amount_minor: moneyField(),
    change_minor: { type: Number, default: 0, min: 0 },
    reference: { type: String, trim: true, maxlength: 200 },
    is_pay_later: { type: Boolean, default: false },
    ...actorFields(),
  },
  { ...timestampOptions, collection: "payment" }
);

paymentSchema.index({ customer_id: 1, order_id: 1 });
// F-18 analytics: payment method mix.
paymentSchema.index({ customer_id: 1, method: 1, created_date: -1 });

immutableDocument(paymentSchema);
