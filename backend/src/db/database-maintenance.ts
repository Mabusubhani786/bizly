import "dotenv/config";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { and, eq, getTableName, is, isNotNull, sql, Table } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import * as tradingSchema from "../../drizzle/schema.ts";
import * as workflowSchema from "../../drizzle/workflow-schema.ts";
import { legacyTradingTables } from "../../drizzle/legacy-table-names.ts";
import { ClusterConnections, DatabaseSetupError, isManagedDatabaseName, PARENT_DATABASE, withClusterLock } from "./database-address.ts";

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
const operationalTables = [
  tradingSchema.orders, tradingSchema.stockLedger, tradingSchema.auditEvents, tradingSchema.notifications, tradingSchema.counters,
  workflowSchema.workspaceSnapshots, workflowSchema.devices, workflowSchema.deviceUsers, workflowSchema.syncReceipts,
  workflowSchema.reconciliationExceptions, workflowSchema.stockMovements, workflowSchema.stockBalances, workflowSchema.receiptOrders,
  workflowSchema.cashSessions, workflowSchema.paymentRecords, workflowSchema.reversals, workflowSchema.cashMovements,
  workflowSchema.dailySales, workflowSchema.notificationOutbox, workflowSchema.realtimeOutbox, workflowSchema.importBatches,
  workflowSchema.importRows,
].map(getTableName);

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

async function truncateTables(db: Catalog, tables: string[]) {
  if (!tables.length) return;
  const targets = tables.map(name => sql`only public.${sql.identifier(name)}`);
  await db.execute(sql`truncate table ${sql.join(targets, sql`, `)} restart identity restrict`);
}

