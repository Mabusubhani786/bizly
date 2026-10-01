/**
 * Order (F-12, F-13). The most performance-sensitive document in the system.
 *
 * Everything needed to reproduce a bill is embedded, per stack §9 "embed what
 * belongs tightly to one parent and must remain immutable":
 *
 *   - `items[]`        — each carries the price captured at confirmation
 *   - `rules_snapshot` — the discount/tax/charge rules as they were applied
 *   - `currency`       — ISO code + exponent at confirmation
 *
 * This is what makes RULE-06 and EC-07 true: editing a tax rule or changing a
 * product price later cannot alter a confirmed order, because the order does
 * not re-read either.
 *
 * Money is integer minor units throughout (stack §14). `rounding_delta_minor`
 * holds the rounding difference separately, per RULE-03 step 6.
 *
 * `idempotency_key` carries the unique (customer_id, key) index that makes
 * FR-035 double-tap protection a database guarantee rather than application
 * logic.
 */

import mongoose, { Schema } from "mongoose";
import { ORDER_TYPES, type OrderType } from "../pricing/pricing-rule.schema.ts";
import {
  actorFields,
  moneyField,
  optionalMoneyField,
  percentBpsField,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export const ORDER_STATUS = [
  "draft",
  "confirmed",
  "completed",
  "cancelled",
  "partially_returned",
  "fully_returned",
] as const;

export type OrderStatus = (typeof ORDER_STATUS)[number];

export interface IOrderItem {
  product_id: mongoose.Types.ObjectId;
  /** Captured name and price at confirmation, so a later rename does not rewrite it. */
  name: string;
  unit_price_minor: number;
  quantity: number;
  notes?: string;
  /** Item-level discount (RULE-03 applies item discounts before order-level). */
  discount_minor: number;
  discount_bps: number | null;
  is_taxable: boolean;
}

export interface IAppliedRule {
  rule_id: mongoose.Types.ObjectId | null;
  kind: "discount" | "tax" | "charge";
  name: string;
  value_type: "percent" | "fixed";
  value_bps: number | null;
  value_minor: number | null;
  is_inclusive: boolean;
  is_taxable: boolean;
  amount_minor: number;
  /** Preserved from the pricing rule version at application time (F-11). */
  rule_version: number;
}

export interface IOrder {
  customer_id: mongoose.Types.ObjectId;
  location_id: mongoose.Types.ObjectId;

  /** Sequential per location per day; assigned inside the confirm transaction. */
  order_number: string;
  /** F-23: the compact code a bill QR encodes. Never contains money (stack §16). */
  bill_code: string;

  order_type: OrderType;
  status: OrderStatus;

  items: IOrderItem[];

  // Totals snapshot — RULE-03 output, frozen at confirmation.
  subtotal_minor: number;
  discount_total_minor: number;
  taxable_base_minor: number;
  tax_total_minor: number;
  charge_total_minor: number;
  grand_total_minor: number;
  rounding_delta_minor: number;
  /** Refund amount already recorded against this order (returns + cancellations). */
  refunded_minor: number;

  rules_snapshot: IAppliedRule[];

  /** Currency snapshot — EC-17: existing orders keep the original currency. */
  currency: {
    code: string;
    exponent: number;
  };

  /** Set when the actor's discount authority was capped (RULE-04). */
  discount_bps: number | null;
  discount_limit_bps_at_confirm: number | null;

  customer_name?: string;
  customer_phone?: string;

  payment_status: "unpaid" | "partial" | "paid" | "refund_due";
  /** FR-048: a paid order cancelled or returned needs manual settlement. */
  refund_due: boolean;
  refund_settled_at?: Date;

  idempotency_key: string;

  /** NFR-PERF-1 attribution: the confirmation timestamp, in customer time. */
  confirmed_at?: Date;
  completed_at?: Date;
  cancelled_at?: Date;

  created_by: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;

  created_date?: Date;
  updated_date?: Date;
}

export type OrderDocument = mongoose.Document<unknown, object, IOrder> & IOrder;

const orderItemSchema = new Schema<IOrderItem>(
  {
    product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    unit_price_minor: moneyField(),
    quantity: {
      type: Number,
      required: true,
      // F-12: integer quantity ≥ 1. Decimal weight-based items are a deferred
      // `[A]` assumption, so the schema rejects them rather than silently
      // rounding a customer's order.
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 1,
        message: "Quantity must be an integer of at least 1",
      },
    },
    notes: { type: String, trim: true, maxlength: 500 },
    discount_minor: { ...optionalMoneyField(), default: 0 },
    discount_bps: { type: Number, default: null, min: 0, max: 10000 },
    is_taxable: { type: Boolean, default: true },
  },
  { _id: false }
);

