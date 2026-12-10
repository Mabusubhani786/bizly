/**
 * order (SCHEMA.md §3.8) — the one rich document, and the most
 * performance-sensitive thing in the system.
 *
 * Everything needed to reproduce a bill is embedded: `items[]`, the applied
 * `rules[]` snapshot, `currency_*`, `totals{}`, plus `payments[]`,
 * `cancellation{}` and `returns[]`. That is what makes RULE-06 and EC-07 true —
 * editing a tax rule or a product price later cannot change a confirmed order,
 * because the order never re-reads either.
 *
 * Payments, cancellation and returns used to be three separate collections. They
 * are folded in because each is always read with its order and never without it
 * (SCHEMA.md §2), and because embedding lets the "returned ≤ purchased" check be
 * one guarded atomic update rather than a read-then-write race (AC-26).
 *
 * Money is integer minor units and rates are basis points, everywhere (§1.6).
 *
 * This schema stores orders; it does not COMPUTE them. Confirm, cancel and
 * return live in `src/helper/order-engine.ts` — counter `$inc`, guarded stock
 * decrement and the RULE-03 arithmetic, all inside one `withTransaction` that
 * writes the snapshots below. Nothing here derives a total on its own, and only
 * the engine may assign `order_number`, `bill_code`, `totals` or `confirmed_at`.
 */

import mongoose, { Schema, type Model } from "mongoose";
import {
  ORDER_TYPES,
  RULE_KINDS,
  VALUE_TYPES,
  type OrderType,
} from "./pricing-rule.schema.ts";
import {
  embeddedRef,
  moneyField,
  namedRef,
  optionalMoneyField,
  timestampOptions,
} from "./shared/fields.ts";

