/**
 * Schema building blocks shared by every Bizly model.
 *
 * Three rules are encoded here rather than repeated per-model, because getting
 * any of them wrong is a correctness or security bug:
 *
 *  1. `customerField`  — every vendor-owned document carries `customer_id` (PRD §8).
 *     NFR-SEC-1 requires customer scope enforced at the data layer.
 *  2. `moneyField`   — money is stored as integer minor units (stack §14).
 *     Never a float, never a decimal string.
 *  3. `softDeleteFields` — business records are soft-deleted, never removed
 *     (FR-058). Only the customer purge hard-deletes (FR-010).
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
 * The customer that owns this document. `null` is allowed only for genuinely
 * platform-scoped collections (plans, platform audit events); every
 * vendor-owned model must mark this `required`.
 */
export const customerField = (required = true) => ({
  type: Schema.Types.ObjectId,
  ref: "Customer",
  required,
  index: true,
});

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

/** Actor attribution, present on every mutable record. */
export const actorFields = () => ({
  created_by: { type: Schema.Types.ObjectId, ref: "User" },
  updated_by: { type: Schema.Types.ObjectId, ref: "User" },
});

/** FR-058: soft delete everywhere except customer purge. */
export const softDeleteFields = () => ({
  is_deleted: { type: Boolean, default: false, index: true },
  deleted_at: { type: Date },
  deleted_by: { type: Schema.Types.ObjectId, ref: "User" },
});

/**
 * Standard schema options, matching the existing codebase convention.
 *
 * `versionKey: false` drops Mongoose's `__v` field. Nothing in this codebase
 * used it for optimistic concurrency (it was only ever filtered out of generated
 * schema docs), so it was dead weight that leaked into every API response and
 * into the `user_data` claim of every access token.
 *
 * Note: this only stops `__v` being written from now on. Documents written
 * before this change still have the field stored, so it will keep appearing in
 * reads until a one-time `$unset` migration runs against each collection.
 *
 * The name says "timestamps" but it now carries the version-key setting too;
 * rename to `schemaOptions` if these options grow again.
 */
export const timestampOptions = {
  timestamps: { createdAt: "created_date", updatedAt: "updated_date" },
  versionKey: false,
} as const;