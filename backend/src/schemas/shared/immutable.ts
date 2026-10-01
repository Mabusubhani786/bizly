/**
 * Declares a schema append-only: once a document exists it cannot be updated
 * or deleted through the model (FR-044, FR-058, BR-015).
 *
 * Applies to `stockLedgers`, `payments`, `cancellations`, `returns` and
 * `auditEvents` — the records the PRD calls "immutable". Corrections are made
 * by appending a reversing entry, never by editing history.
 *
 * Implemented as a `pre` hook rather than the per-path `immutable` option,
 * because `immutable` is per-path and would still allow `$set` on siblings.
 *
 * Document middleware (not query middleware) for the update hooks: these
 * operations go through `.save()` in the service layer, and document middleware
 * keeps the hook signature simple and typed.
 */

import type { Schema } from "mongoose";

export const immutableDocument = (schema: Schema): void => {
  schema.pre("save", function blockSaves(next) {
    if (!this.isNew) {
      next(new Error("This document is immutable; append a new record instead"));
      return;
    }

    next();
  });

  for (const op of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne"] as const) {
    schema.pre(op, function blockUpdates() {
      throw new Error("This collection is immutable and cannot be updated");
    });
  }

  for (const op of [
    "deleteOne",
    "deleteMany",
    "findOneAndDelete",
    "findOneAndReplace",
  ] as const) {
    schema.pre(op, function blockDeletes() {
      throw new Error("This collection is immutable and cannot be deleted");
    });
  }
};