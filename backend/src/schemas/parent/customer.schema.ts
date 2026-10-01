/**
 * Customer — one vendor business (F-01, F-03, F-06). Platform-owned metadata
 * that scopes every other collection.
 *
 * Lifecycle (PRD §16): Pending → Active ⇄ Suspended → Pending Deletion → Purged.
 *
 * `default_currency` and `currency_exponent` are snapshotted onto each order at
 * confirmation, so changing them here never rewrites historical orders (F-06,
 * RULE-06, EC-17). Multi-currency is Phase 2 (A-10), hence a single currency.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { actorFields, timestampOptions } from "../shared/fields.ts";

export const CUSTOMER_STATUS = [
  "pending",
  "active",
  "suspended",
  "pending_deletion",
  "purged",
] as const;

export type CustomerStatus = (typeof CUSTOMER_STATUS)[number];

export interface ICustomer {
  business_name: string;
  legal_name?: string;
  status: CustomerStatus;
  plan_id: mongoose.Types.ObjectId;
  plan_expires_at?: Date;
  /** FR-060: expired plan moves the customer to read-only after a grace period. */
  is_read_only: boolean;

  owner_name: string;
  owner_email: string;
  owner_phone?: string;

  country: string;
  timezone: string;
  /** ISO 4217 (stack §14). */
  default_currency: string;
  /** ISO 4217 minor-unit exponent: 2 for INR/USD, 0 for JPY, 3 for KWD. */
  currency_exponent: number;

  tax_registration_number?: string;
  receipt_header?: string;
  receipt_footer?: string;
  week_starts_on: 0 | 1;
  /** "block" (default) or "allow" — decides whether stock may go negative. */
  negative_stock_policy: "block" | "allow";
  /** A-06: default 7-day return window. */
  return_window_days: number;

  /** FR-008: set on soft delete, purge runs at deleted_at + 30 days. */
  deleted_at?: Date;
  purge_at?: Date;
  delete_reason?: string;
  suspended_reason?: string;
  restored_at?: Date;

  created_date?: Date;
  updated_date?: Date;
  created_by?: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;
}

export type CustomerDocument = mongoose.Document<unknown, object, ICustomer> & ICustomer;

const customerSchema = new Schema<CustomerDocument>(
  {
    business_name: { type: String, required: true, trim: true, maxlength: 200 },
    legal_name: { type: String, trim: true, maxlength: 200 },
    status: {
      type: String,
      required: true,
      enum: CUSTOMER_STATUS,
      default: "pending",
      index: true,
    },
    plan_id: { type: Schema.Types.ObjectId, ref: "Plan", required: true, index: true },
    plan_expires_at: { type: Date },
    is_read_only: { type: Boolean, default: false },

    owner_name: { type: String, required: true, trim: true, maxlength: 200 },
    // FR-003: owner email is unique across the whole platform, not per customer.
    owner_email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 320,
    },
    owner_phone: { type: String, trim: true, maxlength: 32 },

    country: { type: String, required: true, trim: true, uppercase: true, maxlength: 2 },
    timezone: { type: String, required: true, trim: true, maxlength: 64 },
    default_currency: { type: String, required: true, trim: true, uppercase: true, maxlength: 3 },
    currency_exponent: {
      type: Number,
      required: true,
      default: 2,
      min: 0,
      max: 4,
      validate: {
        validator: Number.isInteger,
        message: "Currency exponent must be an integer",
      },
    },

    tax_registration_number: { type: String, trim: true, maxlength: 64 },
    receipt_header: { type: String, trim: true, maxlength: 500 },
    receipt_footer: { type: String, trim: true, maxlength: 500 },
    week_starts_on: { type: Number, enum: [0, 1], default: 1 },
    negative_stock_policy: { type: String, enum: ["block", "allow"], default: "block" },
    return_window_days: { type: Number, min: 0, max: 365, default: 7 },

    deleted_at: { type: Date },
    purge_at: { type: Date, index: true },
    delete_reason: { type: String, trim: true, maxlength: 500 },
    suspended_reason: { type: String, trim: true, maxlength: 500 },
    restored_at: { type: Date },

    ...actorFields(),
  },
  { ...timestampOptions, collection: "customer" }
);

// FR-008: the daily purge job scans for elapsed retention.
customerSchema.index({ status: 1, purge_at: 1 });
customerSchema.index({ plan_expires_at: 1 });

export const Customer: Model<CustomerDocument> =
  (mongoose.models.Customer as Model<CustomerDocument>) ??
  mongoose.model<CustomerDocument>("Customer", customerSchema);

export default Customer;