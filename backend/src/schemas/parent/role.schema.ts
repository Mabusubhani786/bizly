/**
 * roles — the role catalogue (PRD §8).
 *
 * Read-mostly: the three canonical roles come from `role.definitions.ts`, which
 * stays the source of truth for which codes and permissions are legal. This
 * collection mirrors them so the client can list roles, display labels and
 * permission checkboxes without hardcoding them in the UI.
 *
 * ponytail: a mirror of ROLE_DEFINITIONS, not the authority. Needs a seed job
 * from role.definitions.ts and drifts if a definition changes without a reseed.
 * Make this the authority only if the product ever allows customer-defined
 * roles — at which point drop `role_code`'s enum on User too.
 *
 * `customer_id: null` marks a platform-level role that applies to every
 * customer; a set value scopes the row to one customer.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { ROLE_CODES, type Permission } from "@/modules/role.definitions.ts";
import { customerField, timestampOptions } from "../shared/fields.ts";

export const ROLE_SCOPES = ["platform", "vendor"] as const;
export type RoleScope = (typeof ROLE_SCOPES)[number];

export interface IRole {
  /** null = platform role, shared by every customer. */
  customer_id: mongoose.Types.ObjectId | null;
  /** Must exist in ROLE_CODES; a code here that the code does not know is invalid. */
  role_code: (typeof ROLE_CODES)[number];
  role_name: string;
  description?: string;
  scope: RoleScope;
  /** Ceiling only. The live grant lives on the user document (FR-018). */
  permissions: Permission[];
  is_active: boolean;

  created_date?: Date;
  updated_date?: Date;
}

export type RoleDocument = mongoose.Document<unknown, object, IRole> & IRole;

const roleSchema = new Schema<RoleDocument>(
  {
    customer_id: customerField(false),
    role_code: {
      type: String,
      required: true,
      enum: ROLE_CODES,
      index: true,
    },
    role_name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500 },
    scope: { type: String, required: true, enum: ROLE_SCOPES, index: true },
    permissions: {
      type: [String],
      default: [],
      validate: {
        validator: (values: string[]) => values.every((value) => value.trim().length > 0),
        message: "Permissions must not include empty values",
      },
    },
    is_active: { type: Boolean, default: true },
  },
  { ...timestampOptions, collection: "role" }
);

// One role code per scope: a customer cannot hold two active rows for the same code.
roleSchema.index({ customer_id: 1, role_code: 1, scope: 1 }, { unique: true });
roleSchema.index({ scope: 1, is_active: 1 });

export const Role: Model<RoleDocument> =
  (mongoose.models.Role as Model<RoleDocument>) ??
  mongoose.model<RoleDocument>("Role", roleSchema);

export default Role;