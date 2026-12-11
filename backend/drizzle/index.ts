import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl || databaseUrl.includes("[YOUR-PASSWORD]")) {
  throw new Error("Set DATABASE_URL to the Supabase transaction pooler URI in backend/.env.");
}

export const client = postgres(databaseUrl, { prepare: false });
export const db = drizzle(client, { schema });
