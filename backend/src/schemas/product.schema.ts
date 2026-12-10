/**
 * product (SCHEMA.md §3.5). Unlimited count — AC-13 requires the 5,000th product
 * to save successfully, so no cap field exists here by design.
 *
 * Stock is ONE business-wide pool on the product. Per-location stock would need a
 * composite key on (product, location) and its own collection; OQ-07 is recorded
 * as unresolved, so the simple shape is what ships.
 *
 * Price edits apply to new orders only (FR-024): an order carries its own price
 * snapshot, so nothing here rewrites history.
 *
 * `image_url` points at S3/CDN. Images are never stored in MongoDB.
 */

import mongoose, { Schema, type Model } from "mongoose";
import {
  deletedField,
  moneyField,
  namedRefSchema,
  timestampOptions,
} from "./shared/fields.ts";

export interface IProduct {
  name: string;
  description?: string;
  image_url?: string;
  /** Optional, unique among non-deleted. Natural key for import upsert. */
  sku?: string;
  price_minor: number;
  /** `{ _id, name }` snapshots, kept in step on rename (§4). */
  categories: { _id: mongoose.Types.ObjectId; name: string }[];

  /** Staff-toggleable. False hides it from ordering without deactivating it. */
  is_available: boolean;
  is_taxable: boolean;

  /** F-15: tracking is optional per product. */
  track_inventory: boolean;
  stock: number;
  low_stock_threshold: number;

  is_deleted: boolean;
  created_date?: Date;
  updated_date?: Date;
}

export type ProductDocument = mongoose.Document<unknown, object, IProduct> & IProduct;

const productSchema = new Schema<ProductDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    image_url: { type: String, trim: true, maxlength: 2048 },
    sku: { type: String, trim: true, maxlength: 64 },

    price_minor: moneyField(),

    categories: { type: [namedRefSchema("Category")], default: [] },

    is_available: { type: Boolean, default: true },
    is_taxable: { type: Boolean, default: true },

    track_inventory: { type: Boolean, default: false },
    stock: {
      type: Number,
      default: 0,
      validate: {
        // Negative stock is decided by `business.negative_stock_policy` in the
        // service layer; the schema only refuses non-integers.
        validator: Number.isInteger,
        message: "Stock must be an integer",
      },
    },
    low_stock_threshold: { type: Number, default: 0, min: 0 },

    ...deletedField(),
  },
  { ...timestampOptions, collection: "product" }
);

// Both filters are needed: `sku` must be a string AND the row must be live, so a
// null sku on a deleted row never collides with another null sku.
productSchema.index(
  { sku: 1 },
  {
    unique: true,
    partialFilterExpression: { sku: { $type: "string" }, is_deleted: false },
  }
);
productSchema.index({ "categories._id": 1 });
productSchema.index({ name: 1 });

export const Product: Model<ProductDocument> =
  (mongoose.models.Product as Model<ProductDocument>) ??
  mongoose.model<ProductDocument>("Product", productSchema);

export default Product;
