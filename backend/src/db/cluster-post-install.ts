import "dotenv/config";
import { readFile } from "node:fs/promises";
import { ClusterConnections, DatabaseSetupError, validateVendorCode, vendorDatabaseName } from "./database-address.ts";
import { createPlan, provisionVendor, setupParent, type VendorRegistration } from "./tenant-provisioning.ts";
import { vendorCredentialKey } from "./vendor-credentials.ts";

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
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 8) {
    throw new DatabaseSetupError("Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (at least eight characters).");
  }

  vendorCredentialKey();
  const connections = ClusterConnections.fromEnv(process.env);
  const { plan, vendors } = await readPostInstallConfig();

  await setupParent(connections, { email, password });
  await createPlan(connections, plan);
  console.log("Parent database bizly and Super Admin are ready.");

  for (const vendor of vendors) {
    const result = await provisionVendor(connections, vendor, true);
    console.log(result.organization_code + ": " + result.database_name + " (" + result.runtime_role + ")");
  }
}

main().catch((error) => {
  const code = (error as { code?: unknown })?.code;
  const suffix = typeof code === "string" && /^[A-Z\d_]+$/.test(code) ? " (" + code + ")" : "";
  console.error(error instanceof DatabaseSetupError ? error.message : "Cluster post-install failed" + suffix + ".");
  process.exitCode = 1;
});
