/**
 * Location (F-06). Every order belongs to exactly one location (FR-017); a
 * single-outlet vendor gets one default location.
 *
 * Deactivating a location with open orders is blocked (F-06 errors) — that check
 * belongs in the service layer, not the schema.
 */

import mongoose, { Schema } from "mongoose";
import {
  actorFields,
  softDeleteFields,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export interface ILocation {
  customer_id: mongoose.Types.ObjectId;
  name: string;
  address?: string;
  phone?: string;
  is_active: boolean;
  is_default: boolean;
  is_deleted: boolean;
  deleted_at?: Date;
  deleted_by?: mongoose.Types.ObjectId;
  created_date?: Date;
  updated_date?: Date;
  created_by?: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;
}

export type LocationDocument = mongoose.Document<unknown, object, ILocation> & ILocation;

export const locationSchema = new Schema<LocationDocument>(
  {
    customer_id: customerField(),
    // Unique per customer, not platform-wide (stack §9 reference when scoped).
    name: { type: String, required: true, trim: true, maxlength: 150 },
    address: { type: String, trim: true, maxlength: 500 },
    phone: { type: String, trim: true, maxlength: 32 },
    is_active: { type: Boolean, default: true },
    is_default: { type: Boolean, default: false },
    ...softDeleteFields(),
    ...actorFields(),
  },
  { ...timestampOptions, collection: "location" }
);

locationSchema.index({ customer_id: 1, name: 1 }, { unique: true });
locationSchema.index({ customer_id: 1, is_active: 1 });
