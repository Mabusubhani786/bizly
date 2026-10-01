/**
 * Category (F-08). Unlimited count, no plan cap (BR-003).
 *
 * `parent_id` is an `[A]` assumption (OQ-06) and defaults to null for a flat
 * catalog. Soft-deleted products stay visible in historical orders (EC-05), so
 * a category is never hard-deleted (FR-058).
 */

import mongoose, { Schema } from "mongoose";
import {
  actorFields,
  softDeleteFields,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export interface ICategory {
  customer_id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  display_order: number;
  parent_id?: mongoose.Types.ObjectId | null;
  is_active: boolean;
  is_deleted: boolean;
  deleted_at?: Date;
  deleted_by?: mongoose.Types.ObjectId;
  created_date?: Date;
  updated_date?: Date;
  created_by?: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;
}

export type CategoryDocument = mongoose.Document<unknown, object, ICategory> & ICategory;

export const categorySchema = new Schema<CategoryDocument>(
  {
    customer_id: customerField(),
    // AC-12: unique name per customer.
    name: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 500 },
    display_order: { type: Number, default: 0, min: 0 },
    parent_id: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    is_active: { type: Boolean, default: true },
    ...softDeleteFields(),
    ...actorFields(),
  },
  { ...timestampOptions, collection: "category" }
);

// Per-customer unique, but only among live rows so a soft-deleted name is reusable.
categorySchema.index(
  { customer_id: 1, name: 1 },
  { unique: true, partialFilterExpression: { is_deleted: false } }
);
categorySchema.index({ customer_id: 1, display_order: 1 });
