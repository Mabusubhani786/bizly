import { readFile } from "node:fs/promises";
import { getTableColumns, getTableName, is, Table } from "drizzle-orm";
import type { Sql } from "postgres";

export async function applyColumnLayout(client: Sql, schema: Record<string, unknown>) {
  const layout = Object.fromEntries(Object.values(schema).filter((value) => is(value, Table))
    .map((table) => [getTableName(table), Object.values(getTableColumns(table)).map((column) => column.name)]));
  const ddl = await readFile(new URL("../../drizzle/reorder-columns.sql", import.meta.url), "utf8");
  await client.begin(async (tx) => {
    await tx`set local search_path to pg_catalog`;
    await tx`set local lock_timeout = '5s'`;
    await tx`set local row_security = off`;
    await tx`select set_config('bizly.column_layout', ${JSON.stringify(layout)}, true)`;
    await tx.unsafe(ddl);
  });
}
