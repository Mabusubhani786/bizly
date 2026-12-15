import "dotenv/config";
import { parseArgs } from "node:util";
import { getTableName, is, sql, Table } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import * as tradingSchema from "../../drizzle/schema.ts";
import * as workflowSchema from "../../drizzle/workflow-schema.ts";
import { legacyParentTables, legacyTradingTables } from "../../drizzle/legacy-table-names.ts";
import { ClusterConnections, DatabaseSetupError, isManagedDatabaseName, PARENT_DATABASE, validateVendorCode, withClusterLock } from "./database-address.ts";

type Database = { name: string; owned: boolean; marker: string | null };
type Organization = { code: string; business: string; database: string };
type Catalog = Pick<ReturnType<typeof drizzle>, "execute">;
const tradingTables = Object.values({ ...tradingSchema, ...workflowSchema }).filter((value) => is(value, Table)).map(getTableName);
const roleTable = getTableName(tradingSchema.roles);
const coreTables = Object.values(tradingSchema).filter((value) => is(value, Table)).map(getTableName)
  .filter((name) => name !== roleTable);
const tradingLegacyNames = new Map<string, string>(
  Object.entries(legacyTradingTables).map(([legacy, current]) => [current, legacy]),
);
const legacyTradingNames = tradingTables.filter((name) => name !== roleTable).map((name) => tradingLegacyNames.get(name) ?? name);
const legacyCoreNames = coreTables.map((name) => tradingLegacyNames.get(name) ?? name);

function isMarked(database: Database) {
  return isManagedDatabaseName(database.name) && database.marker === "bizly-managed:" + database.name;
}

async function findTables(db: Catalog, names: string[]) {
  return db.execute<{ name: string }>(sql`
    select c.relname as name
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and c.relname in (${sql.join(names.map((table) => sql`${table}`), sql`, `)})
    order by c.relname
  `);
}

