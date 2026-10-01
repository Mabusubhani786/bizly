/**
 * User (F-05, F-07). Either a platform Super Admin (`customer_id: null`) or a
 * customer Owner / Staff.
 *
 * `role_code` references `role.definitions.ts`, not a collection — roles are
 * code constants (Implementation Plan D-10).
 *
 * The live staff grant lives here, not on the role: `role_code` gives the
 * ceiling and `permissions` records what the Owner actually granted
 * (FR-018). FR-019 defaults a new staff member to zero discount authority and
 * no revenue visibility.
 *
 * Password hashing behaviour is carried over unchanged from the original
 * `user.model.ts`.
 */

import mongoose, { Schema, type Model } from "mongoose";
import { hashPassword, isPasswordHashed } from "@/helper/password.helper.ts";
import {
  ROLE_CODES,
  type Permission,
  type RoleCode,
} from "@/modules/role.definitions.ts";
import {
  actorFields,
  percentBpsField,
  customerField,
  timestampOptions,
} from "../shared/fields.ts";

export const USER_STATUS = ["invited", "active", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUS)[number];

export interface IUser {
  // null only for SUPER_ADMIN, who is not customer-scoped.
  customer_id: mongoose.Types.ObjectId | null;
  role_code: RoleCode;
  /**
   * The `role` collection row this grant came from, so the response can resolve
   * `role_name` without the client hardcoding labels.
   *
   * `role_code` stays the authority (see the file header) — this is a pointer for
   * display, not a second source of truth. `role_code` and `role_id` can
   * disagree if a role row is edited or deactivated; the client must render
   * `role_name` as a label and keep authorising on `role_code`.
   *
   * sparse: existing users predate this field, and a non-sparse index would put
   * every one of them in the same null bucket.
   */
  role_id?: mongoose.Types.ObjectId;
  status: UserStatus;

  /** FR-002: the login handle. Either user_name or email authenticates. */
  user_name: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  email: string;
  phone?: string;

  password: string;
  /** Stack §7.1: the initial password is temporary and must be changed. */
  must_change_password: boolean;

  /** FR-018: locations this user may operate at. Empty means all. */
  location_ids: mongoose.Types.ObjectId[];
  /** FR-018: the ◐ permissions the Owner granted. Ceiling comes from the role. */
  permissions: Permission[];
  /** FR-018 / A-02: discount cap in basis points. 1000 = 10%. */
  discount_limit_bps: number;
  /** FR-019: revenue hidden unless explicitly granted. */
  revenue_visible: boolean;

  /** FR-014: 5 consecutive failures lock the account for 15 minutes. */
  failed_login_count: number;
  locked_until?: Date;
  last_login_at?: Date;

  activated_at?: Date;
  deactivated_at?: Date;

  created_date?: Date;
  updated_date?: Date;
  created_by?: mongoose.Types.ObjectId;
  updated_by?: mongoose.Types.ObjectId;
}

export type UserDocument = mongoose.Document<unknown, object, IUser> & IUser;

const userSchema = new Schema<UserDocument>(
  {
    customer_id: customerField(false),
    role_code: {
      type: String,
      required: true,
      enum: ROLE_CODES,
      index: true,
    },
    role_id: { type: Schema.Types.ObjectId, ref: "Role", index: true, sparse: true },
    status: {
      type: String,
      required: true,
      enum: USER_STATUS,
      default: "invited",
      index: true,
    },

    first_name: { type: String, required: true, trim: true, maxlength: 100 },
    middle_name: { type: String, trim: true, maxlength: 100 },
    last_name: { type: String, required: true, trim: true, maxlength: 100 },
    // Unique platform-wide, like email. sparse: existing rows have no user_name
    // yet, and a plain unique index would collide on every one of them.
    user_name: {
      type: String,
      required: true,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 64,
      match: /^[a-z0-9._-]+$/,
    },
    // FR-003 / EC-19: email is unique platform-wide, not per customer.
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
    must_change_password: { type: Boolean, default: true },

    location_ids: { type: [{ type: Schema.Types.ObjectId, ref: "Location" }], default: [] },
    permissions: {
      type: [String],
      default: [],
      validate: {
        validator: (values: string[]) => values.every((value) => value.trim().length > 0),
        message: "Permissions must not include empty values",
      },
    },
    discount_limit_bps: { ...percentBpsField(), default: 0 },
    revenue_visible: { type: Boolean, default: false },

    failed_login_count: { type: Number, default: 0, min: 0 },
    locked_until: { type: Date },
    last_login_at: { type: Date },

    activated_at: { type: Date },
    deactivated_at: { type: Date },

    ...actorFields(),
  },
  { ...timestampOptions, collection: "user" }
);

userSchema.index({ customer_id: 1, status: 1 });
userSchema.index({ customer_id: 1, role_code: 1 });
userSchema.index({ locked_until: 1 });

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