/**
 * Post-install: seed the one `business` document and one Super Admin.
 *
 * Separate from `db:schema` on purpose: a fresh install has collections and
 * indexes but no rows until this is run explicitly.
 *
 *   npm run db:post-install
 *
 * Idempotent — both steps use `$setOnInsert`, so re-running never duplicates a
 * row and never silently changes an existing admin's password out from under
 * them. The old version seeded a `Role` catalogue and a `Customer`; both
 * collections are gone (SCHEMA.md §2), roles are code constants in
 * `role.definitions.ts`.
 *
 * ponytail: the Super Admin password is hardcoded because this is a bootstrap
 * credential, not a secret. It is a known public value in a public repo — rotate
 * it, or move it behind an env var, before this DB is reachable by anyone else.
 * `must_change_password: true` is what actually forces the rotation on first
 * login.
 */

import mongoose from "mongoose";
import { Types } from "mongoose";

import connectDB from "../config/db/dbConfig.ts";
import { hashPassword } from "../helper/password.helper.ts";
import {
  ROLE_SUPER_ADMIN,
  ROLE_VENDOR_OWNER,
} from "../modules/role.definitions.ts";
import { BUSINESS_ID } from "../schemas/business.schema.ts";
import { Business } from "../schemas/business.schema.ts";
import { User } from "../schemas/user.schema.ts";
import "../schemas/index.ts";

/**
 * Bootstrap Super Admin.
 *
 * Email comes from `SUPER_ADMIN_EMAIL` because password-reset links go to this
 * address, so it has to be a mailbox the operator actually controls. No default:
 * a wrong address here means an admin nobody can recover, and a hardcoded one in
 * source is how that happens quietly.
 *
 * Password is only used when creating the account fresh. An existing admin keeps
 * whatever password it already has — reseeding must not lock anyone out.
 */
const SUPER_ADMIN = {
  name: "Bizly Admin",
  email: process.env.SUPER_ADMIN_EMAIL?.trim(),
  password: process.env.SUPER_ADMIN_PASSWORD?.trim() ?? "bizly_786",
};

const DEFAULT_BUSINESS = {
  name: "Bizly",
  country: "IN",
  timezone: "Asia/Kolkata",
  currency_code: "INR",
  currency_exponent: 2,
  week_starts_on: 1,
  negative_stock_policy: "block" as const,
  return_window_days: 7,
  setup_completed: false,
  payment_methods: [{ label: "Cash", is_active: true }],
};

/**
 * The singleton, plus one default location — an Owner with no location cannot
 * take an order, so the seed is not usable without it.
 */
const seedBusiness = async () => {
  await Business.updateOne(
    { _id: BUSINESS_ID },
    {
      $setOnInsert: {
        ...DEFAULT_BUSINESS,
        // An ObjectId generated here rather than by the schema, because
        // `updateOne` with upsert does not run the subdocument `auto: true`.
        locations: [
          {
            _id: new Types.ObjectId(),
            code: "LOC01",
            name: "Main",
            is_default: true,
            is_active: true,
            is_deleted: false,
          },
        ],
      },
    },
    { upsert: true }
  );

  const seeded = await Business.findById(BUSINESS_ID)
    .select("name locations.code")
    .lean();

  console.log(
    `Business ready: ${seeded?.name} (locations: ${seeded?.locations?.length ?? 0})`
  );
};

/**
 * Super Admin AND Vendor Owner, because single-business means the Owner is not
 * created by a separate onboarding step — without one there is no way to sign in
 * and set anything up. Both are bootstraps with `must_change_password: true`.
 */
const seedAccounts = async () => {
  const accounts = [
    { ...SUPER_ADMIN, role_code: ROLE_SUPER_ADMIN },
    {
      name: "Owner",
      email: process.env.OWNER_EMAIL?.trim() ?? "owner@bizly.local",
      password: process.env.OWNER_PASSWORD?.trim() ?? "bizly_786",
      role_code: ROLE_VENDOR_OWNER,
    },
  ];

  for (const account of accounts) {
    // Adopt an existing account for this role instead of blindly upserting on
    // email. The pre-migration SUPER_ADMIN has `user_name: "bizly"` and no
    // `email` at all, so `{ email }` matches nothing and would insert a SECOND
    // admin with the same role — two accounts that both pass every role check.
    //
    // ponytail: matches on role_code, not user_name, because role_code is the
    // thing that must be unique and is what the duplicate would collide on.
    // Narrow to one specific role when this generalises to multi-tenant seeding.
    const existing = await User.findOne({ role_code: account.role_code });

    // No email configured means we cannot identify or backfill this account, and
    // upserting `{ email: undefined }` matches an arbitrary document — Mongoose
    // strips the undefined key, leaving an empty filter. Refuse instead.
    if (!account.email) {
      if (existing) {
        console.log(
          `${account.role_code} skipped: already seeded, no ${account.role_code === ROLE_SUPER_ADMIN ? "SUPER_ADMIN_EMAIL" : "OWNER_EMAIL"} needed`
        );
        continue;
      }
      throw new Error(
        `${account.role_code === ROLE_SUPER_ADMIN ? "SUPER_ADMIN_EMAIL" : "OWNER_EMAIL"} is not set.\n` +
          "  Set it to a mailbox you control — password-reset links go there.\n" +
          `  e.g. ${account.role_code === ROLE_SUPER_ADMIN ? "SUPER_ADMIN_EMAIL" : "OWNER_EMAIL"}=admin@yourdomain.com\n` +
          "  Nothing was written."
      );
    }

    if (existing && !existing.email) {
      // Legacy document: backfill the fields the new schema requires, keeping
      // the existing password so the operator's current credentials still work.
      existing.email = account.email;
      existing.name = existing.name || account.name;
      existing.status = existing.status || "active";
      await existing.save();
      console.log(
        `${account.role_code} adopted existing ${existing._id} (added email ${account.email}, password unchanged)`
      );
      continue;
    }

    // Hash explicitly: `updateOne` bypasses the schema's pre-save hook.
    await User.updateOne(
      { email: account.email },
      {
        $setOnInsert: {
          name: account.name,
          email: account.email,
          role_code: account.role_code,
          status: "active",
          password: await hashPassword(account.password),
          must_change_password: true,
          permissions: [],
          discount_limit_bps: 0,
          revenue_visible: false,
        },
      },
      { upsert: true }
    );

    console.log(`${account.role_code} ready: ${account.email}`);
  }
};

const main = async () => {
  await connectDB();
  await seedBusiness();
  await seedAccounts();
  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});