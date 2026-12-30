import { defineConfig } from "drizzle-kit";

const migrationUrl = process.env.DATABASE_MIGRATION_URL?.trim();

export default defineConfig({
  dialect: "postgresql",
  schema: "./drizzle/parent/schema.ts",
  out: "./drizzle/parent/migrations",
  ...(migrationUrl ? { dbCredentials: { url: migrationUrl } } : {}),
});
