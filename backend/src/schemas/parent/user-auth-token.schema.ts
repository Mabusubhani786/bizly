/**
 * user_auth_tokens — the refresh-token store (stack §7.3). One document per
 * logged-in device; supports concurrent sessions and revocation.
 *
 * Access tokens are stateless and self-expiring. Only the refresh token is
 * persisted, because revoking a session means invalidating the refresh
 * (stack §7.3 "Session revocation supported").
 *
 * The hash of the refresh token is stored rather than the token itself, so a
 * database leak cannot be replayed as a login.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { customerField, timestampOptions } from "../shared/fields.ts";

export interface IUserAuthToken {
  customer_id: mongoose.Types.ObjectId | null;
  user_id: mongoose.Types.ObjectId;
  /** SHA-256 of the refresh token. The token itself is never stored. */
  refresh_token_hash: string;
  access_expires_at: Date;
  refresh_expires_at: Date;

  is_revoked: boolean;
  revoked_at?: Date;
  /** FR-020 / EC-04: rotating the token invalidates the previous one. */
  rotated_at?: Date;

  device_info?: string;
  ip_address?: string;

  created_date?: Date;
  updated_date?: Date;
}

export type UserAuthTokenDocument = mongoose.Document<unknown, object, IUserAuthToken> & IUserAuthToken;

const userAuthTokenSchema = new Schema<UserAuthTokenDocument>(
  {
    customer_id: customerField(false),
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    refresh_token_hash: { type: String, required: true, unique: true, maxlength: 128 },
    access_expires_at: { type: Date, required: true },
    refresh_expires_at: { type: Date, required: true },

    is_revoked: { type: Boolean, default: false, index: true },
    revoked_at: { type: Date },
    rotated_at: { type: Date },

    device_info: { type: String, trim: true, maxlength: 500 },
    ip_address: { type: String, trim: true, maxlength: 45 },
  },
  { ...timestampOptions, collection: "user_auth_token" }
);

userAuthTokenSchema.index({ user_id: 1, is_revoked: 1 });
userAuthTokenSchema.index({ refresh_expires_at: 1 });

export const UserAuthToken: Model<UserAuthTokenDocument> =
  (mongoose.models.UserAuthToken as Model<UserAuthTokenDocument>) ??
  mongoose.model<UserAuthTokenDocument>("UserAuthToken", userAuthTokenSchema);

export default UserAuthToken;