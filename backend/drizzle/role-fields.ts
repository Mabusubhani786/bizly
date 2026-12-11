import { sql } from "drizzle-orm";
import { integer, text } from "drizzle-orm/pg-core";
import { ROLE_DEFINITIONS } from "../src/modules/role.definitions.ts";

export function roleFields() {
  // The canonical role definitions contain static, application-owned SQL literals.
  const quote = (value: string) => sql.raw("'" + value.replaceAll("'", "''") + "'");
  const cases = (field: "role_id" | "role_name") => sql.join(ROLE_DEFINITIONS.map((role) =>
    sql`when ${quote(role.role_code)} then ${typeof role[field] === "number" ? sql.raw(String(role[field])) : quote(String(role[field]))}`,
  ), sql` `);
  const code = sql.identifier("role_code");
  return {
    role_id: integer().generatedAlwaysAs(sql`case ${code} ${cases("role_id")} end`).notNull(),
    role_name: text().generatedAlwaysAs(sql`case ${code} ${cases("role_name")} end`).notNull(),
  };
}
