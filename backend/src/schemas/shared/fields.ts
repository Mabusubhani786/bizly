/**
 * Schema building blocks shared by every Bizly model (SCHEMA.md §1).
 *
 * Three rules are encoded here rather than repeated per-model, because getting
 * any of them wrong is a correctness or security bug:
 *
 *  1. `namedRef`     — a foreign key stored as `{ _id, name }` (§1.5), so lists
 *     and bills render without a join.
 *  2. `moneyField`   — money is an integer count of the currency's minor unit
 *     (paise, cents). Never a float, never a decimal string.
 *  3. `deletedField` — soft delete is ONE boolean (§1.7). Who and when live in
 *     `audit_event`, not duplicated on every row.
 */

import { Schema } from "mongoose";

/**
 * These helpers deliberately have no explicit return type. Mongoose's
 * `SchemaDefinitionProperty` union includes a bare string form that cannot be
 * spread, so annotating with it breaks `{ ...moneyField(), default: null }`.
 * Letting the literal object type be inferred keeps the result assignable at
 * every call site.
 */

/**
 * The `{ _id, name }` foreign key (SCHEMA.md §1.5, §4).
 *
 * `name` is the whole point: a list or a bill renders without a join. Live
 * documents get it rewritten on rename; historical ones never are, which is what
 * keeps past bills true.
 *
 * ponytail: the same sub-shape is built about ten times across the schemas. It is
 * the one piece worth sharing — a single definition means a rename rule change
 * lands once instead of ten times. Anything else repeated fewer times stays
 * inline.
 */
export const namedRef = (ref: string) => ({
  _id: { type: Schema.Types.ObjectId, ref, required: true as const },
  name: { type: String, required: true as const, trim: true, maxlength: 200 },
});

/** `namedRef` as a standalone embedded schema, for use inside an array. */
export const namedRefSchema = (ref: string) =>
  new Schema(namedRef(ref), { _id: false });

/**
 * The same `{ _id, name }` shape but WITHOUT a mongoose `ref`.
 *
 * For `business.locations`, which is an embedded subdocument of the one business
 * document rather than its own collection. A `ref` there is worse than useless: it
 * points at the `business` collection, so `populate("locations")` would resolve
 * every location to the same singleton document instead of the location, silently
 * rendering the wrong name on a staff-permission picker and an order form.
 *
 * Callers join these by hand against `business.locations[]` — there is only one
 * document to look in, so it is a `.findOne` on a constant `_id`, not a query
 * with a real cost.
 */
export const embeddedRef = () => ({
  _id: { type: Schema.Types.ObjectId, required: true as const },
  name: { type: String, required: true as const, trim: true, maxlength: 200 },
});

/** `embeddedRef` as a standalone embedded schema, for use inside an array. */
export const embeddedRefSchema = () =>
  new Schema(embeddedRef(), { _id: false });

/**
 * Money as an integer count of the currency's minor unit (paise, cents).
 * `10050` means 100.50. Guards reject floats rather than silently truncating
 * them, so a bug upstream surfaces here instead of corrupting a total.
 */
export const moneyField = () => ({
  type: Number,
  required: true,
  min: 0,
  validate: {
    validator: Number.isInteger,
    message: "Money must be an integer number of minor units, not a float",
  },
});

/** Optional money, e.g. a discount that may not have been applied. */
export const optionalMoneyField = () => ({
  type: Number,
  min: 0,
  validate: {
    validator: (value: number | null | undefined) =>
      value === null || value === undefined || Number.isInteger(value),
    message: "Money must be an integer number of minor units, not a float",
  },
});

/** A percentage in basis points: `1000` = 10.00%. Avoids float division. */
export const percentBpsField = () => ({
  type: Number,
  required: true,
  min: 0,
  max: 10000,
  validate: {
    validator: Number.isInteger,
    message: "Percent must be an integer in basis points (1000 = 10%)",
  },
});

/**
 * Soft delete is one boolean and nothing else (SCHEMA.md §1.7). Who deleted it
 * and when is an `audit_event` row, so `deleted_at`/`deleted_by` are not
 * duplicated across every collection to answer a question only the audit trail
 * is asked.
 */
export const deletedField = () => ({
  is_deleted: { type: Boolean, default: false },
});

/**
 * Standard schema options (SCHEMA.md §1.8).
 *
 * `versionKey: false` drops Mongoose's `__v` field. Nothing here used it for
 * optimistic concurrency — it only ever leaked into API responses and into the
 * `user_data` claim of every access token.
 *
 * `createdOnlyOptions` is for the append-only collections, which have no
 * `updated_date` at all.
 */
export const timestampOptions = {
  timestamps: { createdAt: "created_date", updatedAt: "updated_date" },
  versionKey: false,
} as const;

/** Timestamp options for an immutable collection: `created_date` only. */
export const createdOnlyOptions = {
  timestamps: { createdAt: "created_date", updatedAt: false },
  versionKey: false,
} as const;
