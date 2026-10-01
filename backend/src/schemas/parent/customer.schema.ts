/**
 * Customer — one vendor business (F-01, F-03, F-06). Lives in the PARENT
 * database: it owns and scopes every client database, so it cannot live inside
 * one. `customer_code` doubles as the client database suffix
 * (`bizly_client_<customer_code>`).
 *
 * This is deliberately the MINIMAL record — identity, contact, locale, plan and
 * lifecycle only. Operational detail (tax registration, receipt templates, week
 * start, negative-stock policy, return window) is not business configuration
 * here; it belongs to the client database where it is actually used. Adding a
 * settings blob to this schema re-couples the two.
 *
 * Lifecycle (PRD §16): pending → active ⇄ suspended → pending_deletion → purged.
 *
 * `default_currency` and `currency_exponent` are snapshotted onto each order at
 * confirmation, so changing them here never rewrites historical orders (F-06,
 * RULE-06, EC-17). Multi-currency is Phase 2 (A-10), hence a single currency.
 *
 * FR-058 / FR-010: soft delete only. `is_deleted` flips false→true and
 * `purge_at` schedules the one hard delete the platform is ever allowed to do.
 * A normal `delete` request must never remove this row.
 */

import mongoose, { Schema, type Model } from "mongoose";
import {
  actorFields,
  softDeleteFields,
  timestampOptions,
} from "../shared/fields.ts";

/**
 * `customer_code` format: 8-20 chars, at least one lowercase, one uppercase,
 * one digit and one special.
 *
 * The character set is deliberately narrower than a typical strong-password
 * charset because `customer_code` is also the client database suffix
 * (`bizly_client_<customer_code>`). Two hard constraints apply:
 *
 *   - MongoDB rejects these in a database name: / \ . " $ * < > : | ? and NUL.
 *   - The pattern below rejects: # ^ ( ) - = +
 *
 * The generator in db/customer-code.ts draws from the intersection of the two,
 * never the wider charset, so it cannot mint a code this pattern refuses.
 */
export const CUSTOMER_CODE_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&_])[A-Za-z\d@$!%*?&_]{8,20}$/;

export const CUSTOMER_STATUS = [
  "pending",
  "active",
  "suspended",
  "pending_deletion",
  "purged",
] as const;

export type CustomerStatus = (typeof CUSTOMER_STATUS)[number];

export interface ICustomer {
  /**
   * Stable public handle, unique platform-wide. Also the client database
   * suffix, so it must survive a rename of `business_name` — that is the whole
   * point of separating the two.
   */
  customer_code: string;

  business_name: string;
  legal_name?: string;
  /** Public logo for the tenant's storefront and app chrome. */
  logo_url?: string;
  status: CustomerStatus;
  /** Optional for now: billing is recorded manually, so a customer can
   *  exist before a plan is assigned. Required once subscription enforcement lands. */
  plan_id: mongoose.Types.ObjectId | null;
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

  /** FR-058: soft delete. See `softDeleteFields` in shared/fields.ts. */
  is_deleted: boolean;
  deleted_at?: Date;
  deleted_by?: mongoose.Types.ObjectId;
  /** FR-008: purge runs at deleted_at + 30 days. */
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
    // Sparse + unique: seeded/test rows may not have one, and a plain unique
    // index would collide on every one of them. NOT lowercased - the pattern
    // requires at least one uppercase character.
    customer_code: {
      type: String,
      required: true,
      unique: true,
      sparse: true,
      trim: true,
      minlength: 8,
      maxlength: 20,
      match: CUSTOMER_CODE_PATTERN,
    },
    business_name: { type: String, required: true, trim: true, maxlength: 200 },
    legal_name: { type: String, trim: true, maxlength: 200 },
    // Absolute http(s) URL only. `data:` and `javascript:` are refused because
    // this value reaches an <img src>, and those are the two schemes that turn
    // a logo field into a script-execution or data-exfiltration vector. No
    // protocol-relative "//host/x" either — it inherits the page's scheme, which
    // silently means https on prod and http in dev.
    // ponytail: a string, not an upload. Serving tenant files needs object
    // storage, signed URLs and size/type validation — swap in an asset ref when
    // logo upload actually ships. maxlength is the 2048 browsers accept anyway.
    logo_url: {
      type: String,
      trim: true,
      maxlength: 2048,
      match: /^https?:\/\/[^\s]+$/i,
    },
    status: {
      type: String,
      required: true,
      enum: CUSTOMER_STATUS,
      default: "pending",
      index: true,
    },
    // Nullable on purpose: RULE-13 records payment manually, so a vendor can be
    // onboarded before a plan is chosen. Tighten to required:true when billing
    // becomes enforced.
    plan_id: { type: Schema.Types.ObjectId, ref: "Plan", default: null, index: true },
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

    ...softDeleteFields(),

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
// Nearly every query is "live customers", so lead with is_deleted.
customerSchema.index({ is_deleted: 1, customer_code: 1 });

export const Customer: Model<CustomerDocument> =
  (mongoose.models.Customer as Model<CustomerDocument>) ??
  mongoose.model<CustomerDocument>("Customer", customerSchema);

export default Customer;