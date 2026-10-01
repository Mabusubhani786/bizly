/**
 * Discount, tax and charge rules (F-11), one collection with a `kind`
 * discriminator rather than three near-identical collections.
 *
 * F-11 requires all three to support: percent or fixed value, activation,
 * applicability by order type, a taxable flag and versioning. Three collections
 * would mean three copies of the same shape and three import paths (F-22 imports
 * none of these, but the API surface would triple).
 *
 * Percentages are basis points (`1000` = 10%); fixed amounts are integer minor
 * units. Never floats (stack §14).
 *
 * `version` increments on edit. F-11 and RULE-06 require that configuration
 * changes never rewrite a confirmed order — the order carries its own
 * snapshot, so `version` exists for audit, not for recomputation.
 */

import mongoose, { Schema } from "mongoose";
import {
  actorFields,
  moneyField,
  softDeleteFields,
  customerField,
  timestampOptions,
} from "../../shared/fields.ts";

export const RULE_KINDS = ["discount", "tax", "charge"] as const;
export const ORDER_TYPES = ["dine_in", "take_away"] as const;

export type RuleKind = (typeof RULE_KINDS)[number];
export type OrderType = (typeof ORDER_TYPES)[number];

export interface IPricingRule {
  customer_id: mongoose.Types.ObjectId;
  kind: RuleKind;
  name: string;
  description?: string;

  /** "percent" reads `value_bps`; "fixed" reads `value_minor`. */
  value_type: "percent" | "fixed";
  value_bps: number | null;
  value_minor: number | null;

  /** F-11: a discount may target the whole order or individual items. */
  scope: "order" | "item";

  /** Tax only: applies to everything, or to specific categories/products. */
  applies_to: "all" | "categories" | "products";
  category_ids: mongoose.Types.ObjectId[];
  product_ids: mongoose.Types.ObjectId[];

  /** Tax only (F-11): an inclusive tax is extracted from the price, not added. */
  is_inclusive: boolean;

  /** Charge only (F-11 / AC-15): which order types it applies to. */
  order_types: OrderType[];
  /** Charge only: whether this charge joins the taxable base. */
  is_taxable: boolean;

  is_active: boolean;
  is_auto_apply: boolean;
  version: number;

  is_deleted: boolean;
  deleted_at?: Date;
  deleted_by?: mongoose.Types.ObjectId;
  created_date?: Date;
  updated_date?: Date;
  created_by?: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;
}

export type PricingRuleDocument = mongoose.Document<unknown, object, IPricingRule> & IPricingRule;

export const pricingRuleSchema = new Schema<PricingRuleDocument>(
  {
    customer_id: customerField(),
    kind: { type: String, required: true, enum: RULE_KINDS, index: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },

    description: { type: String, trim: true, maxlength: 500 },

    value_type: { type: String, required: true, enum: ["percent", "fixed"] },
    // Exactly one of these is set, matching value_type. Checked in the service
    // layer so both branches report one clear error.
    value_bps: { type: Number, default: null, min: 0, max: 10000 },
    value_minor: { ...moneyField(), default: null },

    scope: { type: String, enum: ["order", "item"], default: "order" },

    applies_to: {
      type: String,
      enum: ["all", "categories", "products"],
      default: "all",
    },
    category_ids: { type: [{ type: Schema.Types.ObjectId, ref: "Category" }], default: [] },
    product_ids: { type: [{ type: Schema.Types.ObjectId, ref: "Product" }], default: [] },

    is_inclusive: { type: Boolean, default: false },
    order_types: {
      type: [String],
      enum: ORDER_TYPES,
      default: [...ORDER_TYPES],
    },
    is_taxable: { type: Boolean, default: false },

    is_active: { type: Boolean, default: true },
    is_auto_apply: { type: Boolean, default: false },
    version: { type: Number, default: 1, min: 1 },

    ...softDeleteFields(),
    ...actorFields(),
  },
  { ...timestampOptions, collection: "pricing_rule" }
);

// F-11 validations: unique name per customer per kind.
pricingRuleSchema.index(
  { customer_id: 1, kind: 1, name: 1 },
  { unique: true, partialFilterExpression: { is_deleted: false } }
);
// The totals engine loads active rules for one customer on every calculation.
pricingRuleSchema.index({ customer_id: 1, kind: 1, is_active: 1 });
