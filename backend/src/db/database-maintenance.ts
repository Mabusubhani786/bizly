import "dotenv/config";
import { parseArgs } from "node:util";
import { eq, getTableName, is, sql, Table } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import * as tradingSchema from "../../drizzle/schema.ts";
import * as workflowSchema from "../../drizzle/workflow-schema.ts";
import { ClusterConnections, DatabaseSetupError, isManagedDatabaseName, PARENT_DATABASE, withClusterLock } from "./database-address.ts";

type Database = { name: string; owned: boolean; marker: string | null };

function isMarked(database: Database) {
  return isManagedDatabaseName(database.name) && database.marker === "bizly-managed:" + database.name;
}

async function clearDatabase(connections: ClusterConnections, name: string) {
  const client = connections.connect(name);
  try {
    const schema = name === PARENT_DATABASE ? parentSchema : { ...tradingSchema, ...workflowSchema };
    const names = Object.values(schema).filter((value) => is(value, Table)).map(getTableName);
    await drizzle(client).transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout = '5s'`);
      const tables = await tx.execute<{ name: string }>(sql`
        select c.relname as name
        from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p')
          and c.relname in (${sql.join(names.map((table) => sql`${table}`), sql`, `)})
        order by c.relname
      `);
      if (!tables.length) throw new DatabaseSetupError("No Bizly application tables exist in " + name + ".");
      const targets = tables.map((table) => sql`only public.${sql.identifier(table.name)}`);
      await tx.execute(sql`truncate table ${sql.join(targets, sql`, `)} restart identity restrict`);
    });
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function disableVendorRouting(connections: ClusterConnections, name: string) {
  const client = connections.connect(PARENT_DATABASE);
  try {
    const [registry] = await client<{ present: boolean }[]>`
      select to_regclass('public.vendors') is not null as present
    `;
    if (!registry?.present) return;
    const { vendors } = parentSchema;
    await drizzle(client).update(vendors).set({ database_status: "failed", updated_by: "system" })
      .where(eq(vendors.database_name, name));
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  const { values } = parseArgs({
    args,
    options: { database: { type: "string" }, confirm: { type: "string" }, help: { type: "boolean" } },
  });
  if (values.help) {
    console.log("db:drop or db:clear -- --database <database> [--confirm <database>]\ndb:drop:all -- [--confirm all]\nOmit --confirm to preview.");
    return;
  }
  if (action !== "drop" && action !== "drop-all" && action !== "clear") {
    throw new DatabaseSetupError("Unknown database maintenance command.");
  }

  const name = values.database;
  const all = action === "drop-all";
  if (all ? name !== undefined : !name || !isManagedDatabaseName(name)) {
    throw new DatabaseSetupError(all ? "Drop-all does not take --database." : "Set --database to an exact Bizly-managed database name.");
  }
  const confirmation = all ? "all" : name!;
  if (values.confirm !== undefined && values.confirm !== confirmation) {
    throw new DatabaseSetupError("Confirmation must match " + confirmation + ".");
  }
  const endpoint = process.env.DATABASE_CLUSTER_URL?.trim();
  if (!endpoint) throw new DatabaseSetupError("Set DATABASE_CLUSTER_URL to the provisioning connection.");
  const connections = new ClusterConnections(endpoint);

  await withClusterLock(connections, null, async (cluster) => {
    const databases = await cluster<Database[]>`
      select datname as name, pg_catalog.pg_get_userbyid(datdba) = current_user as owned,
        shobj_description(oid, 'pg_database') as marker
      from pg_catalog.pg_database
      where datname = ${PARENT_DATABASE} or datname like 'bizly_vendor_%'
      order by (datname = ${PARENT_DATABASE}), datname
    `;
    const marked = databases.filter(isMarked);
    const parent = marked.find((database) => database.name === PARENT_DATABASE);
    const targets = all ? marked : databases.filter((database) => database.name === name);
    if (targets.some((database) => !database.owned || !isMarked(database))) {
      throw new DatabaseSetupError("Each target must be marked and owned by the current Bizly provisioning role.");
    }
    if (name === PARENT_DATABASE && marked.some((database) => database.name !== PARENT_DATABASE)) {
      throw new DatabaseSetupError("Remove the managed vendor databases before dropping or clearing bizly.");
    }
    if (!targets.length) {
      if (action === "clear") throw new DatabaseSetupError("The target database does not exist.");
      console.log("No matching Bizly databases on " + connections.address + ".");
      return;
    }
    console.log((values.confirm ? "Executing " : "Preview ") + action + " on " + connections.address);
    for (const database of targets) console.log("  " + database.name);
    if (!values.confirm) return;

    const active = await cluster<{ name: string }[]>`
      select distinct datname as name from pg_catalog.pg_stat_activity
      where datname = any(${targets.map((database) => database.name)})
    `;
    if (active.length) {
      throw new DatabaseSetupError("Disconnect clients from: " + active.map((database) => database.name).join(", ") + ".");
    }
    for (const database of targets) {
      try {
        if (database.name !== PARENT_DATABASE && parent?.owned) {
          await disableVendorRouting(connections, database.name);
        }
        if (action === "clear") await clearDatabase(connections, database.name);
        else await cluster`drop database ${cluster(database.name)}`;
      } catch (error) {
        const code = (error as { code?: unknown })?.code;
        const suffix = typeof code === "string" && /^[A-Z\d_]+$/.test(code) ? " (" + code + ")" : "";
        throw new DatabaseSetupError("Failed to " + action + " " + database.name + suffix + ".", { cause: error });
      }
      console.log((action === "clear" ? "Cleared " : "Dropped ") + database.name + ".");
    }
  });
}

main().catch((error) => {
  console.error(error instanceof DatabaseSetupError ? error.message : "Database maintenance failed. Check the provisioning connection and arguments.");
  process.exitCode = 1;
});
