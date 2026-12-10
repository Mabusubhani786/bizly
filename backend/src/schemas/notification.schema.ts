/**
 * notification (SCHEMA.md §3.10) — in-app alerts (F-19).
 *
 * One document per RECIPIENT, not per event. Two Staff both watching the same
 * product go out of stock need two rows with independent `read_at`, so the field
 * lives on the document rather than in a separate read-receipt collection.
 *
 * `text` is denormalised on purpose: an alert has to render in a dropdown without
 * a join back to the product, and the phrasing is allowed to age.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { createdOnlyOptions } from "./shared/fields.ts";

export const NOTIFICATION_TYPES = [
  "low_stock",
  "out_of_stock",
  "order_cancelled",
  "refund_due",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface INotification {
  user_id: mongoose.Types.ObjectId;
  type: NotificationType;
  text: string;
  /** `{ kind, id }` of the target, for a deep link. */
  ref?: { kind: string; id: mongoose.Types.ObjectId };
  read_at?: Date;
  created_date?: Date;
}

export type NotificationDocument = mongoose.Document<unknown, object, INotification> &
  INotification;

/** §3.10: alerts are rolling, not permanent. */
export const NOTIFICATION_TTL_DAYS = 90;

const notificationSchema = new Schema<NotificationDocument>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true, enum: NOTIFICATION_TYPES },
    text: { type: String, required: true, trim: true, maxlength: 300 },
    ref: {
      type: new Schema(
        {
          kind: { type: String, required: true, trim: true, maxlength: 40 },
          id: { type: Schema.Types.ObjectId, required: true },
        },
        { _id: false }
      ),
      default: null,
    },
    read_at: { type: Date },
  },
  { ...createdOnlyOptions, collection: "notification" }
);

// The bell dropdown: this user's unread, newest first.
notificationSchema.index({ user_id: 1, read_at: 1, created_date: -1 });
// TTL so the collection cannot grow forever with no sweeper job to forget.
// ponytail: 90 days is an assumption, not a stated requirement (§3.10 marks it
// [A]). Make it a business setting when anyone actually asks to keep alerts
// longer — until then, older unread alerts are noise, not history.
notificationSchema.index(
  { created_date: 1 },
  { expireAfterSeconds: NOTIFICATION_TTL_DAYS * 24 * 60 * 60 }
);

export const Notification: Model<NotificationDocument> =
  (mongoose.models.Notification as Model<NotificationDocument>) ??
  mongoose.model<NotificationDocument>("Notification", notificationSchema);

export default Notification;
