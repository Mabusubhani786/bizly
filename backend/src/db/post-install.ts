/**
 * Post-install step 2: seed the parent (platform) side — the role catalogue,
 * one default Customer, and one default Super Admin.
 *
 * Separate from `db:schema` on purpose: a fresh install has collections and
 * indexes but no rows until this is run explicitly.
 *
 *   npm run db:post-install
 *
 * Idempotent — upserts on `role_code` and `email`, so re-running is safe and
 * picks up definition changes instead of duplicating rows.
 *
 * The default Customer is upserted on its fixed `owner_email` and its random
 * `customer_code` is written with `$setOnInsert`, so re-running never mints a
 * second code or orphans the client database `bizly_client_<customer_code>`.
 *
 * ponytail: the Super Admin password is hardcoded because this is a bootstrap
 * credential, not a secret. It is a known public value in a public repo — rotate
 * it, or move it behind an env var, before this DB is reachable by anyone else.
 */

import mongoose from "mongoose";

import connectDB from "../config/db/dbConfig.ts";
import { hashPassword } from "../helper/password.helper.ts";
import { ROLE_DEFINITIONS, ROLE_SUPER_ADMIN } from "../modules/role.definitions.ts";
import generateCustomerCode from "./customer-code.ts";
import { Role } from "../schemas/parent/role.schema.ts";
import { Customer } from "../schemas/parent/customer.schema.ts";
import { User } from "../schemas/parent/user.schema.ts";
import "../schemas/index.ts";

const SUPER_ADMIN = {
  user_name: "bizly",
  email: "bizly@gmail.com",
  password: "bizly_786",
};

const DEFAULT_CUSTOMER = {
  business_name: "Bizly",
  owner_name: "Bizly",
  /** Unique platform-wide, so this doubles as the idempotent upsert key. */
  owner_email: "default@bizly.local",
  country: "IN",
  timezone: "Asia/Kolkata",
  default_currency: "INR",
  currency_exponent: 2,
};

const seedRoles = async () => {
  for (const role of ROLE_DEFINITIONS) {
    // `roles` keys on {customer_id, role_code, scope}; customer_id stays null
    // so these are platform-level rows visible to every customer.
    await Role.updateOne(
      { customer_id: null, role_code: role.role_code },
      {
        $set: {
          role_name: role.role_name,
          description: role.description,
          scope: role.scope,
          permissions: [...role.permissions],
          is_active: true,
        },
      },
      { upsert: true }
    );
  }

  console.log(`Roles seeded: ${ROLE_DEFINITIONS.length}`);
};

/**
 * One default Customer so the parent database is never empty and onboarding has
 * a reference tenant. `plan_id` stays null — billing is recorded manually.
 */
const seedDefaultCustomer = async () => {
  await Customer.updateOne(
    { owner_email: DEFAULT_CUSTOMER.owner_email },
    {
      $setOnInsert: {
        customer_code: generateCustomerCode(),
        ...DEFAULT_CUSTOMER,
        status: "active",
        plan_id: null,
        is_read_only: false,
        is_deleted: false,
      },
    },
    { upsert: true }
  );

  const seeded = await Customer.findOne({
    owner_email: DEFAULT_CUSTOMER.owner_email,
  })
    .select("customer_code")
    .lean();

  console.log(`Default Customer ready: ${seeded?.customer_code}`);
};

const seedSuperAdmin = async () => {
  // Only hashed on insert: re-running must not silently change an existing
  // admin's password out from under them.
  await User.updateOne(
    { $or: [{ user_name: SUPER_ADMIN.user_name }, { email: SUPER_ADMIN.email }] },
    {
      $setOnInsert: {
        customer_id: null, // SUPER_ADMIN belongs to no customer.
        role_code: ROLE_SUPER_ADMIN,
        status: "active",
        user_name: SUPER_ADMIN.user_name,
        first_name: "Bizly",
        last_name: "Admin",
        // Hash explicitly: updateOne bypasses the schema's pre-save hook.
        password: await hashPassword(SUPER_ADMIN.password),
        must_change_password: true,
        permissions: [],
        discount_limit_bps: 0,
        revenue_visible: false,
      },
    },
    { upsert: true }
  );

  console.log(`Super Admin ready: ${SUPER_ADMIN.user_name} / ${SUPER_ADMIN.email}`);
};

const main = async () => {
  await connectDB();
  await seedRoles();
  await seedDefaultCustomer();
  await seedSuperAdmin();
  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Seed failed:", error);
  process.exit(1);
});