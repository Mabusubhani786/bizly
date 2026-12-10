/**
 * category (SCHEMA.md §3.4). Unlimited count, no plan cap.
 *
 * Never hard-deleted, so a soft-deleted product's category reference cannot
 * dangle and historical orders keep resolving.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { deletedField, timestampOptions } from "./shared/fields.ts";

export interface ICategory {
  name: string;
  description?: string;
  display_order: number;
  is_active: boolean;
  is_deleted: boolean;
  created_date?: Date;
  updated_date?: Date;
}

export type CategoryDocument = mongoose.Document<unknown, object, ICategory> & ICategory;

const categorySchema = new Schema<CategoryDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500 },
    display_order: { type: Number, default: 0, min: 0 },
    is_active: { type: Boolean, default: true },
    ...deletedField(),
  },
  { ...timestampOptions, collection: "category" }
);

// A soft-deleted name is reusable, and a restore can detect a collision (EC-31).
categorySchema.index(
  { name: 1 },
  { unique: true, partialFilterExpression: { is_deleted: false } }
);
categorySchema.index({ display_order: 1 });

export const Category: Model<CategoryDocument> =
  (mongoose.models.Category as Model<CategoryDocument>) ??
  mongoose.model<CategoryDocument>("Category", categorySchema);

export default Category;
