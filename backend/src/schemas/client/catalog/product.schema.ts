/**
 * Product (F-09). Unlimited count — AC-13 requires the 5,000th product to save
 * successfully, so no cap field exists here by design.
 *
 * Stock lives on the product as a single customer-wide pool, not per location.
 * That is the `[A]` assumption recorded in the implementation plan: OQ-07 is
 * unresolved, and per-location stock would need a composite unique index on
 * (product, location) plus a separate collection.
 *
 * Price edits apply to new orders only (FR-024): orders carry their own price
 * snapshot, so nothing here rewrites history.
 *
 * `image_url` points at S3/CDN (stack §21); images are never stored in MongoDB.
 */

import mongoose, { Schema } from "mongoose";
import {
  actorFields,
  moneyField,
  softDeleteFields,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export interface IProduct {
  customer_id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  /** N—M with Category (PRD §16 relationships). */
  category_ids: mongoose.Types.ObjectId[];
  price: number;
  sku?: string;
  barcode?: string;
  image_url?: string;

  is_available: boolean;
  is_active: boolean;

  /** F-15: tracking is optional per product (EC-16). */
  track_inventory: boolean;
  stock: number;
  low_stock_threshold: number;

  /** F-09: tax applicability; resolved against pricing rules at order time. */
  is_taxable: boolean;

  is_deleted: boolean;
  deleted_at?: Date;
  deleted_by?: mongoose.Types.ObjectId;
  created_date?: Date;
  updated_date?: Date;
  created_by?: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;
}

export type ProductDocument = mongoose.Document<unknown, object, IProduct> & IProduct;

export const productSchema = new Schema<ProductDocument>(
  {
    customer_id: customerField(),
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    category_ids: {
      type: [{ type: Schema.Types.ObjectId, ref: "Category" }],
      default: [],
    },
    price: moneyField(),
    // F-09 / F-22: SKU is the natural key for import upsert, unique per customer.
    sku: { type: String, trim: true, maxlength: 64 },
    barcode: { type: String, trim: true, maxlength: 64 },
    image_url: { type: String, trim: true, maxlength: 500 },

    is_available: { type: Boolean, default: true },
    is_active: { type: Boolean, default: true },

    track_inventory: { type: Boolean, default: false },
    stock: {
      type: Number,
      default: 0,
      validate: {
        // Negative stock is blocked in the service layer using the customer's
        // negative_stock_policy; the schema only forbids non-integers.
        validator: Number.isInteger,
        message: "Stock must be an integer",
      },
    },
    low_stock_threshold: { type: Number, default: 0, min: 0 },

    is_taxable: { type: Boolean, default: true },

    ...softDeleteFields(),
    ...actorFields(),
  },
  { ...timestampOptions, collection: "product" }
);

// AC-13 (no cap) and stack §10 hot-path indexes.
productSchema.index({ customer_id: 1, is_active: 1 });
productSchema.index(
  { customer_id: 1, sku: 1 },
  { unique: true, partialFilterExpression: { sku: { $type: "string" } } }
);
productSchema.index(
  { customer_id: 1, barcode: 1 },
  { sparse: true }
);
productSchema.index({ customer_id: 1, category_ids: 1 });
// F-22 import resolves category references by name within the customer.
productSchema.index({ customer_id: 1, name: 1 });
