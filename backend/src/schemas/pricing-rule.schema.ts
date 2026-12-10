/**
 * pricing_rule (SCHEMA.md §3.7) — discounts, taxes and charges in ONE collection
 * with a `kind` discriminator, rather than three near-identical collections.
 *
 * All three share the same shape: a name, a percent-or-fixed value, activation,
 * applicability and a version. Three collections would mean three copies of that
 * shape and three import paths for one concept.
 *
 * `value` is basis points when `value_type` is `percent` and integer minor units
 * when it is `fixed`. Never a float (§1.6). One field rather than a nullable
 * `value_bps`/`value_minor` pair, because exactly one is ever meaningful and the
 * pairing was the thing that allowed a half-set rule.
 *
 * `version` increments on edit. It exists for audit, NOT for recomputation:
 * a confirmed order carries its own snapshot, so changing a rule never rewrites
 * history (RULE-06).
 */

import mongoose, { Schema, type Model } from "mongoose";
import {
  deletedField,
  percentBpsField,
  timestampOptions,
} from "./shared/fields.ts";

export const RULE_KINDS = ["discount", "tax", "charge"] as const;
export const ORDER_TYPES = ["dine_in", "take_away"] as const;
export const VALUE_TYPES = ["percent", "fixed"] as const;
export const APPLIES_TO = ["all", "categories", "products"] as const;
/** What a `targets[]` entry points at (SCHEMA.md §4). */
export const TARGET_KINDS = ["category", "product"] as const;

export type RuleKind = (typeof RULE_KINDS)[number];
export type OrderType = (typeof ORDER_TYPES)[number];
export type TargetKind = (typeof TARGET_KINDS)[number];

/**
 * One entry of `targets[]`.
 *
 * `kind` is per-entry, not per-rule, because a single rule may target both a
 * category and a product — `applies_to` only describes *taxes*, so it cannot
 * discriminate for an `order`-scope discount (SCHEMA.md §3.5). Without the tag,
 * a category id and a product id are indistinguishable ObjectIds and the totals
 * engine cannot know which collection to match an item against.
 */
export interface IPricingRuleTarget {
  kind: TargetKind;
  _id: mongoose.Types.ObjectId;
  name: string;
}

export interface IPricingRule {
  kind: RuleKind;
  name: string;
  value_type: (typeof VALUE_TYPES)[number];
  /** bps when `percent`, minor units when `fixed`. Integer in both cases. */
  value: number;

  /** Discounts only: whole order or individual items. */
  scope: "order" | "item";
  /** Taxes only. */
  applies_to: (typeof APPLIES_TO)[number];
  /** The categories or products this rule applies to. Empty when `all`. */
  targets: IPricingRuleTarget[];

  /** Charges only. */
  order_types: OrderType[];
  /** Taxes only: an inclusive tax is extracted from the price, not added. */
  is_inclusive: boolean;
  /** Charges only: whether the charge joins the taxable base. */
  is_taxable: boolean;

  is_active: boolean;
  is_auto_apply: boolean;
  version: number;
  is_deleted: boolean;

  created_date?: Date;
  updated_date?: Date;
}

export type PricingRuleDocument = mongoose.Document<unknown, object, IPricingRule> &
  IPricingRule;

/** The mongoose model name for each `targets[].kind`. */
const TARGET_MODEL: Record<TargetKind, string> = {
  category: "Category",
  product: "Product",
};

/**
 * One `targets[]` entry: `{ kind, _id, name }` (SCHEMA.md §4).
 *
 * `_id` is stored as a plain ObjectId with no mongoose `ref`. A single array can
 * hold both categories and products, so a per-entry ref would have to be
 * conditional, which mongoose cannot express. The totals engine resolves them by
 * reading `kind` and matching against the already-loaded product/category set —
 * it needs no `populate`, because `name` is stored alongside the id precisely so
 * this renders without a join.
 */
const pricingTargetSchema = new Schema<IPricingRuleTarget>(
  {
    kind: { type: String, required: true, enum: TARGET_KINDS },
    _id: { type: Schema.Types.ObjectId, required: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
  },
  { _id: false }
);

/** Exported so the rule-matcher can resolve a target id to its collection. */
export const targetModelFor = (kind: TargetKind): string => TARGET_MODEL[kind];

const pricingRuleSchema = new Schema<PricingRuleDocument>(
  {
    kind: { type: String, required: true, enum: RULE_KINDS, index: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },

    value_type: { type: String, required: true, enum: VALUE_TYPES },
    // Range differs by type: bps cap at 10000, minor units have no such cap.
    // The matching check runs in the service layer so both branches report one
    // clear error; the schema only refuses a non-integer or a negative amount.
    value: {
      type: Number,
      required: true,
      validate: {
        validator: (v: number) => Number.isInteger(v) && v >= 0,
        message: "Rule value must be a non-negative whole number",
      },
    },

    scope: { type: String, enum: ["order", "item"], default: "order" },

    applies_to: { type: String, enum: APPLIES_TO, default: "all" },
    // Inline rather than `namedRefSchema`, because each entry carries its own
    // `kind` and therefore cannot share a single fixed ref: a `category` entry
    // refs Category, a `product` entry refs Product. Two collections, so the ref
    // has to be chosen per entry — see `pricingTargetRef` below.
    targets: { type: [pricingTargetSchema], default: [] },

    order_types: { type: [String], enum: ORDER_TYPES, default: [...ORDER_TYPES] },
    is_inclusive: { type: Boolean, default: false },
    is_taxable: { type: Boolean, default: false },

    is_active: { type: Boolean, default: true },
    is_auto_apply: { type: Boolean, default: false },
    version: { type: Number, default: 1, min: 1 },

    ...deletedField(),
  },
  { ...timestampOptions, collection: "pricing_rule" }
);

pricingRuleSchema.index(
  { kind: 1, name: 1 },
  { unique: true, partialFilterExpression: { is_deleted: false } }
);
// The totals engine loads every active rule for every calculation.
pricingRuleSchema.index({ kind: 1, is_active: 1 });

export const PricingRule: Model<PricingRuleDocument> =
  (mongoose.models.PricingRule as Model<PricingRuleDocument>) ??
  mongoose.model<PricingRuleDocument>("PricingRule", pricingRuleSchema);

export default PricingRule;
