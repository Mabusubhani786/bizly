import { randomUUID } from "node:crypto";
import { eq, getTableName, is, Table, sql as statement } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { ReservedSql } from "postgres";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import * as coreSchema from "../../drizzle/schema.ts";
import * as workflowSchema from "../../drizzle/workflow-schema.ts";
const tenantSchema = { ...coreSchema, ...workflowSchema };
import { hashPassword } from "../helper/password.helper.ts";
import {
  ClusterConnections, DatabaseSetupError, PARENT_DATABASE, vendorDatabaseName, vendorRuntimeRole,
} from "./database-address.ts";

const { platformAdmins, plans, vendors, vendorOwners } = parentSchema;
type Parent = ReturnType<typeof openParent>;
type Vendor = typeof vendors.$inferSelect;
type Plan = Pick<typeof plans.$inferInsert, "code" | "name" | "staff_limit" | "location_limit">;

export type VendorRegistration = Pick<
  typeof vendors.$inferInsert,
  "code" | "business_name" | "country" | "timezone" | "currency_code" | "currency_exponent"
> & {
  planCode: string;
  owner: Pick<typeof vendorOwners.$inferInsert, "email" | "name" | "phone">;
};

const parentMigrations = new URL("../../drizzle/parent/migrations/", import.meta.url);
const tenantMigrations = new URL("../../drizzle/migrations/", import.meta.url);

function openParent(connections: ClusterConnections) {
  const client = connections.connect(PARENT_DATABASE);
  return { client, db: drizzle(client, { schema: parentSchema }) };
}

