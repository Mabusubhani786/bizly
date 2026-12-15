import "dotenv/config";
import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as coreSchema from "./schema.ts";
import * as workflowSchema from "./workflow-schema.ts";
import { DatabaseSetupError, databaseName, PARENT_DATABASE } from "../src/db/database-address.ts";
import { manageOrganizationDatabases, type DatabaseLogger } from "../src/db/organization-connections.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl || databaseUrl.includes("[YOUR-PASSWORD]")) {
  throw new Error("Set DATABASE_URL to the Supabase transaction pooler URI in backend/.env.");
}
if (databaseName(databaseUrl) === PARENT_DATABASE) {
  throw new Error("Use the Supabase base URL or a standalone trading database for DATABASE_URL. The bizly parent database has a separate schema.");
}

export const client = postgres(databaseUrl, { prepare: false });
export const db = drizzle(client, { schema: { ...coreSchema, ...workflowSchema } });
type VendorIdentity = { vendor_id: string; vendor_name: string };
const requestDatabase = new AsyncLocalStorage<{ vendor?: VendorIdentity; db: typeof db; organizationCode: string; staffLimit?: number; locationLimit?: number }>();
export let organizationDatabases: ReturnType<typeof manageOrganizationDatabases> | undefined;

export function getTradingDatabase() {
  const scope = requestDatabase.getStore();
  if (scope) return scope.db;
  if (organizationDatabases) throw new DatabaseSetupError("An organization-bound trading connection is required.");
  return db;
}
export const currentVendorIdentity = () => requestDatabase.getStore()?.vendor;
export const currentOrganizationCode = () => requestDatabase.getStore()?.organizationCode;
export const currentStaffLimit = () => requestDatabase.getStore()?.staffLimit;
export const currentLocationLimit = () => requestDatabase.getStore()?.locationLimit;
export const withTradingDatabase = <T>(trading: typeof db, organizationCode: string, work: () => T, staffLimit?: number, locationLimit?: number, vendor?: VendorIdentity) =>
  requestDatabase.run({ db: trading, organizationCode, ...(vendor ? { vendor } : {}), ...(staffLimit === undefined ? {} : { staffLimit }),
    ...(locationLimit === undefined ? {} : { locationLimit }) }, work);

export async function initializeTradingDatabase(logger?: DatabaseLogger) {
  const managed = process.env.BIZLY_DATABASE_MODE === "registry";
  if (!managed) return { managed, results: [], close: () => client.end({ timeout: 5 }) };

  const manager = manageOrganizationDatabases(undefined, logger);
  try {
    const results = await manager.warm();
    organizationDatabases = manager;
    return { managed, results, close: async () => {
      organizationDatabases = undefined;
      await manager.close();
    } };
  } catch (error) {
    await manager.close().catch(() => {});
    throw error;
  }
}
