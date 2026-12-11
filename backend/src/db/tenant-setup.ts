import "dotenv/config";
import { parseArgs } from "node:util";
import { ClusterConnections, DatabaseSetupError, validateVendorCode } from "./database-address.ts";
import { createPlan, provisionVendor, setupParent } from "./tenant-provisioning.ts";

const usage = `Bizly PostgreSQL database setup

  db:parent:setup
  db:parent:plan -- --code starter --name Starter --staff-limit 5 --location-limit 1
  db:vendor:provision -- --code coffee_shop --name "Coffee Shop" --plan starter \
    --owner-email owner@example.com --owner-name "Business Owner" --owner-phone "+919876543210" \
    --country IN --timezone Asia/Kolkata --currency INR --currency-exponent 2

Set DATABASE_CLUSTER_URL to a PostgreSQL role with CREATEDB via a direct or session connection.
Create a dedicated login named bizly_app_<vendor-code> before provisioning.`;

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

  const connections = new ClusterConnections(required(process.env.DATABASE_CLUSTER_URL, "DATABASE_CLUSTER_URL", 4096));
  switch (command) {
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
        code: validateVendorCode(required(values.code, "vendor code", 24)),
        business_name: required(values.name, "business name"),
        planCode: required(values.plan, "plan code", 24),
        country, timezone, currency_code: currency,
        currency_exponent: integer(values["currency-exponent"] ?? "2", "currency exponent", 0, 4),
        owner: { email: email(values["owner-email"]), name: required(values["owner-name"], "Owner name"), phone },
      }, values.upgrade ?? false);
      console.log(JSON.stringify({
        vendorCode: vendor.code, database: vendor.database_name, runtimeRole: vendor.runtime_role,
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
  const code = (error as { code?: unknown })?.code;
  const suffix = typeof code === "string" && /^[A-Z\d_]+$/.test(code) ? " (" + code + ")" : "";
  console.error(error instanceof DatabaseSetupError ? error.message : "Database setup failed" + suffix + ".");
  process.exitCode = 1;
});
