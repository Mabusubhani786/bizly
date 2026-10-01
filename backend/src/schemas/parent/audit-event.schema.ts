/**
 * Audit event (F-20) — the immutable accountability record (BR-015).
 *
 * Covers login events, permission changes, discount overrides, price changes,
 * order edits/cancel/return, stock adjustments and account status changes.
 *
 * `customer_id` is null for platform-level events. Super Admin may read those but
 * never a customer's events, and a customer may read only its own (F-20 business
 * rules) — enforced by the customer scope filter, since this collection is
 * append-only and has no ownership rules of its own.
 *
 * Immutable: `before`/`after` are the evidence, so editing them would defeat
 * the purpose of the record.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { immutableDocument } from "../shared/immutable.ts";
import { customerField } from "../shared/fields.ts";
import type { RoleCode } from "@/modules/role.definitions.ts";

export interface IAuditEvent {
  /** null for platform-level events (F-20, BR-002). */
  customer_id: mongoose.Types.ObjectId | null;
  actor_id: mongoose.Types.ObjectId | null;
  actor_role: RoleCode | null;

  action: string;
  entity_type: string;
  entity_id: string;

  /** Prior state. Never contains credentials or full request bodies. */
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  context?: Record<string, unknown>;

  ip_address?: string;
  created_date?: Date;
}

export type AuditEventDocument = mongoose.Document<unknown, object, IAuditEvent> & IAuditEvent;

const auditEventSchema = new Schema<AuditEventDocument>(
  {
    customer_id: customerField(false),
    actor_id: { type: Schema.Types.ObjectId, ref: "User" },
    actor_role: { type: String },

    action: { type: String, required: true, trim: true, maxlength: 100 },
    entity_type: { type: String, required: true, trim: true, maxlength: 60 },
    entity_id: { type: String, required: true, trim: true, maxlength: 64 },

    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
    context: { type: Schema.Types.Mixed },

    ip_address: { type: String, trim: true, maxlength: 45 },
  },
  { timestamps: { createdAt: "created_date", updatedAt: false }, collection: "audit_event" }
);

// FR-057: filterable by date, user and event type.
auditEventSchema.index({ customer_id: 1, created_date: -1 });
auditEventSchema.index({ customer_id: 1, actor_id: 1, created_date: -1 });
auditEventSchema.index({ customer_id: 1, entity_type: 1, entity_id: 1 });

immutableDocument(auditEventSchema);

export const AuditEvent: Model<AuditEventDocument> =
  (mongoose.models.AuditEvent as Model<AuditEventDocument>) ??
  mongoose.model<AuditEventDocument>("AuditEvent", auditEventSchema);

export default AuditEvent;