export const ORDER_STATUS = [
  "draft",
  "confirmed",
  "completed",
  "cancelled",
  "partially_returned",
  "fully_returned",
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const PAYMENT_STATUS = ["unpaid", "partial", "paid"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];

/** §9.1: the service rejects more than either. A bound, not a hope. */
export const MAX_PAYMENTS_PER_ORDER = 20;
export const MAX_RETURNS_PER_ORDER = 20;

export interface IOrderItem {
  /** Set explicitly so a return can address a specific line. */
  _id: mongoose.Types.ObjectId;
  product_id: mongoose.Types.ObjectId;
  /** Snapshot. A later rename must not rewrite a bill. */
  name: string;
  qty: number;
  unit_price_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  /**
   * How much of this line has been returned. Incremented with a positional
   * `$inc` guarded on `returned_qty < qty`, so over-returns are impossible
   * (AC-26) without a read-then-write race.
   */
  returned_qty: number;
}

export interface IAppliedRule {
  rule_id: mongoose.Types.ObjectId | null;
  kind: (typeof RULE_KINDS)[number];
  name: string;
  value_type: (typeof VALUE_TYPES)[number];
  value: number;
  is_inclusive: boolean;
  amount_minor: number;
  /** The rule's version at application time, for audit. */
  rule_version: number;
}

export interface IPaymentEntry {
  /** Vendor-configured offline label. Recorded, never processed (BR-012). */
  method: string;
  amount_minor: number;
  /** Cash overpayment handed back. Stored, not recalculated. */
  change_minor: number;
  reference?: string;
  is_pay_later: boolean;
  by: { _id: mongoose.Types.ObjectId; name: string };
  at: Date;
}

export interface ICancellation {
  reason_code: string;
  reason_note?: string;
  by: { _id: mongoose.Types.ObjectId; name: string };
  at: Date;
  refund_due_minor: number;
  refund_settled_at?: Date;
}

export interface IReturnEntry {
  _id: mongoose.Types.ObjectId;
  at: Date;
  by: { _id: mongoose.Types.ObjectId; name: string };
  reason_note?: string;
  items: {
    /** Points at `items[]._id`, not at the product — a line is what is returned. */
    item_id: mongoose.Types.ObjectId;
    name: string;
    qty: number;
    restock: boolean;
    refund_minor: number;
  }[];
  refund_minor: number;
  refund_settled_at?: Date;
}

export interface IOrder {
  /** Null while `draft`. Unique once set. */
  order_number?: string;
  /** Encoded in the bill QR. Null while `draft`. Never contains money (§1). */
  bill_code?: string;
  order_type: OrderType;
  status: OrderStatus;
  payment_status: PaymentStatus;

  location: { _id: mongoose.Types.ObjectId; name: string };
  created_by: { _id: mongoose.Types.ObjectId; name: string };
  menu?: { _id: mongoose.Types.ObjectId; name: string } | null;

  table_ref?: string;
  note?: string;
  customer_name?: string;
  customer_phone?: string;

  /** Currency snapshot (EC-17): changing business currency never rewrites orders. */
  currency_code: string;
  currency_exponent: number;

  items: IOrderItem[];
  rules: IAppliedRule[];
  /** Set when the actor's authority was capped (RULE-04). */
  discount?: {
    type: "percent" | "fixed";
    value: number;
    rule_id: mongoose.Types.ObjectId | null;
    limit_bps: number | null;
  } | null;
  /** RULE-03 output, frozen at confirmation. */
  totals: {
    subtotal_minor: number;
    discount_minor: number;
    taxable_base_minor: number;
    tax_minor: number;
    charge_minor: number;
    rounding_minor: number;
    grand_minor: number;
  };

  payments: IPaymentEntry[];
  cancellation: ICancellation | null;
  returns: IReturnEntry[];
  /** True while any refund is unsettled. Drives the filter and the reminder. */
  refund_pending: boolean;

  idempotency_key?: string;

  confirmed_at?: Date;
  completed_at?: Date;
  created_date?: Date;
  updated_date?: Date;
}

export type OrderDocument = mongoose.Document<unknown, object, IOrder> & IOrder;

const orderItemSchema = new Schema<IOrderItem>(
  {
    // Auto-generated so a return can address the exact line it reverses. The
    // order's own `_id` is not enough: one product can appear on several lines.
    _id: { type: Schema.Types.ObjectId, auto: true },
    product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    qty: {
      type: Number,
      required: true,
      validate: {
        validator: (v: number) => Number.isInteger(v) && v >= 1,
        message: "Order item qty must be a whole number of at least 1",
      },
    },
    unit_price_minor: moneyField(),
    discount_minor: { ...optionalMoneyField(), default: 0 },
    tax_minor: { ...optionalMoneyField(), default: 0 },
    total_minor: { ...optionalMoneyField(), default: 0 },
    returned_qty: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const appliedRuleSchema = new Schema<IAppliedRule>(
  {
    rule_id: { type: Schema.Types.ObjectId, ref: "PricingRule", default: null },
    kind: { type: String, required: true, enum: RULE_KINDS },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    value_type: { type: String, required: true, enum: VALUE_TYPES },
    value: { type: Number, required: true },
    is_inclusive: { type: Boolean, default: false },
    amount_minor: { type: Number, required: true },
    rule_version: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const paymentEntrySchema = new Schema<IPaymentEntry>(
  {
    method: { type: String, required: true, trim: true, maxlength: 100 },
    amount_minor: moneyField(),
    change_minor: { type: Number, default: 0, min: 0 },
    reference: { type: String, trim: true, maxlength: 200 },
    is_pay_later: { type: Boolean, default: false },
    by: { type: namedRef("User"), required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const returnEntrySchema = new Schema<IReturnEntry>(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    at: { type: Date, required: true },
    by: { type: namedRef("User"), required: true },
    reason_note: { type: String, trim: true, maxlength: 500 },
    items: {
      type: [
        new Schema(
          {
            /** `items[]._id` of the order, not the product. */
            item_id: { type: Schema.Types.ObjectId, required: true },
            name: { type: String, required: true, trim: true, maxlength: 200 },
            qty: {
              type: Number,
              required: true,
              validate: {
                validator: (v: number) => Number.isInteger(v) && v >= 1,
                message: "Return qty must be a whole number of at least 1",
              },
            },
            restock: { type: Boolean, default: true },
            refund_minor: moneyField(),
          },
          { _id: false }
        ),
      ],
      default: [],
    },
    refund_minor: moneyField(),
    refund_settled_at: { type: Date },
  },
  { _id: false }
);

export const orderSchema = new Schema<OrderDocument>(
  {
    // All three are partial-unique on "is a string": a draft has none of them,
    // and a plain unique index would collide on the first two drafts.
    order_number: { type: String, trim: true },
    bill_code: { type: String, trim: true },
    idempotency_key: { type: String, trim: true, maxlength: 128 },

    order_type: { type: String, required: true, enum: ORDER_TYPES },
    status: { type: String, required: true, enum: ORDER_STATUS, default: "draft" },
    payment_status: {
      type: String,
      required: true,
      enum: PAYMENT_STATUS,
      default: "unpaid",
    },

    // `location` points at business.locations[], an embedded subdocument of the one
    // business document — so NO ref. See `embeddedRef` in shared/fields.ts; a
    // `ref: "Business"` would resolve every order to the same singleton.
    location: { type: embeddedRef(), required: true },
    created_by: { type: namedRef("User"), required: true },
    menu: { type: namedRef("Menu"), default: null },

    table_ref: { type: String, trim: true, maxlength: 32 },
    note: { type: String, trim: true, maxlength: 500 },
    customer_name: { type: String, trim: true, maxlength: 150 },
    customer_phone: { type: String, trim: true, maxlength: 32 },

    currency_code: { type: String, required: true, uppercase: true, maxlength: 3 },
    currency_exponent: { type: Number, required: true, min: 0, max: 4 },

    items: { type: [orderItemSchema], default: [] },
    rules: { type: [appliedRuleSchema], default: [] },

    discount: {
      type: new Schema(
        {
          type: { type: String, required: true, enum: VALUE_TYPES },
          value: { type: Number, required: true },
          rule_id: { type: Schema.Types.ObjectId, ref: "PricingRule", default: null },
          /** The actor's cap at confirmation, kept for audit (RULE-04). */
          limit_bps: { type: Number, default: null, min: 0, max: 10000 },
        },
        { _id: false }
      ),
      default: null,
    },

    totals: {
      type: new Schema(
        {
          subtotal_minor: { ...optionalMoneyField(), default: 0 },
          discount_minor: { ...optionalMoneyField(), default: 0 },
          taxable_base_minor: { ...optionalMoneyField(), default: 0 },
          tax_minor: { ...optionalMoneyField(), default: 0 },
          charge_minor: { ...optionalMoneyField(), default: 0 },
          // May be negative: this is the rounding remainder, not an amount owed.
          rounding_minor: { type: Number, default: 0 },
          grand_minor: { ...optionalMoneyField(), default: 0 },
        },
        { _id: false }
      ),
      default: () => ({}),
    },

    payments: { type: [paymentEntrySchema], default: [] },
    cancellation: {
      type: new Schema(
        {
          reason_code: { type: String, required: true, trim: true, maxlength: 100 },
          reason_note: { type: String, trim: true, maxlength: 500 },
          by: { type: namedRef("User"), required: true },
          at: { type: Date, required: true },
          refund_due_minor: { ...optionalMoneyField(), default: 0 },
          refund_settled_at: { type: Date },
        },
        { _id: false }
      ),
      default: null,
    },
    returns: { type: [returnEntrySchema], default: [] },
    refund_pending: { type: Boolean, default: false },

    confirmed_at: { type: Date },
    completed_at: { type: Date },
  },
  { ...timestampOptions, collection: "order" }
);

/**
 * A draft has none of `order_number` / `bill_code` / `idempotency_key`, so a
 * plain unique index would collide on the very first two drafts. Each is partial
 * on "this field is a string", which is what makes the constraint mean "unique
 * once set" instead of "unique always".
 */
const partialUnique = (field: string) => ({
  unique: true,
  partialFilterExpression: { [field]: { $type: "string" } },
});

orderSchema.index({ order_number: 1 }, partialUnique("order_number"));
orderSchema.index({ bill_code: 1 }, partialUnique("bill_code"));
// FR-035: makes order confirmation idempotent at the database level.
orderSchema.index({ idempotency_key: 1 }, partialUnique("idempotency_key"));

// The actual query patterns, not guesses.
orderSchema.index({ status: 1, confirmed_at: -1 });
orderSchema.index({ "location._id": 1, confirmed_at: -1 });
// Serves held drafts too, which is why it is created_date and not confirmed_at.
orderSchema.index({ "created_by._id": 1, created_date: -1 });
// RULE-07: returns reduce revenue in the period the return happens.
orderSchema.index({ "returns.at": -1 });
orderSchema.index(
  { refund_pending: 1 },
  { partialFilterExpression: { refund_pending: true } }
);

export const Order: Model<OrderDocument> =
  (mongoose.models.Order as Model<OrderDocument>) ??
  mongoose.model<OrderDocument>("Order", orderSchema);

export default Order;
