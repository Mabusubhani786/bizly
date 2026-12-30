import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { and, eq, ne } from "drizzle-orm";
import { plans, platformAdmins, vendorOwners, vendors as vendorRegistry } from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { hashPassword, verifyPassword } from "../helper/password.helper.ts";
import { hashToken } from "../helper/token.helper.ts";
import { RequestError } from "../helper/request-error.ts";
import { ClusterConnections, databaseErrorCode, DatabaseSetupError, PARENT_DATABASE, validateVendorCode, vendorDatabaseName } from "./database-address.ts";
import { demoUserPassword } from "./demo-user-password.ts";
import { provisionVendor, setupParent, type VendorRegistration } from "./tenant-provisioning.ts";
import { storedVendorConnection, vendorCredentialKey } from "./vendor-credentials.ts";
import { activateVendorOwner, issueOwnerActivation } from "./vendor-lifecycle.ts";
import { ensureVendorImageBucket, imageBucket, isVendorStorageConfigured } from "./vendor-storage.ts";
import { connectParent, withVendorDatabase, type ParentDb } from "./workflow-connections.ts";

function configObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new DatabaseSetupError("Expected an object at post-install.json " + path + ".");
  }
  return value as Record<string, unknown>;
}

function configText(value: unknown, path: string, max: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new DatabaseSetupError("Invalid text at post-install.json " + path + ".");
  }
  return value.trim();
}

function configInteger(value: unknown, path: string, min: number, max = 2147483647) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new DatabaseSetupError("Invalid integer at post-install.json " + path + ".");
  }
  return value;
}

async function readPostInstallConfig() {
  let document: unknown;
  try {
    document = JSON.parse(await readFile(new URL("../../drizzle/post-install.json", import.meta.url), "utf8")) as unknown;
  } catch {
    throw new DatabaseSetupError("Could not read valid JSON from drizzle/post-install.json.");
  }
  const config = configObject(document, "root");
  if (!Array.isArray(config.plans) || !config.plans.length) {
    throw new DatabaseSetupError("List at least one plan in drizzle/post-install.json.");
  }
  const planList = config.plans.map((input: unknown, index) => {
    const path = "plans[" + index + "]";
    const entry = configObject(input, path);
    return {
      code: validateVendorCode(configText(entry.code, path + ".code", 24)),
      name: configText(entry.name, path + ".name", 150),
      staff_limit: configInteger(entry.staff_limit, path + ".staff_limit", 0),
      location_limit: configInteger(entry.location_limit, path + ".location_limit", 1),
    };
  });
  const planCodes = new Set(planList.map(plan => plan.code));
  if (planCodes.size !== planList.length || new Set(planList.map(plan => plan.name)).size !== planList.length) {
    throw new DatabaseSetupError("Post-install plan codes and names must be unique.");
  }
  const defaultPlan = configText(config.default_plan, "default_plan", 24);
  if (!planCodes.has(defaultPlan)) throw new DatabaseSetupError("The default plan must appear in plans.");
  const defaults = configObject(config.vendor_defaults, "vendor_defaults");
  if (!Array.isArray(config.vendors) || !config.vendors.length) {
    throw new DatabaseSetupError("List at least one vendor in drizzle/post-install.json.");
  }

  const targets = new Set<string>();
  const ownerEmails = new Set<string>();
  const vendors = config.vendors.map((input: unknown, index): VendorRegistration => {
    const path = "vendors[" + index + "]";
    const entry = configObject(input, path);
    const name = configText(entry.business_name, path + ".business_name", 200);
    const owner = configObject(entry.owner, path + ".owner");
    const email = configText(owner.email, path + ".owner.email", 314).toLowerCase();
    const phone = configText(owner.phone, path + ".owner.phone", 32);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[\d ()-]{7,32}$/.test(phone) ||
        phone.replace(/\D/g, "").length < 7) {
      throw new DatabaseSetupError("Invalid Owner email or phone at post-install.json " + path + ".");
    }

    const regional = entry.organization_details === undefined ? defaults
      : { ...defaults, ...configObject(entry.organization_details, path + ".organization_details") };
    const country = configText(regional.country, path + ".country", 2).toUpperCase();
    const currency = configText(regional.currency_code, path + ".currency_code", 3).toUpperCase();
    const timezone = configText(regional.timezone, path + ".timezone", 64);
    if (!/^[A-Z]{2}$/.test(country) || !/^[A-Z]{3}$/.test(currency)) {
      throw new DatabaseSetupError("Invalid country or currency code at post-install.json " + path + ".");
    }
    try {
      new Intl.DateTimeFormat("en", { timeZone: timezone });
    } catch {
      throw new DatabaseSetupError("Invalid IANA timezone at post-install.json " + path + ".");
    }

    const existingCode = entry.organization_code === undefined ? undefined
      : validateVendorCode(configText(entry.organization_code, path + ".organization_code", 24));
    const target = existingCode ? "organization:" + existingCode : vendorDatabaseName(name);
    if (targets.has(target) || ownerEmails.has(email)) {
      throw new DatabaseSetupError("Duplicate vendor target or Owner email at post-install.json " + path + ".");
    }
    targets.add(target);
    ownerEmails.add(email);
    return {
      business_name: name,
      planCode: defaultPlan,
      organization_details: {
        country, timezone, currency_code: currency,
        currency_exponent: configInteger(regional.currency_exponent, path + ".currency_exponent", 0, 4),
        ...(entry.business_description === undefined ? {}
          : { business_description: configText(entry.business_description, path + ".business_description", 500) }),
      },
      owner: { name, email, phone },
      seedStaff: { email: "staff." + email, name: name + " Staff" },
      ...(existingCode ? { existingOrganizationCode: existingCode } : {}),
    };
  });
  return { planList, vendors };
}

