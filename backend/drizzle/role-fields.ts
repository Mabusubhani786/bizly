import { sql } from "drizzle-orm";
import { integer, pgTable, text } from "drizzle-orm/pg-core";
import { auditFields } from "./record-fields.ts";
import { ROLE_DEFINITIONS } from "../src/modules/role.definitions.ts";

export const roles = pgTable("role", {
  id: integer().primaryKey().generatedByDefaultAsIdentity({ startWith: 4 }),
  role_code: text().notNull().unique(),
  role_name: text().notNull(),
  ...auditFields(),
}).enableRLS();

export const roleRows = (scope: "platform" | "tenant") => ROLE_DEFINITIONS
  .filter(role => role.scope === scope)
  .map(role => ({ id: role.role_id, role_code: role.role_code, role_name: role.role_name }));

export function roleFields() {
  // The canonical role definitions contain static, application-owned SQL literals.
  const quote = (value: string) => sql.raw("'" + value.replaceAll("'", "''") + "'");
  const cases = (field: "role_id" | "role_name") => sql.join(ROLE_DEFINITIONS.map((role) =>
    sql`when ${quote(role.role_code)} then ${typeof role[field] === "number" ? sql.raw(String(role[field])) : quote(String(role[field]))}`,
  ), sql` `);
  const code = sql.identifier("role_code");
  return {
    role_id: integer().generatedAlwaysAs(sql`case ${code} ${cases("role_id")} end`).notNull().references(() => roles.id),
    role_name: text().generatedAlwaysAs(sql`case ${code} ${cases("role_name")} end`).notNull(),
  };
}
