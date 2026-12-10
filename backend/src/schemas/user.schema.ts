/**
 * user (SCHEMA.md §3.2). Owner and Staff logins. Single business, so there is no
 * `customer_id` — a user's scope is their `role_code` and their `locations[]`.
 *
 * `role_code` references `role.definitions.ts`, not a collection — roles are code
 * constants (SCHEMA.md §9.5). The `role` collection that used to mirror them is
 * deleted, so `role_name` is resolved from the code, not from a join.
 *
 * The live staff grant lives here, not on the role: `role_code` gives the ceiling
 * and `permissions` records what the Owner actually granted (FR-018). FR-019
 * defaults a new staff member to zero discount authority and no revenue
 * visibility.
 *
 * `one_time_token` replaces a whole invite/reset token collection: it is null
 * until used and holds one purpose, one hash and one expiry. That is the smallest
 * thing that supports both flows without a seventh collection.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { hashPassword, isPasswordHashed } from "@/helper/password.helper.ts";
import {
  ROLE_CODES,
  STAFF_PERMISSIONS,
  type RoleCode,
} from "@/modules/role.definitions.ts";
import {
  embeddedRefSchema,
  optionalMoneyField,
  percentBpsField,
  timestampOptions,
} from "./shared/fields.ts";

export const USER_STATUS = ["invited", "active", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUS)[number];

export const TOKEN_PURPOSES = ["invite", "reset"] as const;
export type TokenPurpose = (typeof TOKEN_PURPOSES)[number];

/** FR-014: 5 consecutive failures lock the account for 15 minutes. */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

/**
 * What a staff member may be granted. Stored tenant-prefixed, see
 * role.definitions.ts.
 *
 * A plain `string[]`, not `as const`: this is consumed by Mongoose's `enum`
 * (a runtime array of strings), and a `const` assertion cannot be applied to a
 * `.map()` call result anyway. `Permission` types the members; `user.permissions`
 * is `string[]` because a stored grant is only checked by `roleCan` at use time.
 */
export const GRANTABLE_PERMISSIONS: string[] = STAFF_PERMISSIONS.map(
  (permission) => `tenant.${permission}`
);

export interface IOneTimeToken {
  purpose: TokenPurpose;
  /** SHA-256 of the token. The token itself is never stored. */
  hash: string;
  expires_at: Date;
}

export interface IUser {
  name: string;
  /** The login handle (SCHEMA §3.2). Unique, lowercased. */
  email: string;
  phone?: string;

  password: string;
  role_code: RoleCode;
  status: UserStatus;
  /** True for the bootstrapped Owner and for every invited staff member. */
  must_change_password: boolean;

  /** FR-018: discount cap in basis points. 1000 = 10%. */
  discount_limit_bps: number;
  /** Optional absolute cap in money. null = no absolute cap. */
  discount_max_minor?: number | null;
  /** FR-019: revenue hidden unless explicitly granted. */
  revenue_visible: boolean;

  /** FR-018: the permissions the Owner granted. Ceiling comes from `role_code`. */
  permissions: string[];
  /** FR-018: locations this user may operate at. Empty means all. */
  locations: { _id: mongoose.Types.ObjectId; name: string }[];

  /** FR-014: 5 consecutive failures lock the account for 15 minutes. */
  failed_login_count: number;
  locked_until?: Date;

  /** Null when unused. Holds one invite or one password-reset token. */
  one_time_token?: IOneTimeToken | null;

  created_date?: Date;
  updated_date?: Date;
}

export type UserDocument = mongoose.Document<unknown, object, IUser> & IUser;

const oneTimeTokenSchema = new Schema<IOneTimeToken>(
  {
    purpose: { type: String, required: true, enum: TOKEN_PURPOSES },
    hash: { type: String, required: true, maxlength: 128 },
    expires_at: { type: Date, required: true },
  },
  { _id: false }
);

const userSchema = new Schema<UserDocument>(
  {
    name: { type: String, required: true, trim: true, maxlength: 200 },
    // FR-003 / EC-19: unique platform-wide. Lowercased, so "A@b.com" and
    // "a@b.com" are one account.
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      maxlength: 320,
    },
    phone: { type: String, trim: true, maxlength: 32 },

    password: { type: String, required: true, minlength: 8, select: false },

    role_code: {
      type: String,
      required: true,
      enum: ROLE_CODES,
      index: true,
    },
    status: {
      type: String,
      required: true,
      enum: USER_STATUS,
      default: "invited",
      index: true,
    },
    must_change_password: { type: Boolean, default: true },

    discount_limit_bps: { ...percentBpsField(), default: 0 },
    discount_max_minor: { ...optionalMoneyField(), default: null },
    revenue_visible: { type: Boolean, default: false },

    // Enum-checked at the trust boundary: an unrecognised code would silently
    // grant nothing at the `roleCan` check but still look granted in the UI.
    permissions: {
      type: [String],
      default: [],
      enum: GRANTABLE_PERMISSIONS,
      validate: {
        validator: (values: string[]) => values.every((value) => value.trim().length > 0),
        message: "Permissions must not include empty values",
      },
    },
    // `{ _id, name }` pointing at business.locations (§1.5). Deliberately NOT a
    // `ref` — the target is an embedded subdocument inside the one business
    // document, so there is no collection for mongoose to resolve and a ref would
    // populate every location to the business singleton.
    locations: { type: [embeddedRefSchema()], default: [] },

    failed_login_count: { type: Number, default: 0, min: 0 },
    locked_until: { type: Date },

    one_time_token: { type: oneTimeTokenSchema, default: null },
  },
  { ...timestampOptions, collection: "user" }
);

userSchema.index({ status: 1 });
userSchema.index({ locked_until: 1 });
// The invite/reset lookup: find the user by token hash without loading everyone.
userSchema.index({ "one_time_token.hash": 1 }, { sparse: true });

userSchema.pre("save", async function hashPasswordOnSave(next) {
  if (!this.isModified("password")) {
    next();
    return;
  }

  const rawPassword = this.get("password");
  if (typeof rawPassword !== "string") {
    next();
    return;
  }

  if (isPasswordHashed(rawPassword)) {
    next();
    return;
  }

  this.set("password", await hashPassword(rawPassword));
  next();
});

userSchema.pre("findOneAndUpdate", async function hashPasswordOnUpdate(next) {
  const update = this.getUpdate() as
    | { password?: unknown; $set?: { password?: unknown } }
    | undefined;

  if (!update) {
    next();
    return;
  }

  const directPassword = update.password;
  const setPassword = update.$set?.password;

  if (typeof directPassword === "string" && !isPasswordHashed(directPassword)) {
    update.password = await hashPassword(directPassword);
  }

  if (typeof setPassword === "string" && !isPasswordHashed(setPassword)) {
    update.$set = {
      ...(update.$set ?? {}),
      password: await hashPassword(setPassword),
    };
  }

  this.setUpdate(update);
  next();
});

export const User: Model<UserDocument> =
  (mongoose.models.User as Model<UserDocument>) ??
  mongoose.model<UserDocument>("User", userSchema);

export default User;
