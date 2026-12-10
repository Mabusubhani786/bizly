/**
 * business — the single settings document (SCHEMA.md §3.1).
 *
 * `_id` is the fixed string `"business"`, not an ObjectId (§1.9). The bootstrap
 * command creates it, the Owner edits it, and it is never deleted. Everything
 * else in the system is either a child of this document (`locations[]`,
 * `payment_methods[]`) or an independent collection.
 *
 * Operational configuration lives HERE and not in a separate settings blob,
 * because single-business means there is exactly one of it — a separate
 * collection would be a one-row table plus a lookup on every read.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { timestampOptions } from "./shared/fields.ts";

/** The one and only `_id`. Never random. */
export const BUSINESS_ID = "business";

/** §3.1: at most 100 locations, and the code is what order numbers are built from. */
export const MAX_LOCATIONS = 100;

export interface IBusinessLocation {
  _id: mongoose.Types.ObjectId;
  /** e.g. `LOC01`. Feeds the order number and the bill code. */
  code: string;
  name: string;
  address?: string;
  phone?: string;
  is_default: boolean;
  is_active: boolean;
  is_deleted: boolean;
}

export interface IBusiness {
  name: string;
  logo_url?: string;
  /** Receipt header data. */
  address?: string;
  phone?: string;
  email?: string;

  country: string;
  /** IANA name. Every period boundary (analytics, day rollover) uses it. */
  timezone: string;
  currency_code: string;
  /** Minor-unit digits: 2 for INR/USD, 0 for JPY, 3 for KWD. */
  currency_exponent: number;

  tax_registration_number?: string;
  receipt_header?: string;
  receipt_footer?: string;

  /** 0 = Sunday, 1 = Monday. Default Monday. */
  week_starts_on: number;
  /** `block` refuses a sale that would go negative; `allow` permits it. */
  negative_stock_policy: "block" | "allow";
  /** Days after purchase a return is still accepted. */
  return_window_days: number;

  /** Gates ordering until the setup wizard finishes. */
  setup_completed: boolean;

  /** Labels only — payments are recorded, never processed (BR-012). */
  payment_methods: { label: string; is_active: boolean }[];
  locations: IBusinessLocation[];

  /** §1.9: the fixed string key, not an ObjectId. */
  _id: string;
  created_date?: Date;
  updated_date?: Date;
}

export type BusinessDocument = mongoose.Document<unknown, object, IBusiness> & IBusiness;

const locationSchema = new Schema<IBusinessLocation>(
  {
    _id: { type: Schema.Types.ObjectId, auto: true },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 16 },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    address: { type: String, trim: true, maxlength: 500 },
    phone: { type: String, trim: true, maxlength: 32 },
    is_default: { type: Boolean, default: false },
    is_active: { type: Boolean, default: true },
    is_deleted: { type: Boolean, default: false },
  },
  { _id: false }
);

const businessSchema = new Schema<BusinessDocument>(
  {
    // §1.9: a fixed String _id, not an ObjectId and not random. Declared as an
    // explicit path because the schema option below is `_id: false` — without
    // this line mongoose has no _id path at all and findById("business") can
    // never match.
    _id: { type: String, default: BUSINESS_ID, immutable: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    // Absolute http(s) only. This value reaches an <img src>, and `data:` /
    // `javascript:` are the two schemes that turn a logo field into a
    // script-execution or exfiltration vector. No protocol-relative "//host/x"
    // either — it silently means https on prod and http in dev.
    // ponytail: a URL string, not an upload. Serving files needs object storage,
    // signed URLs and size/type validation — swap in an asset ref when uploads
    // actually ship. 2048 is the length browsers accept anyway.
    logo_url: {
      type: String,
      trim: true,
      maxlength: 2048,
      match: /^https?:\/\/[^\s]+$/i,
    },
    address: { type: String, trim: true, maxlength: 500 },
    phone: { type: String, trim: true, maxlength: 32 },
    email: { type: String, trim: true, lowercase: true, maxlength: 320 },

    country: { type: String, required: true, trim: true, uppercase: true, maxlength: 2 },
    timezone: { type: String, required: true, trim: true, maxlength: 64 },
    currency_code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 3,
    },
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

    week_starts_on: {
      type: Number,
      default: 1,
      enum: [0, 1],
      validate: { validator: Number.isInteger, message: "week_starts_on must be 0 or 1" },
    },
    negative_stock_policy: {
      type: String,
      enum: ["block", "allow"],
      default: "block",
    },
    return_window_days: {
      type: Number,
      default: 7,
      min: 0,
      validate: { validator: Number.isInteger, message: "return_window_days must be a whole number" },
    },

    setup_completed: { type: Boolean, default: false },

    payment_methods: {
      type: [
        new Schema({ label: { type: String, required: true, trim: true, maxlength: 100 }, is_active: { type: Boolean, default: true } }, { _id: false }),
      ],
      default: () => [{ label: "Cash", is_active: true }],
    },
    locations: {
      type: [locationSchema],
      default: [],
      // The 100-location cap is a product decision (SCHEMA §9.2), not an
      // arbitrary number, so it belongs at the trust boundary rather than only
      // in a controller that a different caller could skip.
      validate: {
        validator: (locations: IBusinessLocation[]) => locations.length <= MAX_LOCATIONS,
        message: `A business may have at most ${MAX_LOCATIONS} locations`,
      },
    },
  },
  { ...timestampOptions, collection: "business", _id: false }
);

export const Business: Model<BusinessDocument> =
  (mongoose.models.Business as Model<BusinessDocument>) ??
  mongoose.model<BusinessDocument>("Business", businessSchema);

export default Business;
