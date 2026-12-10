/**
 * audit_event (SCHEMA.md §3.11) — the accountable trail.
 *
 * Never edited, never expired. §9.3 removed the TTL: the audit trail is retained
 * indefinitely (24 months is the stated minimum), and a TTL index would silently
 * destroy evidence. Any archival is an operator task, deliberately not automatic.
 *
 * This collection also answers two questions the rest of the schema no longer
 * does: who soft-deleted a record and when (§1.7 — that is why `is_deleted` is a
 * bare boolean), and what a price or permission looked like before the change.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { immutableDocument } from "./shared/immutable.ts";
import { createdOnlyOptions, namedRef } from "./shared/fields.ts";
import type { RoleCode } from "@/modules/role.definitions.ts";

/**
 * The actions the system writes. A union rather than a free string, so a typo in
 * a service call fails to compile instead of producing an unqueryable audit trail.
 * Add a code here when a new action ships.
 */
export const AUDIT_ACTIONS = [
  "auth.login",
  "owner.create",
  "owner.reset",
  "staff.invite",
  "permission.change",
  "business.update",
  "category.create",
  "category.update",
  "category.delete",
  "product.create",
  "product.update",
  "product.delete",
  "price.change",
  "stock.adjust",
  "order.create",
  "order.confirm",
  "order.cancel",
  "order.complete",
  "order.return",
  "record.restore",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface IAuditEvent {
  actor: {
    _id: mongoose.Types.ObjectId;
    name: string;
    /** Snapshot, so the entry still reads correctly if the role later changes. */
    role: RoleCode;
  };
  action: AuditAction;
  entity: { type: string; id: string };
  /**
   * Prior and resulting state. Free-form evidence, never a full request body and
   * never credentials — the caller is responsible for projecting only safe
   * fields in.
   */
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip_address?: string;
  created_date?: Date;
}

export type AuditEventDocument = mongoose.Document<unknown, object, IAuditEvent> &
  IAuditEvent;

const auditEventSchema = new Schema<AuditEventDocument>(
  {
    actor: {
      type: new Schema(
        {
          _id: { type: Schema.Types.ObjectId, ref: "User", required: true },
          name: { type: String, required: true, trim: true, maxlength: 200 },
          role: { type: String, required: true, trim: true, maxlength: 40 },
        },
        { _id: false }
      ),
      required: true,
    },
    action: { type: String, required: true, enum: AUDIT_ACTIONS },
    entity: {
      type: new Schema(
        {
          type: { type: String, required: true, trim: true, maxlength: 60 },
          // A string, not an ObjectId: an audit entry must also be able to point
          // at the business singleton, whose _id is the literal "business".
          id: { type: String, required: true, trim: true, maxlength: 64 },
        },
        { _id: false }
      ),
      required: true,
    },

    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },
    ip_address: { type: String, trim: true, maxlength: 45 },
  },
  { ...createdOnlyOptions, collection: "audit_event" }
);

// Deliberately NO TTL. Retained indefinitely (§9.3).
auditEventSchema.index({ created_date: -1 });
auditEventSchema.index({ "actor._id": 1, created_date: -1 });
auditEventSchema.index({ "entity.type": 1, "entity.id": 1 });

immutableDocument(auditEventSchema);

export const AuditEvent: Model<AuditEventDocument> =
  (mongoose.models.AuditEvent as Model<AuditEventDocument>) ??
  mongoose.model<AuditEventDocument>("AuditEvent", auditEventSchema);

export default AuditEvent;
