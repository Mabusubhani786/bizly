/**
 * counter (SCHEMA.md §3.12) — order-number sequences.
 *
 * One document per `order:<location_code>:<yyyymmdd>`, incremented with `$inc`
 * inside the confirm transaction. MongoDB's `$inc` on a single document is
 * atomic, which is what makes two Staff confirming orders at the same moment on
 * the same till impossible to duplicate a number on — without it, read-then-write
 * in application code races and two orders get number 7.
 *
 * `_id` is a string, not an ObjectId, because the key IS the identity. A day
 * that has no orders has no document, so the collection stays tiny and needs no
 * pre-seeding.
 */

import mongoose, { Schema, type Model } from "mongoose";

export interface ICounter {
  /** `order:<location_code>:<yyyymmdd>` */
  _id: string;
  seq: number;
}

export type CounterDocument = mongoose.Document<unknown, object, ICounter> & ICounter;

const counterSchema = new Schema<CounterDocument>(
  {
    _id: { type: String },
    seq: { type: Number, required: true, default: 0, min: 0 },
  },
  // No timestamps: this is a running value, not a record of anything. Keeping
  // updated_date here would mean writing a timestamp on every single order.
  { versionKey: false, collection: "counter" }
);

/**
 * The `_id` for one location on one business day.
 *
 * `yyyymmdd` is computed by the CALLER from `business.timezone`, not here — a
 * server-side `new Date()` would use the process timezone and silently put a
 * late-evening order on the wrong day. One argument, one responsibility.
 */
export const counterId = (locationCode: string, yyyymmdd: string): string =>
  `order:${locationCode}:${yyyymmdd}`;

export const Counter: Model<CounterDocument> =
  (mongoose.models.Counter as Model<CounterDocument>) ??
  mongoose.model<CounterDocument>("Counter", counterSchema);

export default Counter;
