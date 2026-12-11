import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./drizzle/parent/schema.ts",
  out: "./drizzle/parent/migrations",
});