async function initializeVendorAccounts(
  parent: ParentDb, connections: ClusterConnections, vendor: Awaited<ReturnType<typeof provisionVendor>>,
  admin: typeof platformAdmins.$inferSelect, seedStaff: VendorRegistration["seedStaff"], password: string, localDemo: boolean,
) {
  const [owner] = await parent.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, vendor.id));
  if (!owner) throw new DatabaseSetupError("The post-install Vendor Owner is unavailable.");
  const credentials = storedVendorConnection(parent, connections);
  const ownerAccount = and(eq(users.uuid, owner.uuid), eq(users.role_code, "VENDOR_OWNER"));
  const staffAccount = seedStaff ? and(eq(users.email, seedStaff.email), eq(users.role_code, "VENDOR_STAFF")) : undefined;
  const invited = eq(users.status, "invited");
  const [invitedOwner] = await withVendorDatabase(parent, vendor.uuid, credentials, trading =>
    trading.select({ uuid: users.uuid }).from(users).where(and(ownerAccount, invited)));
  if (invitedOwner && (vendor.status === "pending" || vendor.status === "active")) {
    const token = randomUUID();
    await issueOwnerActivation(parent, admin.uuid, owner.uuid, hashToken(token));
    await activateVendorOwner(parent, token, await hashPassword(password), credentials, { mustChangePassword: !localDemo });
  }

  if (!localDemo) {
    if (staffAccount && (vendor.status === "pending" || vendor.status === "active")) {
      await withVendorDatabase(parent, vendor.uuid, credentials, async trading => {
        const [staff] = await trading.select({ uuid: users.uuid }).from(users).where(and(staffAccount, invited));
        if (staff) await trading.update(users).set({
          password: await hashPassword(password), status: "active", must_change_password: true, one_time_token: null,
          updated_by: admin.uuid,
        }).where(and(eq(users.uuid, staff.uuid), invited));
      });
    }
    return;
  }

  const ownerName = vendor.database_name + "_owner";
  await withVendorDatabase(parent, vendor.uuid, credentials, async trading => {
    await trading.transaction(async tx => {
      const enabled = ne(users.status, "deactivated");
      const accounts = await tx.select().from(users).where(and(ownerAccount, enabled));
      const [staff] = staffAccount ? await tx.select().from(users).where(and(staffAccount, enabled)) : [];
      if (staff) accounts.push(staff);
      for (const account of accounts) {
        const user_name = account.uuid === owner.uuid ? ownerName : vendor.database_name + "_staff";
        const hash = account.password && await verifyPassword(password, account.password)
          ? account.password : await hashPassword(password);
        await tx.update(users).set({ user_name, password: hash, status: "active", must_change_password: false })
          .where(eq(users.uuid, account.uuid));
      }
    });
  });
  await parent.update(vendorOwners).set({ user_name: ownerName }).where(eq(vendorOwners.uuid, owner.uuid));
  const demo = connections.connect(vendor.database_name);
  try {
    await demo`alter database ${demo(vendor.database_name)} set bizly.local_demo to 'on'`;
  } finally {
    await demo.end({ timeout: 5 });
  }
}