async function withClusterLock<T>(connections: ClusterConnections, key: string, run: (sql: ReservedSql) => Promise<T>) {
  const client = connections.connect("postgres");
  try {
    const connection = await client.reserve();
    try {
      await connection`select pg_advisory_lock(hashtextextended(${key}, 0))`;
      return await run(connection);
    } finally {
      try {
        await connection`select pg_advisory_unlock(hashtextextended(${key}, 0))`;
      } finally {
        connection.release();
      }
    }
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function ensureDatabase(sql: ReservedSql, name: string) {
  const marker = "bizly-managed:" + name;
  const [database] = await sql<{ owned: boolean; marker: string | null }[]>`
    select pg_catalog.pg_get_userbyid(datdba) = current_user as owned,
      shobj_description(oid, 'pg_database') as marker
    from pg_catalog.pg_database where datname = ${name}
  `;
  if (!database) {
    await sql`create database ${sql(name)} with template template0 allow_connections false`;
    // COMMENT accepts a SQL literal. Restrict both possible database name formats.
    if (name !== PARENT_DATABASE && !/^bizly_vendor_[0-9a-f]{32}$/.test(name)) {
      throw new DatabaseSetupError("Invalid provisioning database name.");
    }
    const [comment] = await sql<{ command: string }[]>`
      select format('comment on database %I is %L', ${name}::text, ${marker}::text) as command
    `;
    await sql.unsafe(comment!.command);
  } else if (!database.owned || database.marker !== marker) {
    throw new DatabaseSetupError("The target database is not marked as managed by this Bizly provisioner.");
  }
  await sql`revoke connect, temporary on database ${sql(name)} from public`;
  await sql`alter database ${sql(name)} allow_connections true`;
}

export async function setupParent(connections: ClusterConnections, admin?: { email: string; password: string }) {
  await withClusterLock(connections, "bizly:parent", async (cluster) => {
    await ensureDatabase(cluster, PARENT_DATABASE);
    const { client, db } = openParent(connections);
    try {
      const [schema] = await client<{ unrelated: boolean }[]>`
        select exists (
          select 1 from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'
            and not (table_name = any(${Object.values(parentSchema).filter((value) => is(value, Table)).map(getTableName)}))
        ) as unrelated
      `;
      if (schema?.unrelated) throw new DatabaseSetupError("The bizly database contains unrelated application tables.");
      await migrate(db, { migrationsFolder: fileURLToPath(parentMigrations) });
      if (admin) {
        const [existing] = await db.select({ id: platformAdmins.id }).from(platformAdmins)
          .where(eq(platformAdmins.email, admin.email));
        if (!existing) {
          await db.insert(platformAdmins).values({
            email: admin.email, password_hash: await hashPassword(admin.password),
          }).onConflictDoNothing({ target: platformAdmins.email });
        }
      }
    } finally {
      await client.end({ timeout: 5 });
    }
  });
}

export async function createPlan(connections: ClusterConnections, plan: Plan) {
  const { client, db } = openParent(connections);
  try {
    const [created] = await db.insert(plans).values(plan).onConflictDoNothing({ target: plans.code }).returning();
    if (created) return created;
    const [existing] = await db.select().from(plans).where(eq(plans.code, plan.code));
    if (!existing || existing.name !== plan.name || existing.staff_limit !== plan.staff_limit ||
        existing.location_limit !== plan.location_limit) {
      throw new DatabaseSetupError("The plan code already has a different definition.");
    }
    return existing;
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function registerVendor(db: Parent["db"], input: VendorRegistration) {
  const { planCode, owner, ...details } = input;
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(vendors).where(eq(vendors.code, input.code));
    if (existing) {
      const [registered] = await tx.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, existing.id));
      const [plan] = await tx.select({ code: plans.code }).from(plans).where(eq(plans.id, existing.plan_id));
      if (!registered || registered.email !== owner.email || registered.name !== owner.name ||
          registered.phone !== owner.phone || plan?.code !== planCode ||
          Object.entries(details).some(([key, value]) => existing[key as keyof typeof details] !== value)) {
        throw new DatabaseSetupError("The vendor code is already registered with different details.");
      }
      if (existing.status !== "pending" && existing.status !== "active") {
        throw new DatabaseSetupError("A suspended or pending-deletion vendor cannot be provisioned.");
      }
      return { vendor: existing, owner: registered };
    }

    const [plan] = await tx.select().from(plans).where(eq(plans.code, planCode));
    if (!plan?.is_active) throw new DatabaseSetupError("Register an active plan before creating its vendor.");
    const uuid = randomUUID();
    const [vendor] = await tx.insert(vendors).values({
      uuid, ...details, plan_id: plan.id,
      database_name: vendorDatabaseName(uuid), runtime_role: vendorRuntimeRole(input.code),
    }).returning();
    if (!vendor) throw new DatabaseSetupError("Failed to record the vendor.");
    const [registered] = await tx.insert(vendorOwners).values({ vendor_id: vendor.id, ...owner })
      .onConflictDoNothing({ target: vendorOwners.email }).returning();
    if (!registered) throw new DatabaseSetupError("This Owner email is already registered.");
    return { vendor, owner: registered };
  });
}

async function validateRuntimeRole(sql: ReservedSql, role: string) {
  const [result] = await sql<{ usable: boolean }[]>`
    select rolcanlogin and not rolsuper and not rolcreatedb and not rolcreaterole
      and not rolreplication and not rolbypassrls and rolname <> current_user
      and not exists (select 1 from pg_catalog.pg_auth_members where member = r.oid)
      and not exists (select 1 from pg_catalog.pg_auth_members where roleid = r.oid and pg_get_userbyid(member) <> current_user)
      as usable
    from pg_catalog.pg_roles r where rolname = ${role}
  `;
  if (!result?.usable) throw new DatabaseSetupError("Create the dedicated vendor login without elevated privileges or shared role memberships before provisioning.");
}

