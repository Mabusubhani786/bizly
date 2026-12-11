import "dotenv/config";
import { defineConfig } from "drizzle-kit";
import { databaseName, PARENT_DATABASE } from "./src/db/database-address.ts";

const migrationUrl = process.env.DATABASE_MIGRATION_URL?.trim();
if (migrationUrl && databaseName(migrationUrl) === PARENT_DATABASE) {
  throw new Error("The trading migrations do not belong in the bizly parent database.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: ["./drizzle/schema.ts", "./drizzle/workflow-schema.ts"],
  out: "./drizzle/migrations",
  ...(migrationUrl ? { dbCredentials: { url: migrationUrl } } : {}),
});