async function editDefaultDatabase(connections: ClusterConnections, action: "inspect" | "inspect-clear" | "clear" | "drop") {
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
      const clearing = action === "clear" || action === "inspect-clear";
      if (!verified && clearing) {
        throw new DatabaseSetupError("The default database does not contain the expected Bizly trading schema.");
      }
      const layout = clearing ? operationalTables.map(name => current ? name : tradingLegacyNames.get(name) ?? name)
        : current ? tradingTables : legacyTradingNames;
      const targets = verified ? layout.filter((name) => found.has(name)) : [];
      if (action === "inspect" || action === "inspect-clear") return targets;
      await tx.execute(sql`set local lock_timeout = '5s'`);
      if (action === "clear") {
        await truncateTables(tx, targets);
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

async function clearVendorData(connections: ClusterConnections, vendor: Organization) {
  const client = connections.connect(vendor.database);
  try {
    await drizzle(client).transaction(async (tx) => {
      await tx.execute(sql`set local lock_timeout = '5s'`);
      const [profile] = await tx.select({ code: tradingSchema.business.organization_code }).from(tradingSchema.business)
        .where(eq(tradingSchema.business.business_key, "business"));
      if (!profile || profile.code !== vendor.code) throw new DatabaseSetupError("The vendor database organization does not match the registry.");
      await truncateTables(tx, operationalTables);
    });
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function clearParentHistory(connections: ClusterConnections, database?: string) {
  const { vendors, platformAuditEvents, vendorLifecycleEvents, vendorDeletionRequests } = parentSchema;
  const client = connections.connect(PARENT_DATABASE);
  try {
    await drizzle(client).transaction(async tx => {
      await tx.execute(sql`set local lock_timeout = '5s'`);
      const [vendor] = database ? await tx.select({ id: vendors.id, uuid: vendors.uuid }).from(vendors)
        .where(eq(vendors.database_name, database)).for("update") : [];
      if (database && !vendor) throw new DatabaseSetupError("The vendor no longer exists in the parent registry.");
      await tx.delete(platformAuditEvents).where(vendor ? eq(platformAuditEvents.vendor_uuid, vendor.uuid) : undefined);
      await tx.delete(vendorLifecycleEvents).where(vendor ? eq(vendorLifecycleEvents.vendor_id, vendor.id) : undefined);
      await tx.delete(vendorDeletionRequests).where(and(isNotNull(vendorDeletionRequests.resolved_at),
        vendor ? eq(vendorDeletionRequests.vendor_id, vendor.id) : undefined));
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
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { help: { type: "boolean" } } });
  if (values.help) {
    console.log("npm run db:drop -- [database, organization code, or all]\nnpm run db:clear -- [database, organization code, or all]");
    return;
  }
  if (action !== "drop" && action !== "clear") throw new DatabaseSetupError("Unknown database maintenance command.");
  if (positionals.length > 1) throw new DatabaseSetupError("Choose exactly one maintenance target.");

  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const lines = input[Symbol.asyncIterator]();
  async function ask(prompt: string) {
    process.stdout.write(prompt);
    return (await lines.next()).value?.trim();
  }

  try {
    const name = positionals[0] ?? await ask("Database name, organization code, or all: ");
    if (!name) return;
    const all = name === "all";
    const legacyClear = action === "clear" && name === "postgres";
    if (!all && !legacyClear && !isManagedDatabaseName(name)) {
      throw new DatabaseSetupError("Choose a Bizly-managed database or organization code.");
    }
    const connections = ClusterConnections.fromEnv(process.env);
    async function confirm() {
      const phrase = action + " " + name;
      const answer = await ask('Type "' + phrase + '" to continue: ');
      if (!answer) return false;
      if (answer !== phrase) throw new DatabaseSetupError("Confirmation did not match. No changes made.");
      return true;
    }

    await withClusterLock(connections, null, async (cluster) => {
      if (legacyClear) {
        const tables = await editDefaultDatabase(connections, "inspect-clear");
        console.log("Preview clear on " + connections.address + "/postgres");
        for (const table of tables) console.log("  public." + table);
        if (!await confirm()) return;
        await editDefaultDatabase(connections, "clear");
        console.log("Cleared Bizly application data in postgres.");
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
      const directory = parent?.owned ? await readOrganizationDirectory(connections) : [];
      const organization = directory.find(entry => entry.code === name);
      if (!all && organization && organization.database !== name && databases.some(database => database.name === name)) {
        throw new DatabaseSetupError("That name matches both a database and an organization. Choose an unambiguous target.");
      }
      const targetName = all ? undefined : organization?.database ?? name;
      if (organization && !all && (targetName === PARENT_DATABASE || !isManagedDatabaseName(organization.database))) {
        throw new DatabaseSetupError("The organization registry does not point to a managed vendor database.");
      }
      const targets = all ? marked : databases.filter((database) => database.name === targetName);
      if (targets.some((database) => !database.owned || !isMarked(database))) {
        throw new DatabaseSetupError("Each target must be marked and owned by the current Bizly provisioning role.");
      }
      if (action === "drop" && targetName === PARENT_DATABASE && marked.some((database) => database.name !== PARENT_DATABASE)) {
        throw new DatabaseSetupError("Remove the managed vendor databases before dropping bizly.");
      }
      if (!all && !targets.length) {
        if (action === "clear") throw new DatabaseSetupError("The target database does not exist.");
        console.log(targetName + " is not present on " + connections.address + ".");
        return;
      }
      const organizations = new Map(directory.map((entry) => [entry.database, entry]));
      if (action === "clear" && (!parent?.owned || targets.some(database =>
        database.name !== PARENT_DATABASE && !organizations.get(database.name)?.code))) {
        throw new DatabaseSetupError("Clearing data requires an owned parent and a registry entry for each target vendor.");
      }
      console.log("Preview " + action + " on " + connections.address);
      if (targets.length) {
        console.table(targets.map(({ name: database }) => ({
          "Organization code": organizations.get(database)?.code ?? "",
          "Business": organizations.get(database)?.business ?? (database === PARENT_DATABASE ? "Parent" : ""),
          "Database name": database,
        })));
      }
      if (action === "drop" && targets.length) console.log("  Dropping will attempt to disconnect clients from these databases.");
      if (action === "clear") {
        console.log("  Parent: clear audit and lifecycle history and resolved deletion requests for the selected scope.");
        if (targetName !== PARENT_DATABASE) console.log("  Vendors: clear orders, stock, cash, device registrations, and other operational records.");
        console.log("  Keep the vendor, plan, business, accounts, billing and catalog records.");
      }
      if (action === "drop" && all) {
        const legacyTables = await editDefaultDatabase(connections, "inspect");
        for (const table of legacyTables) console.log("  postgres.public." + table);
        if (!targets.length && !legacyTables.length) console.log("No matching Bizly databases or legacy tables.");
        console.log("  PostgREST schema cache reload");
      }
      if (!await confirm()) return;

      if (action === "clear") {
        const active = await cluster<{ name: string }[]>`
          select distinct datname as name from pg_catalog.pg_stat_activity
          where datname = any(${[...new Set([PARENT_DATABASE, ...targets.map(database => database.name)])]})
            and backend_type = 'client backend' and state is distinct from 'idle'
          order by name
        `;
        if (active.length) {
          throw new DatabaseSetupError("Disconnect clients from: " + active.map((database) => database.name).join(", ") + ".");
        }
        for (const { name } of targets) {
          if (name === PARENT_DATABASE) continue;
          const vendor = organizations.get(name);
          if (!vendor) throw new DatabaseSetupError("Missing registry entry for " + name + ".");
          await clearVendorData(connections, vendor);
          console.log("Cleared operational data in " + name + ".");
        }
        await clearParentHistory(connections, targetName === PARENT_DATABASE ? undefined : targetName);
        console.log("Cleared matching history in " + PARENT_DATABASE + ".");
        return;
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
          await cluster`drop database ${cluster(database.name)} with (force)`;
        } catch (error) {
          const code = (error as { code?: unknown })?.code;
          const suffix = typeof code === "string" && /^[A-Z\d_]+$/.test(code) ? " (" + code + ")" : "";
          const hint = code === "42501" || code === "55006"
            ? " Close any remaining clients and retry. PostgreSQL must be able to terminate the blocking sessions." : "";
          throw new DatabaseSetupError("Failed to " + action + " " + database.name + suffix + "." + hint, { cause: error });
        }
        console.log("Dropped " + database.name + ".");
      }
    });
  } finally {
    input.close();
  }
}

main().catch((error) => {
  console.error(error instanceof DatabaseSetupError ? error.message : "Database maintenance failed. Check the provisioning connection and arguments.");
  process.exitCode = 1;
});
