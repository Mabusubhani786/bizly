import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import * as coreSchema from "../../drizzle/schema.ts";
import * as workflowSchema from "../../drizzle/workflow-schema.ts";
import { connectionUrlForLog, DatabaseSetupError, databaseName, PARENT_DATABASE, validateVendorCode } from "./database-address.ts";

export const tradingSchema = { ...coreSchema, ...workflowSchema };

export function connectParent(connectionString: string) {
  if (databaseName(connectionString) !== PARENT_DATABASE) {
    throw new DatabaseSetupError("The parent connection must target bizly.");
  }
  const client = postgres(connectionString, { max: 4, prepare: false, connect_timeout: 10 });
  return { db: drizzle(client, { schema: parentSchema }), close: () => client.end({ timeout: 5 }) };
}

export type ParentDb = ReturnType<typeof connectParent>["db"];
export type ParentQueries = Pick<ParentDb, "select" | "insert" | "update" | "transaction">;
type Vendor = typeof parentSchema.vendors.$inferSelect;
export type TradingDb = ReturnType<typeof tradingDatabase>;
export type TradingTransaction = Parameters<Parameters<TradingDb["transaction"]>[0]>[0];
type ConnectionForVendor = (vendor: Readonly<Pick<Vendor, "uuid" | "database_name" | "runtime_role">>, parent?: Pick<ParentDb, "select">) => Promise<string>;

function tradingDatabase(client: ReturnType<typeof postgres>) {
  return drizzle(client, { schema: tradingSchema });
}

/** Resolve the target through the parent registry and verify the trading connection before returning it. */
export async function openVendorDatabase(
  parent: Pick<ParentDb, "select">, target: string | { organizationCode: string }, credentials: ConnectionForVendor,
) {
  const { vendors } = parentSchema;
  const selector = typeof target === "string" ? eq(vendors.uuid, target) :
    eq(vendors.organization_code, validateVendorCode(target.organizationCode));
  const [vendor] = await parent.select().from(vendors).where(and(selector, eq(vendors.database_status, "ready")));
  if (!vendor || vendor.status === "purged") throw new DatabaseSetupError("Vendor database is unavailable.");

  const endpoint = await credentials({
    uuid: vendor.uuid, database_name: vendor.database_name, runtime_role: vendor.runtime_role,
  }, parent);
  if (databaseName(endpoint) !== vendor.database_name) throw new DatabaseSetupError("Unexpected vendor database target.");
  const client = postgres(endpoint, { max: 1, prepare: false, connect_timeout: 10, idle_timeout: 30 });
  const close = () => client.end({ timeout: 5 });
  try {
    const [identity] = await client<{ database_name: string; role_name: string }[]>`
      select current_database() as database_name, current_user as role_name
    `;
    if (identity?.database_name !== vendor.database_name || identity.role_name !== vendor.runtime_role) {
      throw new DatabaseSetupError("Unexpected vendor database connection identity.");
    }
    const db = tradingDatabase(client);
    const [profile] = await db.select({ code: coreSchema.business.organization_code }).from(coreSchema.business)
      .where(eq(coreSchema.business.business_key, "business"));
    if (profile?.code !== vendor.organization_code) {
      throw new DatabaseSetupError("Unexpected vendor database organization.");
    }
    return { db, vendor, close, loggedConnectionUrl: connectionUrlForLog(endpoint) };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}

export async function withVendorDatabase<T>(
  parent: Pick<ParentDb, "select">, target: string | { organizationCode: string }, credentials: ConnectionForVendor,
  run: (db: TradingDb, vendor: Vendor) => Promise<T>,
) {
  const connection = await openVendorDatabase(parent, target, credentials);
  try {
    return await run(connection.db, connection.vendor);
  } finally {
    await connection.close();
  }
}
