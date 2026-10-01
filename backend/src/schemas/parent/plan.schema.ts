/**
 * Subscription plan (F-02). Platform-owned, never customer-owned.
 *
 * The catalog is deliberately unlimited on every plan (BR-003), so `limits`
 * covers only staff count and locations. A zero or absent limit means
 * "unlimited".
 */

import mongoose, { Schema, type Model } from "mongoose";
import { actorFields, moneyField, timestampOptions } from "../shared/fields.ts";

export interface IPlan {
  name: string;
  description?: string;
  price: number;
  billing_period: "monthly" | "quarterly" | "yearly" | "custom";
  limits: {
    max_staff: number;
    max_locations: number;
  };
  is_active: boolean;
  retired_at?: Date;
  created_date?: Date;
  updated_date?: Date;
  created_by?: string;
  updated_by?: string;
}

export type PlanDocument = mongoose.Document<unknown, object, IPlan> & IPlan;

export const planSchema = new Schema<PlanDocument>(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 100,
    },
    description: { type: String, trim: true, maxlength: 500 },
    // Informational only — subscription payment is recorded manually by Super
    // Admin and never charged online (RULE-13).
    price: { ...moneyField(), required: true },
    billing_period: {
      type: String,
      required: true,
      enum: ["monthly", "quarterly", "yearly", "custom"],
      default: "monthly",
    },
    limits: {
      max_staff: { type: Number, min: 0, default: 0 },
      max_locations: { type: Number, min: 0, default: 0 },
    },
    is_active: { type: Boolean, default: true, index: true },
    retired_at: { type: Date },
    ...actorFields(),
  },
  { ...timestampOptions, collection: "plan" }
);

planSchema.index({ is_active: 1 });

export const Plan: Model<PlanDocument> =
  (mongoose.models.Plan as Model<PlanDocument>) ??
  mongoose.model<PlanDocument>("Plan", planSchema);

export default Plan;
