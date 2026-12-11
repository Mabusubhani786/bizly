import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import * as coreSchema from "../../drizzle/schema.ts";
import * as workflowSchema from "../../drizzle/workflow-schema.ts";
import { DatabaseSetupError, databaseName, PARENT_DATABASE } from "./database-address.ts";

export const tradingSchema = { ...coreSchema, ...workflowSchema };

export function connectParent(connectionString: string) {
  if (databaseName(connectionString) !== PARENT_DATABASE) {
    throw new DatabaseSetupError("The parent connection must target bizly.");
  }
  const client = postgres(connectionString, { max: 4, prepare: false, connect_timeout: 10 });
  return { db: drizzle(client, { schema: parentSchema }), close: () => client.end({ timeout: 5 }) };
}

export type ParentDb = ReturnType<typeof connectParent>["db"];
type Vendor = typeof parentSchema.vendors.$inferSelect;
export type TradingDb = ReturnType<typeof tradingDatabase>;
export type TradingTransaction = Parameters<Parameters<TradingDb["transaction"]>[0]>[0];
type ConnectionForVendor = (vendor: Readonly<Pick<Vendor, "uuid" | "database_name" | "runtime_role">>) => Promise<string>;

function tradingDatabase(client: ReturnType<typeof postgres>) {
  return drizzle(client, { schema: tradingSchema });
}

/** Resolve the database through the parent directory, then verify the actual connected role and database. */
export async function withVendorDatabase<T>(
  parent: Pick<ParentDb, "select">, vendorUuid: string, credentials: ConnectionForVendor,
  run: (db: TradingDb, vendor: Vendor) => Promise<T>,
) {
  const [vendor] = await parent.select().from(parentSchema.vendors).where(and(
    eq(parentSchema.vendors.uuid, vendorUuid), eq(parentSchema.vendors.database_status, "ready"),
  ));
  if (!vendor || vendor.status === "purged") throw new DatabaseSetupError("Vendor database is unavailable.");

  const endpoint = await credentials({
    uuid: vendor.uuid, database_name: vendor.database_name, runtime_role: vendor.runtime_role,
  });
  if (databaseName(endpoint) !== vendor.database_name) throw new DatabaseSetupError("Unexpected vendor database target.");
  const client = postgres(endpoint, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    const [identity] = await client<{ database_name: string; role_name: string }[]>`
      select current_database() as database_name, current_user as role_name
    `;
    if (identity?.database_name !== vendor.database_name || identity.role_name !== vendor.runtime_role) {
      throw new DatabaseSetupError("Unexpected vendor database connection identity.");
    }
    return await run(tradingDatabase(client), vendor);
  } finally {
    await client.end({ timeout: 5 });
  }
}
