import { sql } from "drizzle-orm";
import { db } from "../../drizzle/index.ts";

export const healthCheckHandler = async () => {
  const tables = await db.execute<{ name: string; type: string }>(sql`
    select table_name as name, 'table' as type
    from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
    order by table_name
  `);
  return {
    health: "ok",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    tableCount: tables.length,
    tables: Array.from(tables),
  };
};

export default { healthCheckHandler };