async function editDefaultDatabase(connections: ClusterConnections, action: "inspect" | "clear" | "drop") {
  const client = connections.connect("postgres");
  try {
    return await drizzle(client).transaction(async (tx) => {
      const tables = await findTables(tx, [...new Set([...tradingTables, ...legacyTradingNames])]);
      const found = new Set(tables.map((table) => table.name));
      const current = coreTables.every((table) => found.has(table));
      const legacy = legacyCoreNames.every((table) => found.has(table));
      const orderTable = current ? "order" : "orders";
      const userTable = current ? "user" : "users";
      const [signature] = await tx.execute<{ matches: number }>(sql`
        select count(*)::int as matches from information_schema.columns
        where table_schema = 'public' and (table_name, column_name) in (
          ('business', 'locations'), ('business', ${legacy ? 'payment_methods' : 'business_key'}),
          (${orderTable}, 'bill_code'), (${userTable}, 'role_code')
        )
      `);
      const verified = signature?.matches === 4 && current !== legacy;
      if (!verified && action === "clear") {
        throw new DatabaseSetupError("The default database does not contain the expected Bizly trading schema.");
      }
      const layout = current ? tradingTables : legacyTradingNames;
      const targets = verified ? layout.filter((name) => found.has(name)) : [];
      if (action === "inspect") return targets;
      await tx.execute(sql`set local lock_timeout = '5s'`);
      if (action === "clear") {
        await tx.execute(sql`truncate table ${sql.join(targets.map((name) => sql`only public.${sql.identifier(name)}`), sql`, `)} restart identity restrict`);
      } else {
        if (targets.length) {
          await tx.execute(sql`drop table ${sql.join(targets.map((name) => sql`public.${sql.identifier(name)}`), sql`, `)} restrict`);
        }
        await tx.execute(sql`notify pgrst, 'reload schema'`);
      }
      return targets;
    });
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function clearDatabase(connections: ClusterConnections, name: string) {
  const client = connections.connect(name);
  try {
    const names = name === PARENT_DATABASE
      ? [...Object.values(parentSchema).filter((value) => is(value, Table)).map(getTableName), ...Object.keys(legacyParentTables), "platform_admins"]
      : [...new Set([...tradingTables, ...legacyTradingNames])];
    await drizzle(client).transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout = '5s'`);
      const tables = await findTables(tx, names);
      if (!tables.length) throw new DatabaseSetupError("No Bizly application tables exist in " + name + ".");
      const targets = tables.map((table) => sql`only public.${sql.identifier(table.name)}`);
      await tx.execute(sql`truncate table ${sql.join(targets, sql`, `)} restart identity restrict`);
    });
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function readOrganizationDirectory(connections: ClusterConnections) {
  const client = connections.connect(PARENT_DATABASE);
  try {
    const [registry] = await client<{ name: string | null }[]>`
      select case when to_regclass('public.vendor') is not null then 'vendor'
        when to_regclass('public.vendors') is not null then 'vendors' end as name
    `;
    if (!registry?.name) return [];
    return await client<Organization[]>`
      select coalesce(to_jsonb(v)->>'organization_code', to_jsonb(v)->>'code') as code,
        v.business_name as business,
        coalesce(to_jsonb(v)->>'vendor_name', to_jsonb(v)->>'database_name') as database
      from public.${client(registry.name)} v
    `;
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function disableVendorRouting(connections: ClusterConnections, name: string) {
  const client = connections.connect(PARENT_DATABASE);
  try {
    const [registry] = await client<{ name: string | null }[]>`
      select case when to_regclass('public.vendor') is not null then 'vendor'
        when to_regclass('public.vendors') is not null then 'vendors' end as name
    `;
    if (!registry?.name) return;
    await client`
      update public.${client(registry.name)} v set database_status = 'failed', updated_by = 'system', updated_time = now()
      where coalesce(to_jsonb(v)->>'vendor_name', to_jsonb(v)->>'database_name') = ${name}
    `;
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function main() {
  const [action, ...args] = process.argv.slice(2);
  const { values } = parseArgs({
    args,
    options: {
      database: { type: "string" }, organization: { type: "string" }, confirm: { type: "string" },
      force: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log("db:drop -- (--database <name> | --organization <code>) [--confirm <name-or-code>] [--force]\ndb:clear -- (--database <name> | --organization <code>) [--confirm <name-or-code>]\ndb:drop:all -- [--confirm all] [--force]\nOmit --confirm to preview. --force lets PostgreSQL disconnect sessions from the target databases.");
    return;
  }
  if (action !== "drop" && action !== "drop-all" && action !== "clear") {
    throw new DatabaseSetupError("Unknown database maintenance command.");
  }
  if (action === "clear" && values.force) throw new DatabaseSetupError("--force is only available for database drops.");

  const name = values.database;
  const organizationCode = values.organization === undefined ? undefined : validateVendorCode(values.organization);
  const all = action === "drop-all";
  const legacyClear = action === "clear" && name === "postgres";
  if (all && (name !== undefined || organizationCode !== undefined)) {
    throw new DatabaseSetupError("Drop-all does not take --database or --organization.");
  }
  if (!all && (name === undefined) === (organizationCode === undefined)) {
    throw new DatabaseSetupError("Specify one target with --database or --organization.");
  }
  if (name !== undefined && !legacyClear && !isManagedDatabaseName(name)) {
    throw new DatabaseSetupError("Set --database to an exact Bizly-managed name, or use db:clear with postgres.");
  }
  const confirmation = all ? "all" : organizationCode ?? name!;
  if (values.confirm !== undefined && values.confirm !== confirmation) {
    throw new DatabaseSetupError("Confirmation must match " + confirmation + ".");
  }
  const connections = ClusterConnections.fromEnv(process.env);

  await withClusterLock(connections, null, async (cluster) => {
    if (legacyClear) {
      const tables = await editDefaultDatabase(connections, values.confirm ? "clear" : "inspect");
      if (values.confirm) {
        console.log("Cleared Bizly application data in postgres.");
      } else {
        if (!tables.length) throw new DatabaseSetupError("The default database does not contain the expected Bizly trading schema.");
        console.log("Preview clear on " + connections.address + "/postgres");
        for (const table of tables) console.log("  public." + table);
      }
      return;
    }
    const databases = await cluster<Database[]>`
      select datname as name, pg_catalog.pg_get_userbyid(datdba) = current_user as owned,
        shobj_description(oid, 'pg_database') as marker
      from pg_catalog.pg_database
      order by (datname = ${PARENT_DATABASE}), datname
    `;
    const marked = databases.filter(isMarked);
    const parent = marked.find((database) => database.name === PARENT_DATABASE);
    if (organizationCode && !parent?.owned) {
      throw new DatabaseSetupError("The current role must own the managed bizly parent to resolve an organization code.");
    }
    const directory = parent?.owned && (organizationCode || !values.confirm)
      ? await readOrganizationDirectory(connections) : [];
    const organization = directory.find((entry) => entry.code === organizationCode);
    if (organizationCode && !organization) throw new DatabaseSetupError("No registered organization has code " + organizationCode + ".");
    if (organization && (organization.database === PARENT_DATABASE || !isManagedDatabaseName(organization.database))) {
      throw new DatabaseSetupError("The organization registry does not point to a managed vendor database.");
    }
    const targetName = organization?.database ?? name;
    const targets = all ? marked : databases.filter((database) => database.name === targetName);
    if (targets.some((database) => !database.owned || !isMarked(database))) {
      throw new DatabaseSetupError("Each target must be marked and owned by the current Bizly provisioning role.");
    }
    if (targetName === PARENT_DATABASE && marked.some((database) => database.name !== PARENT_DATABASE)) {
      throw new DatabaseSetupError("Remove the managed vendor databases before dropping or clearing bizly.");
    }
    if (!all && !targets.length) {
      if (action === "clear") throw new DatabaseSetupError("The target database does not exist.");
      console.log(targetName + " is not present on " + connections.address + ".");
      return;
    }
    console.log((values.confirm ? "Executing " : "Preview ") + action + " on " + connections.address);
    if (targets.length) {
      const organizations = new Map(directory.map((entry) => [entry.database, entry]));
      console.table(targets.map(({ name: database }) => ({
        "Organization code": organizations.get(database)?.code ?? "",
        "Business": organizations.get(database)?.business ?? (database === PARENT_DATABASE ? "Parent" : ""),
        "Database name": database,
      })));
    }
    if (values.force && targets.length) console.log("  Force drop may disconnect sessions on the listed databases.");
    if (all) {
      const legacyTables = await editDefaultDatabase(connections, "inspect");
      for (const table of legacyTables) console.log("  postgres.public." + table);
      if (!targets.length && !legacyTables.length) console.log("No matching Bizly databases or legacy tables.");
      console.log("  PostgREST schema cache reload");
    }
    if (!values.confirm) return;

    if (!values.force) {
      const active = await cluster<{ name: string }[]>`
        select distinct datname as name from pg_catalog.pg_stat_activity
        where datname = any(${targets.map((database) => database.name)})
        order by name
      `;
      if (active.length) {
        const next = action === "clear" ? "." : ", or retry the drop with --force.";
        throw new DatabaseSetupError("Disconnect clients from: " + active.map((database) => database.name).join(", ") + next);
      }
    }
    if (all) {
      try {
        const dropped = await editDefaultDatabase(connections, "drop");
        if (dropped.length) console.log("Dropped " + dropped.length + " legacy Bizly tables in postgres.");
        console.log("Sent PostgREST schema cache reload.");
      } catch (error) {
        throw new DatabaseSetupError("Could not drop the legacy Bizly tables or reload the schema cache. Check for dependent objects, locks, and permissions.", { cause: error });
      }
    }
    for (const database of targets) {
      try {
        if (database.name !== PARENT_DATABASE && parent?.owned) {
          await disableVendorRouting(connections, database.name);
        }
        if (action === "clear") await clearDatabase(connections, database.name);
        else if (values.force) await cluster`drop database ${cluster(database.name)} with (force)`;
        else await cluster`drop database ${cluster(database.name)}`;
      } catch (error) {
        const code = (error as { code?: unknown })?.code;
        const suffix = typeof code === "string" && /^[A-Z\d_]+$/.test(code) ? " (" + code + ")" : "";
        const hint = values.force && (code === "42501" || code === "55006")
          ? " Close any remaining clients and retry. PostgreSQL must be able to terminate the blocking sessions." : "";
        throw new DatabaseSetupError("Failed to " + action + " " + database.name + suffix + "." + hint, { cause: error });
      }
      console.log((action === "clear" ? "Cleared " : "Dropped ") + database.name + ".");
    }
  });
}

main().catch((error) => {
  console.error(error instanceof DatabaseSetupError ? error.message : "Database maintenance failed. Check the provisioning connection and arguments.");
  process.exitCode = 1;
});