async function migrateVendor(connections: ClusterConnections, vendor: Vendor, owner: typeof vendorOwners.$inferSelect) {
  const sql = connections.connect(vendor.database_name);
  const db = drizzle(sql, { schema: tenantSchema });
  try {
    await migrate(db, { migrationsFolder: fileURLToPath(tenantMigrations) });
    const { business, users, locations } = tenantSchema;
    await db.transaction(async (tx) => {
      const location = {
        id: randomUUID(), code: "LOC01", name: "Main",
        is_default: true, is_active: true, is_deleted: false,
      };
      await tx.insert(business).values({
        name: vendor.business_name, country: vendor.country, timezone: vendor.timezone,
        currency_code: vendor.currency_code, currency_exponent: vendor.currency_exponent,
        locations: [location],
        payment_methods: [{ label: "Cash", is_active: true }],
      }).onConflictDoNothing({ target: business.business_key });
      const [profile] = await tx.select().from(business).where(eq(business.business_key, "business"));
      const defaultLocation = profile?.locations.find((entry) => entry.is_default);
      if (!profile || !defaultLocation || typeof defaultLocation.id !== "string") {
        throw new DatabaseSetupError("The vendor business needs a default location with a stable UUID.");
      }
      await tx.insert(locations).values({
        uuid: defaultLocation.id, business_id: profile.uuid, name: defaultLocation.name,
        code: defaultLocation.code, is_default: true, is_active: defaultLocation.is_active,
      }).onConflictDoNothing({ target: locations.uuid });
      await tx.insert(users).values({
        uuid: owner.uuid, name: owner.name, email: owner.email, phone: owner.phone,
        role_code: "VENDOR_OWNER", status: "invited",
      }).onConflictDoNothing({ target: users.uuid });

      await tx.execute(statement`alter table public.users drop constraint if exists bizly_vendor_user_role`);
      await tx.execute(statement`alter table public.users add constraint bizly_vendor_user_role
        check (role_code in ('VENDOR_OWNER', 'VENDOR_STAFF'))`);
      await tx.execute(statement`revoke all on schema public from public`);
      await tx.execute(statement`grant usage on schema public to ${statement.identifier(vendor.runtime_role)}`);
      await tx.execute(statement`grant usage, select on all sequences in schema public to ${statement.identifier(vendor.runtime_role)}`);
      const tables = Object.values(tenantSchema).filter((value) => is(value, Table)).map(getTableName);
      const appendOnly = new Set(["stock_ledger", "audit_events", "stock_movements", "payment_records",
        "cash_movements", "receipt_orders", "workspace_snapshots"]);

      for (const table of tables) {
        const target = statement.identifier(table);
        const role = statement.identifier(vendor.runtime_role);
        await tx.execute(statement`revoke all on table public.${target} from public`);
        await tx.execute(statement`drop policy if exists bizly_vendor_runtime on public.${target}`);
        await tx.execute(statement`create policy bizly_vendor_runtime on public.${target} to ${role} using (true) with check (true)`);
        await tx.execute(statement`grant select, insert on table public.${target} to ${role}`);
        if (!appendOnly.has(table)) {
          await tx.execute(statement`grant update on table public.${target} to ${role}`);
        }
        if (table === "orders") await tx.execute(statement`grant delete on table public.${target} to ${role}`);
      }
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function provisionVendor(connections: ClusterConnections, input: VendorRegistration, upgrade = false) {
  return withClusterLock(connections, "bizly:vendor:" + input.code, async (cluster) => {
    const { client, db } = openParent(connections);
    try {
      const { vendor, owner } = await registerVendor(db, input);
      if (vendor.database_status === "ready" && !upgrade) return vendor;
      try {
        await validateRuntimeRole(cluster, vendor.runtime_role);
        await db.update(vendors).set({ database_status: "provisioning" }).where(eq(vendors.id, vendor.id));
        await ensureDatabase(cluster, vendor.database_name);
        await migrateVendor(connections, vendor, owner);
        await cluster`grant connect on database ${cluster(vendor.database_name)} to ${cluster(vendor.runtime_role)}`;
        const [ready] = await db.update(vendors).set({ database_status: "ready" })
          .where(eq(vendors.id, vendor.id)).returning();
        if (!ready) throw new DatabaseSetupError("The vendor registry entry disappeared during provisioning.");
        return ready;
      } catch (error) {
        await db.update(vendors).set({ database_status: "failed" }).where(eq(vendors.id, vendor.id)).catch(() => {});
        throw error;
      }
    } finally {
      await client.end({ timeout: 5 });
    }
  });
}

