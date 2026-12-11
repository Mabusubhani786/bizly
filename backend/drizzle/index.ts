import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as coreSchema from "./schema.ts";
import * as workflowSchema from "./workflow-schema.ts";
import { databaseName, PARENT_DATABASE } from "../src/db/database-address.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl || databaseUrl.includes("[YOUR-PASSWORD]")) {
  throw new Error("Set DATABASE_URL to the Supabase transaction pooler URI in backend/.env.");
}
if (databaseName(databaseUrl) === PARENT_DATABASE) {
  throw new Error("DATABASE_URL must point to the trading database. The bizly parent database has a separate schema.");
}

export const client = postgres(databaseUrl, { prepare: false });
export const db = drizzle(client, { schema: { ...coreSchema, ...workflowSchema } });
