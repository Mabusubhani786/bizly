import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { and, eq, ne } from "drizzle-orm";
import { platformAdmins, vendorOwners } from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { hashPassword, verifyPassword } from "../helper/password.helper.ts";
import { hashToken } from "../helper/token.helper.ts";
import { RequestError } from "../helper/request-error.ts";
import { ClusterConnections, DatabaseSetupError, validateVendorCode, vendorDatabaseName } from "./database-address.ts";
import { demoUserPassword } from "./demo-user-password.ts";
import { createPlan, provisionVendor, setupParent, type VendorRegistration } from "./tenant-provisioning.ts";
import { storedVendorConnection, vendorCredentialKey } from "./vendor-credentials.ts";
import { activateVendorOwner, issueOwnerActivation } from "./vendor-lifecycle.ts";
import { ensureVendorImageBucket, imageBucket, isVendorStorageConfigured } from "./vendor-storage.ts";
import { connectParent, withVendorDatabase } from "./workflow-connections.ts";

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
  const planInput = configObject(config.plan, "plan");
  const plan = {
    code: validateVendorCode(configText(planInput.code, "plan.code", 24)),
    name: configText(planInput.name, "plan.name", 150),
    staff_limit: configInteger(planInput.staff_limit, "plan.staff_limit", 0),
    location_limit: configInteger(planInput.location_limit, "plan.location_limit", 1),
  };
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
      planCode: plan.code,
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
  return { plan, vendors };
}

async function main() {
  const { values: { "local-demo": localDemo } } = parseArgs({ options: { "local-demo": { type: "boolean" } } });
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = localDemo ? demoUserPassword : process.env.SUPER_ADMIN_PASSWORD;
  if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 8) {
    throw new DatabaseSetupError("Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (at least eight characters).");
  }

  vendorCredentialKey();
  const connections = ClusterConnections.fromEnv(process.env);
  const parentUrl = connections.urlFor("bizly");
  if (localDemo && !["127.0.0.1", "localhost", "[::1]"].includes(new URL(parentUrl).hostname)) {
    throw new DatabaseSetupError("The --local-demo option requires a loopback PostgreSQL host.");
  }
  const { plan, vendors } = await readPostInstallConfig();

  if (isVendorStorageConfigured()) {
    await ensureVendorImageBucket(true);
    console.log(`Private Supabase bucket ${imageBucket} is ready.`);
  } else {
    console.log("Supabase Storage is unconfigured. Bucket setup skipped.");
  }

  await setupParent(connections, { email, password });
  await createPlan(connections, plan);
  console.log("Parent database bizly and Super Admin are ready.");

  const parent = localDemo ? connectParent(parentUrl) : undefined;
  try {
    const [admin] = parent ? await parent.db.select().from(platformAdmins).where(eq(platformAdmins.email, email)) : [];
    if (parent && admin && !await verifyPassword(password, admin.password)) {
      await parent.db.update(platformAdmins).set({ password: await hashPassword(password) })
        .where(eq(platformAdmins.uuid, admin.uuid));
    }

    for (const vendor of vendors) {
      const result = await provisionVendor(connections, vendor, true);
      if (parent && admin) {
        const [owner] = await parent.db.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, result.id));
        if (!owner) throw new DatabaseSetupError("The local demo Owner is unavailable.");
        const credentials = storedVendorConnection(parent.db, connections);
        if (result.status === "pending") {
          const token = randomUUID();
          await issueOwnerActivation(parent.db, admin.uuid, owner.uuid, hashToken(token));
          await activateVendorOwner(parent.db, token, await hashPassword(password), credentials);
        }
        const ownerName = result.database_name + "_owner";
        await withVendorDatabase(parent.db, result.uuid, credentials, async (trading) => {
          await trading.transaction(async (tx) => {
            const accounts = await tx.select().from(users).where(and(
              ne(users.status, "deactivated"),
              // Match only the accounts created by this installer.
              // The Owner is keyed by the UUID shared with the parent registry.
              eq(users.uuid, owner.uuid),
            ));
            const staffEmail = vendor.seedStaff?.email;
            const [staff] = staffEmail ? await tx.select().from(users).where(and(
              eq(users.email, staffEmail), eq(users.role_code, "VENDOR_STAFF"), ne(users.status, "deactivated"),
            )) : [];
            if (staff) accounts.push(staff);
            for (const account of accounts) {
              const user_name = account.uuid === owner.uuid ? ownerName : result.database_name + "_staff";
              const hash = account.password && await verifyPassword(password, account.password)
                ? account.password : await hashPassword(password);
              await tx.update(users).set({ user_name, password: hash, status: "active", must_change_password: false })
                .where(eq(users.uuid, account.uuid));
            }
          });
        });
        await parent.db.update(vendorOwners).set({ user_name: ownerName }).where(eq(vendorOwners.uuid, owner.uuid));
        const demo = connections.connect(result.database_name);
        try {
          await demo`alter database ${demo(result.database_name)} set bizly.local_demo to 'on'`;
        } finally {
          await demo.end({ timeout: 5 });
        }
      }
      console.log(result.organization_code + ": " + result.database_name + " (" + result.runtime_role + ")");
    }
  } finally {
    await parent?.close();
  }
}

main().catch((error) => {
  const code = (error as { code?: unknown })?.code;
  const suffix = typeof code === "string" && /^[A-Z\d_]+$/.test(code) ? " (" + code + ")" : "";
  console.error(error instanceof DatabaseSetupError || error instanceof RequestError
    ? error.message : "Cluster post-install failed" + suffix + ".");
  process.exitCode = 1;
});
