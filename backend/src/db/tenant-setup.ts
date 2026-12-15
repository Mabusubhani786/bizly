import "dotenv/config";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { ClusterConnections, databaseErrorCode, DatabaseSetupError, validateVendorCode } from "./database-address.ts";
import { createPlan, listVendors, migrateRegisteredVendor, provisionVendor, setupParent } from "./tenant-provisioning.ts";

const usage = `Bizly PostgreSQL database setup

  db:parent:setup
  db:vendor:list
  db:vendor:migrate -- --database <database_name>
  db:parent:plan -- --code starter --name Starter --staff-limit 5 --location-limit 1
  db:vendor:provision -- --name "Coffee Shop" --plan starter \
    --owner-email owner@example.com --owner-name "Business Owner" --owner-phone "+919876543210" \
    --country IN --timezone Asia/Kolkata --currency INR --currency-exponent 2

Set DATABASE_URL with a PostgreSQL role that has CREATEDB. Supabase shared pooler URLs use session mode for setup.
Provisioning generates an organization code and creates a dedicated bizly_app_<vendor-name> login.
Pass --code with an existing organization code when upgrading an older vendor.
Pipe an existing login password to --password-stdin to adopt it.`;

function readDatabasePassword() {
  if (process.stdin.isTTY) throw new DatabaseSetupError("Pipe the existing database password to --password-stdin.");
  const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (!password) throw new DatabaseSetupError("No database password was provided on standard input.");
  return password;
}

function required(value: string | undefined, label: string, maxLength = 200) {
  const cleaned = value?.trim() ?? "";
  if (!cleaned || cleaned.length > maxLength) throw new DatabaseSetupError("Invalid " + label + ".");
  return cleaned;
}

function email(value: string | undefined) {
  const cleaned = required(value, "email", 320).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) throw new DatabaseSetupError("Invalid email.");
  return cleaned;
}

function integer(value: string | undefined, label: string, minimum: number, maximum = 2147483647) {
  const parsed = value && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new DatabaseSetupError("Invalid " + label + ".");
  }
  return parsed;
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "--help" || args.includes("--help")) {
    console.log(usage);
    return;
  }

  const connections = ClusterConnections.fromEnv(process.env);
  switch (command) {
    case "list-vendors": {
      parseArgs({ args });
      console.table(await listVendors(connections));
      return;
    }
    case "migrate-vendor": {
      const { values } = parseArgs({ args, options: { database: { type: "string" } } });
      const database = required(values.database, "vendor database name", 63);
      const code = await migrateRegisteredVendor(connections, database);
      console.log(`Vendor schema is current for ${database} (${code}).`);
      return;
    }
    case "parent": {
      parseArgs({ args });
      const configuredEmail = process.env.SUPER_ADMIN_EMAIL?.trim();
      const password = process.env.SUPER_ADMIN_PASSWORD;
      if (configuredEmail && (!password || password.length < 8)) {
        throw new DatabaseSetupError("Set SUPER_ADMIN_PASSWORD to at least eight characters.");
      }
      await setupParent(connections, configuredEmail && password ? { email: email(configuredEmail), password } : undefined);
      console.log("The bizly parent database is ready.");
      return;
    }
    case "plan": {
      const { values } = parseArgs({
        args, options: {
          code: { type: "string" }, name: { type: "string" },
          "staff-limit": { type: "string" }, "location-limit": { type: "string" },
        },
      });
      await createPlan(connections, {
        code: validateVendorCode(required(values.code, "plan code", 24)),
        name: required(values.name, "plan name", 150),
        staff_limit: integer(values["staff-limit"], "staff limit", 0),
        location_limit: integer(values["location-limit"], "location limit", 1),
      });
      console.log("Parent plan is ready.");
      return;
    }
    case "vendor": {
      const { values } = parseArgs({
        args, options: {
          code: { type: "string" }, name: { type: "string" }, plan: { type: "string" },
          "owner-email": { type: "string" }, "owner-name": { type: "string" }, "owner-phone": { type: "string" },
          country: { type: "string" }, timezone: { type: "string" }, currency: { type: "string" },
          "currency-exponent": { type: "string" }, upgrade: { type: "boolean" },
          "password-stdin": { type: "boolean" },
          "business-description": { type: "string" },
        },
      });
      const country = required(values.country, "country", 2).toUpperCase();
      const currency = required(values.currency, "currency", 3).toUpperCase();
      const timezone = required(values.timezone, "timezone", 64);
      const phone = required(values["owner-phone"], "Owner phone", 32);
      if (!/^[A-Z]{2}$/.test(country) || !/^[A-Z]{3}$/.test(currency)) {
        throw new DatabaseSetupError("Use a two-letter country code and a three-letter currency code.");
      }
      if (!/^\+?[\d ()-]{7,32}$/.test(phone) || phone.replace(/\D/g, "").length < 7) {
        throw new DatabaseSetupError("Invalid Owner phone.");
      }
      try {
        new Intl.DateTimeFormat("en", { timeZone: timezone });
      } catch {
        throw new DatabaseSetupError("Use a valid IANA time zone.");
      }
      const vendor = await provisionVendor(connections, {
        business_name: required(values.name, "business name"),
        ...(values.code !== undefined ? { existingOrganizationCode: validateVendorCode(values.code) } : {}),
        planCode: required(values.plan, "plan code", 24),
        organization_details: {
          country, timezone, currency_code: currency,
          currency_exponent: integer(values["currency-exponent"] ?? "2", "currency exponent", 0, 4),
          ...(values["business-description"] !== undefined
            ? { business_description: required(values["business-description"], "business description", 500) }
            : {}),
        },
        owner: { email: email(values["owner-email"]), name: required(values["owner-name"], "Owner name"), phone },
        ...(values["password-stdin"] ? { existingDatabasePassword: readDatabasePassword() } : {}),
      }, Boolean(values.upgrade || values["password-stdin"]));
      console.log(JSON.stringify({
        vendorCode: vendor.organization_code, organization_code: vendor.organization_code,
        vendor_name: vendor.database_name,
        database: vendor.database_name, runtimeRole: vendor.runtime_role,
        databaseStatus: vendor.database_status, vendorStatus: vendor.status,
      }));
      return;
    }
    default:
      throw new DatabaseSetupError("Unknown setup command. Use --help.");
  }
}

main().catch((error) => {
  // PostgreSQL errors can include SQL parameters, owner contact details, and connection information.
  const code = databaseErrorCode(error);
  const suffix = code ? " (" + code + ")" : "";
  console.error(error instanceof DatabaseSetupError ? error.message : "Database setup failed" + suffix + ".");
  process.exitCode = 1;
});