const appliedRuleSchema = new Schema<IAppliedRule>(
  {
    rule_id: { type: Schema.Types.ObjectId, ref: "PricingRule", default: null },
    kind: { type: String, enum: ["discount", "tax", "charge"], required: true },
    name: { type: String, required: true, maxlength: 150 },
    value_type: { type: String, enum: ["percent", "fixed"], required: true },
    value_bps: { type: Number, default: null, min: 0, max: 10000 },
    value_minor: { type: Number, default: null },
    is_inclusive: { type: Boolean, default: false },
    is_taxable: { type: Boolean, default: false },
    amount_minor: { type: Number, required: true, min: 0 },
    rule_version: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

export const orderSchema = new Schema<OrderDocument>(
  {
    customer_id: customerField(),
    location_id: { type: Schema.Types.ObjectId, ref: "Location", required: true },

    order_number: { type: String, required: true, trim: true },
    bill_code: { type: String, required: true, trim: true },

    order_type: { type: String, required: true, enum: ORDER_TYPES },
    status: { type: String, required: true, enum: ORDER_STATUS, index: true },

    items: { type: [orderItemSchema], default: [] },

    subtotal_minor: { ...moneyField(), default: 0 },
    discount_total_minor: { ...optionalMoneyField(), default: 0 },
    taxable_base_minor: { ...optionalMoneyField(), default: 0 },
    tax_total_minor: { ...optionalMoneyField(), default: 0 },
    charge_total_minor: { ...optionalMoneyField(), default: 0 },
    grand_total_minor: { ...optionalMoneyField(), default: 0 },
    // May be negative; this is the rounding remainder, not an amount owed.
    rounding_delta_minor: { type: Number, default: 0 },
    refunded_minor: { ...optionalMoneyField(), default: 0 },

    rules_snapshot: { type: [appliedRuleSchema], default: [] },

    currency: {
      code: { type: String, required: true, uppercase: true, maxlength: 3 },
      exponent: { type: Number, required: true, min: 0, max: 4 },
    },

    discount_bps: { ...percentBpsField(), default: null },
    discount_limit_bps_at_confirm: { type: Number, default: null, min: 0, max: 10000 },

    customer_name: { type: String, trim: true, maxlength: 150 },
    customer_phone: { type: String, trim: true, maxlength: 32 },

    payment_status: {
      type: String,
      enum: ["unpaid", "partial", "paid", "refund_due"],
      default: "unpaid",
    },
    refund_due: { type: Boolean, default: false },
    refund_settled_at: { type: Date },

    idempotency_key: { type: String, required: true, trim: true, maxlength: 128 },

    confirmed_at: { type: Date },
    completed_at: { type: Date },
    cancelled_at: { type: Date },

    // created_by is required here, so it is declared explicitly rather than
    // taken from actorFields().
    created_by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    updated_by: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { ...timestampOptions, collection: "order" }
)

// stack §10 indexes, driven by the actual query patterns.
orderSchema.index({ customer_id: 1, location_id: 1, created_date: -1 });
orderSchema.index({ customer_id: 1, order_number: 1 }, { unique: true });
// F-23 / FR-069: the bill QR lookup hits this index and nothing else.
orderSchema.index({ customer_id: 1, bill_code: 1 }, { unique: true });
orderSchema.index({ customer_id: 1, status: 1, created_date: -1 });
// FR-035: makes order confirmation idempotent at the database level.
orderSchema.index({ customer_id: 1, idempotency_key: 1 }, { unique: true });
// F-18 analytics: period and location filters.
orderSchema.index({ customer_id: 1, created_date: -1, order_type: 1 });
orderSchema.index({ customer_id: 1, created_by: 1, created_date: -1 });
