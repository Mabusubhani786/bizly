/**
 * user_auth_token (SCHEMA.md §3.3) — the refresh-token store. One document per
 * logged-in device, so concurrent sessions and revocation both work.
 *
 * Access tokens are stateless and self-expiring. Only the refresh token is
 * persisted, because revoking a session means invalidating the refresh.
 *
 * The HASH of the refresh token is stored, never the token, so a database leak
 * cannot be replayed as a login.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { timestampOptions } from "./shared/fields.ts";

export interface IUserAuthToken {
  user_id: mongoose.Types.ObjectId;
  /** SHA-256 of the refresh token. The token itself is never stored. */
  refresh_token_hash: string;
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

export type UserAuthTokenDocument = mongoose.Document<
  unknown,
  object,
  IUserAuthToken
> &
  IUserAuthToken;

const userAuthTokenSchema = new Schema<UserAuthTokenDocument>(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    refresh_token_hash: { type: String, required: true, unique: true, maxlength: 128 },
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
// TTL: an expired session deletes itself, so the collection cannot grow without
// bound and there is no sweeper job to forget to run. expireAfterSeconds: 0
// means "delete exactly at this date".
userAuthTokenSchema.index(
  { refresh_expires_at: 1 },
  { expireAfterSeconds: 0 }
);

export const UserAuthToken: Model<UserAuthTokenDocument> =
  (mongoose.models.UserAuthToken as Model<UserAuthTokenDocument>) ??
  mongoose.model<UserAuthTokenDocument>("UserAuthToken", userAuthTokenSchema);

export default UserAuthToken;