async function main() {
  const { values: { "local-demo": localDemo } } = parseArgs({ options: { "local-demo": { type: "boolean" } } });
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  vendorCredentialKey();
  const connections = ClusterConnections.fromEnv(process.env);
  const parentUrl = connections.urlFor(PARENT_DATABASE);
  if (localDemo && !["127.0.0.1", "localhost", "[::1]"].includes(new URL(parentUrl).hostname)) {
    throw new DatabaseSetupError("The --local-demo option requires a loopback PostgreSQL host.");
  }
  const { planList, vendors } = await readPostInstallConfig();
  const vendorPassword = localDemo ? demoUserPassword : process.env.POST_INSTALL_USER_PASSWORD;
  if (vendorPassword && (vendorPassword.length < 8 || Buffer.byteLength(vendorPassword) > 72)) {
    throw new DatabaseSetupError("POST_INSTALL_USER_PASSWORD must have at least 8 characters and at most 72 UTF-8 bytes.");
  }
  const password = localDemo ? demoUserPassword : process.env.SUPER_ADMIN_PASSWORD;
  if (vendorPassword || email) {
    if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 8) {
      throw new DatabaseSetupError("Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (at least eight characters).");
    }
  }
  await setupParent(connections, email && password ? { email, password } : undefined);
  console.log("The bizly parent database is ready.");

  const parent = connectParent(parentUrl);
  try {
    const [admin] = vendorPassword && email ? await parent.db.select().from(platformAdmins).where(eq(platformAdmins.email, email)) : [];
    if (vendorPassword && !admin) throw new DatabaseSetupError("The post-install Super Admin is unavailable.");

    if (isVendorStorageConfigured()) {
      await ensureVendorImageBucket(true);
      console.log(`Private Supabase bucket ${imageBucket} is ready.`);
    } else {
      console.log("Supabase Storage is unconfigured. Bucket setup skipped.");
    }

    await parent.db.insert(plans).values(planList).onConflictDoNothing();
    if (localDemo && admin && !await verifyPassword(demoUserPassword, admin.password)) {
      await parent.db.update(platformAdmins).set({ password: await hashPassword(demoUserPassword) })
        .where(eq(platformAdmins.uuid, admin.uuid));
    }

    for (const vendor of vendors) {
      const [existing] = await parent.db.select({ planCode: plans.code }).from(vendorRegistry)
        .innerJoin(plans, eq(plans.id, vendorRegistry.plan_id))
        .where(vendor.existingOrganizationCode
          ? eq(vendorRegistry.organization_code, vendor.existingOrganizationCode)
          : eq(vendorRegistry.database_name, vendorDatabaseName(vendor.business_name)));
      const result = await provisionVendor(connections, {
        ...vendor, planCode: existing?.planCode ?? vendor.planCode, recoverRuntimeLogin: true,
      }, true);
      if (admin && vendorPassword) {
        await initializeVendorAccounts(parent.db, connections, result, admin, vendor.seedStaff, vendorPassword, Boolean(localDemo));
      }
      console.log(result.organization_code + ": " + result.database_name + " (" + result.runtime_role + ")");
    }
  } finally {
    await parent.close();
  }
}

main().catch((error) => {
  const code = databaseErrorCode(error);
  const suffix = code ? " (" + code + ")" : "";
  console.error(error instanceof DatabaseSetupError || error instanceof RequestError
    ? error.message : "Cluster post-install failed" + suffix + ".");
  process.exitCode = 1;
});
