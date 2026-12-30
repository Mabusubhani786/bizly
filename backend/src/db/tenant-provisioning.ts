import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { and, eq, getTableName, is, isNull, notInArray, Table, sql as statement } from "drizzle-orm";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { ReservedSql } from "postgres";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import * as coreSchema from "../../drizzle/schema.ts";
import * as workflowSchema from "../../drizzle/workflow-schema.ts";
import { roleRows } from "../../drizzle/role-fields.ts";
import { legacyParentTables } from "../../drizzle/legacy-table-names.ts";
const tenantSchema = { ...coreSchema, ...workflowSchema };
import { hashPassword } from "../helper/password.helper.ts";
import { getRoleDefinition, ROLE_SUPER_ADMIN, ROLE_VENDOR_OWNER, ROLE_VENDOR_STAFF } from "../modules/role.definitions.ts";
import {
  ClusterConnections, databaseErrorCode, DatabaseSetupError, isManagedDatabaseName, PARENT_DATABASE, vendorDatabaseName, vendorRuntimeRole, withClusterLock,
} from "./database-address.ts";
import { decryptVendorPassword, encryptVendorPassword, postgresPasswordVerifier, retryPoolerAuthentication, vendorCredentialKey } from "./vendor-credentials.ts";
import { applyColumnLayout } from "./column-layout.ts";
import { vendorProfile, withoutVendorProfile } from "./vendor-profile.ts";
import { starterVendorTemplates } from "./vendor-templates.ts";
import type { TradingTransaction } from "./workflow-connections.ts";

const { platformAdmins, platformSite, plans, vendors, vendorOwners, vendorSites, vendorDatabaseCredentials, vendorTemplates } = parentSchema;
type Parent = ReturnType<typeof openParent>;
type Vendor = typeof vendors.$inferSelect;
type Plan = Pick<typeof plans.$inferInsert, "code" | "name" | "staff_limit" | "location_limit">;

export type VendorRegistration = Pick<
  typeof vendors.$inferInsert,
  "business_name" | "organization_details"
> & {
  planCode: string;
  owner: Pick<typeof vendorOwners.$inferInsert, "email" | "name" | "phone">;
  previousSeedOwnerName?: string;
  seedStaff?: { email: string; name: string };
  existingDatabasePassword?: string;
  existingOrganizationCode?: string;
  recoverRuntimeLogin?: boolean;
};

const parentMigrations = new URL("../../drizzle/parent/migrations/", import.meta.url);
const tenantMigrations = new URL("../../drizzle/migrations/", import.meta.url);

function openParent(connections: ClusterConnections) {
  const client = connections.connect(PARENT_DATABASE);
  return { client, db: drizzle(client, { schema: parentSchema }) };
}

export function newOrganizationCode() {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const characters = letters + "0123456789_";
  let code: string;
  do {
    code = letters[randomInt(letters.length)] +
      Array.from({ length: 7 }, () => characters[randomInt(characters.length)]).join("");
  } while (!/[0-9]/.test(code) || !code.includes("_"));
  return code;
}

async function managedDatabaseExists(sql: ReservedSql, name: string) {
  if (!isManagedDatabaseName(name)) throw new DatabaseSetupError("Invalid provisioning database name.");
  const marker = "bizly-managed:" + name;
  const [database] = await sql<{ owned: boolean; marker: string | null }[]>`
    select pg_catalog.pg_get_userbyid(datdba) = current_user as owned,
      shobj_description(oid, 'pg_database') as marker
    from pg_catalog.pg_database where datname = ${name}
  `;
  if (database && (!database.owned || database.marker !== marker)) {
    throw new DatabaseSetupError("The target database is not marked as managed by this Bizly provisioner.");
  }
  return Boolean(database);
}

async function ensureDatabase(sql: ReservedSql, name: string) {
  if (!await managedDatabaseExists(sql, name)) {
    await sql`create database ${sql(name)} with template template0 allow_connections false`;
    const [comment] = await sql<{ command: string }[]>`
      select format('comment on database %I is %L', ${name}::text, ${"bizly-managed:" + name}::text) as command
    `;
    await sql.unsafe(comment!.command);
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
            and not (table_name = any(${["platform_admins", ...Object.keys(legacyParentTables), ...Object.values(parentSchema).filter((value) => is(value, Table)).map(getTableName)]}))
        ) as unrelated
      `;
      if (schema?.unrelated) throw new DatabaseSetupError("The bizly database contains unrelated application tables.");
      await migrate(db, { migrationsFolder: fileURLToPath(parentMigrations) });
      await applyColumnLayout(client, parentSchema);
      await db.transaction(async (tx) => {
        await tx.insert(parentSchema.roles).values(roleRows("platform")).onConflictDoNothing({ target: parentSchema.roles.id });
        const missingUrls = await tx.select({
          id: vendorDatabaseCredentials.id, database: vendors.database_name, role: vendors.runtime_role,
        }).from(vendorDatabaseCredentials).innerJoin(vendors, eq(vendorDatabaseCredentials.vendor_id, vendors.id))
          .where(isNull(vendorDatabaseCredentials.connection_url));
        for (const { id, database, role } of missingUrls) {
          await tx.update(vendorDatabaseCredentials).set({ connection_url: connections.vendorConnectionUrl(database, role) })
            .where(and(eq(vendorDatabaseCredentials.id, id), isNull(vendorDatabaseCredentials.connection_url)));
        }
        await tx.insert(platformSite).values({ code: "platform", name: "Bizly Platform" })
          .onConflictDoNothing({ target: platformSite.code });
        await tx.insert(vendorTemplates).values(starterVendorTemplates)
          .onConflictDoNothing({ target: [vendorTemplates.code, vendorTemplates.version] });
        if (!admin) return;
        const [existing] = await tx.select({ email: platformAdmins.email }).from(platformAdmins);
        if (existing && existing.email !== admin.email) {
          throw new DatabaseSetupError("The parent database already has a Super Admin with a different email.");
        }
        if (!existing) {
          const [site] = await tx.select({ id: platformSite.id }).from(platformSite).where(eq(platformSite.code, "platform"));
          if (!site) throw new DatabaseSetupError("The Super Admin site is unavailable.");
          await tx.insert(platformAdmins).values({
            email: admin.email, password: await hashPassword(admin.password), role_code: ROLE_SUPER_ADMIN, site_id: site.id,
          }).onConflictDoNothing({ target: platformAdmins.role_code });
        }
      });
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

export async function listVendors(connections: ClusterConnections) {
  const { client, db } = openParent(connections);
  try {
    return await db.select({
      id: vendors.id,
      organization_code: vendors.organization_code,
      business_name: vendors.business_name,
      vendor_name: vendors.database_name,
      owner_name: vendorOwners.name,
      email: vendorOwners.email,
      runtime_role: vendors.runtime_role,
      status: vendors.status,
      database_status: vendors.database_status,
    }).from(vendors).leftJoin(vendorOwners, eq(vendorOwners.vendor_id, vendors.id)).orderBy(vendors.organization_code);
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function registerVendor(db: Parent["db"], input: VendorRegistration, database: string) {
  const { planCode, owner, business_name, organization_details, previousSeedOwnerName, existingOrganizationCode } = input;
  const { business_description } = organization_details;
  const regionalDefaults = withoutVendorProfile(organization_details);
  if (business_description != null &&
      (typeof business_description !== "string" || !business_description.trim() || business_description.length > 500)) {
    throw new DatabaseSetupError("Business description must contain between 1 and 500 characters.");
  }
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(vendors).where(existingOrganizationCode
      ? eq(vendors.organization_code, existingOrganizationCode) : eq(vendors.database_name, database));
    if (existing) {
      const [registered] = await tx.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, existing.id));
      const [plan] = await tx.select({ code: plans.code }).from(plans).where(eq(plans.id, existing.plan_id));
      if (!registered || registered.email !== owner.email ||
          (registered.name !== owner.name && registered.name !== previousSeedOwnerName) ||
          registered.phone !== owner.phone || plan?.code !== planCode ||
          existing.business_name !== business_name ||
          Object.entries(regionalDefaults).some(([key, value]) => {
            const saved = existing.organization_details[key as keyof typeof regionalDefaults];
            return Array.isArray(value) ? !Array.isArray(saved) || saved.length !== value.length ||
              saved.some((entry, index) => entry !== value[index]) : saved !== value;
          })) {
        throw new DatabaseSetupError("The vendor code is already registered with different details.");
      }
      if (existing.status !== "pending" && existing.status !== "active") {
        throw new DatabaseSetupError("A suspended or pending-deletion vendor cannot be provisioned.");
      }
      let vendor = existing;
      if (business_description && !existing.organization_details.business_description) {
        const details = { ...existing.organization_details, business_description };
        await tx.update(vendors).set({ organization_details: details }).where(eq(vendors.id, existing.id));
        vendor = { ...existing, organization_details: details };
      }
      if (registered.name !== owner.name) {
        await tx.update(vendorOwners).set({ name: owner.name }).where(eq(vendorOwners.id, registered.id));
        return { vendor, owner: { ...registered, name: owner.name } };
      }
      return { vendor, owner: registered };
    }

    if (existingOrganizationCode) throw new DatabaseSetupError("No vendor has the specified organization code.");
    const [plan] = await tx.select().from(plans).where(eq(plans.code, planCode));
    if (!plan?.is_active) throw new DatabaseSetupError("Register an active plan before creating its vendor.");
    const uuid = randomUUID();
    let vendor: Vendor | undefined;
    for (let attempt = 0; !vendor && attempt < 10; attempt++) {
      [vendor] = await tx.insert(vendors).values({
        uuid, organization_code: newOrganizationCode(), business_name, organization_details, plan_id: plan.id,
        database_name: database, runtime_role: vendorRuntimeRole(database),
      }).onConflictDoNothing({ target: vendors.organization_code }).returning();
    }
    if (!vendor) throw new DatabaseSetupError("Could not allocate a unique organization code. Retry provisioning.");
    const [registered] = await tx.insert(vendorOwners).values({ vendor_id: vendor.id, user_name: database + "_owner", ...owner })
      .onConflictDoNothing({ target: vendorOwners.email }).returning();
    if (!registered) throw new DatabaseSetupError("This Owner email is already registered.");
    return { vendor, owner: registered };
  });
}

async function recoverVendorPassword(connections: ClusterConnections, sql: ReservedSql, db: Parent["db"],
  vendor: Vendor, connectionUrl: string, key: Buffer,
) {
  const exists = await managedDatabaseExists(sql, vendor.database_name);
  const [dependency] = await sql<{ shared: boolean }[]>`
    select exists (
      select 1 from pg_catalog.pg_shdepend d
      join pg_catalog.pg_roles r on r.oid = d.refobjid
      left join pg_catalog.pg_database target on target.datname = ${vendor.database_name}
      where d.refclassid = 'pg_catalog.pg_authid'::regclass and r.rolname = ${vendor.runtime_role}
        and d.dbid is distinct from target.oid
        and not (d.dbid = 0 and d.classid = 'pg_catalog.pg_database'::regclass
          and d.objid is not distinct from target.oid and d.deptype = 'a')
    ) as shared
  `;
  if (dependency?.shared) throw new DatabaseSetupError("The vendor login has permissions or objects outside its own database.");

  if (exists) {
    const client = connections.connect(vendor.database_name);
    try {
      const [schema] = await client<{ hasBusiness: boolean }[]>`select to_regclass('public.business') is not null as "hasBusiness"`;
      if (schema?.hasBusiness) {
        const [profile] = await client<{ organization_code: string | null }[]>`
          select organization_code from public.business where business_key = 'business'
        `;
        if (profile && profile.organization_code !== vendor.organization_code) {
          throw new DatabaseSetupError("The vendor business organization code does not match the parent registry.");
        }
      }
    } finally {
      await client.end({ timeout: 5 });
    }
  }

  const password = randomBytes(32).toString("base64url");
  const [ddl] = await sql<{ command: string }[]>`
    select format('alter role %I password %L', ${vendor.runtime_role}::text, ${postgresPasswordVerifier(password)}::text) as command
  `;
  // PostgreSQL roles are cluster-wide, so both writes can commit in the parent transaction.
  await db.transaction(async tx => {
    await tx.execute(statement.raw(ddl!.command));
    await tx.insert(vendorDatabaseCredentials).values({
      vendor_id: vendor.id, connection_url: connectionUrl, password_encrypted: encryptVendorPassword(password, vendor.uuid, key),
    });
  });
  return { password, adopt: false };
}

async function prepareRuntimeLogin(
  connections: ClusterConnections, sql: ReservedSql, db: Parent["db"], vendor: Vendor, connectionUrl: string, key: Buffer,
  { existingDatabasePassword, recoverRuntimeLogin }: VendorRegistration,
) {
  const role = vendor.runtime_role;
  const [result] = await sql<{ usable: boolean }[]>`
    select rolcanlogin and not rolsuper and not rolcreatedb and not rolcreaterole
      and not rolreplication and not rolbypassrls and rolname <> current_user
      and not exists (select 1 from pg_catalog.pg_auth_members where member = r.oid)
      and not exists (select 1 from pg_catalog.pg_auth_members where roleid = r.oid and pg_get_userbyid(member) <> current_user)
      as usable
    from pg_catalog.pg_roles r where rolname = ${role}
  `;
  if (result && !result.usable) {
    throw new DatabaseSetupError("The vendor login must allow sign-in and have no elevated privileges or shared role memberships.");
  }
  const [stored] = await db.select().from(vendorDatabaseCredentials).where(eq(vendorDatabaseCredentials.vendor_id, vendor.id));
  const password = stored ? decryptVendorPassword(stored.password_encrypted, vendor.uuid, key)
    : result ? existingDatabasePassword : randomBytes(32).toString("base64url");
  if (!password) {
    if (recoverRuntimeLogin) return recoverVendorPassword(connections, sql, db, vendor, connectionUrl, key);
    throw new DatabaseSetupError("Adopt the existing database login with db:child:add --upgrade --password-stdin before retrying.");
  }
  if (!result) {
    if (!stored) {
      await db.insert(vendorDatabaseCredentials).values({
        vendor_id: vendor.id, connection_url: connectionUrl, password_encrypted: encryptVendorPassword(password, vendor.uuid, key),
      });
    }
    const [ddl] = await sql<{ command: string }[]>`
      select format('create role %I login password %L', ${role}::text, ${postgresPasswordVerifier(password)}::text) as command
    `;
    await sql.unsafe(ddl!.command);
  }
  return { password, adopt: Boolean(result && !stored) };
}

async function verifyRuntimeLogin(connections: ClusterConnections, vendor: Vendor, password: string) {
  const url = connections.vendorUrl(vendor.database_name, vendor.runtime_role, password);
  try {
    const current = await retryPoolerAuthentication(new URL(url).hostname, async () => {
      const runtime = postgres(url, { max: 1, prepare: false, connect_timeout: 10 });
      try {
        const [session] = await runtime<{ database_name: string; role_name: string }[]>`
          select current_database() as database_name, current_user as role_name
        `;
        return session;
      } finally {
        await runtime.end({ timeout: 5 });
      }
    });
    if (current?.database_name !== vendor.database_name || current.role_name !== vendor.runtime_role) {
      throw new DatabaseSetupError("The vendor credential connected to an unexpected database or role.");
    }
  } catch (error) {
    if (databaseErrorCode(error) === "28P01") {
      throw new DatabaseSetupError(`Database authentication failed for ${vendor.database_name} (role ${vendor.runtime_role}, 28P01).`, { cause: error });
    }
    throw error;
  }
}

async function grantRoleCatalogRead(tx: TradingTransaction, runtimeRole: string) {
  const role = statement.identifier(runtimeRole);
  await tx.execute(statement`revoke all on table public.role from public, ${role}`);
  await tx.execute(statement`drop policy if exists bizly_vendor_runtime on public.role`);
  await tx.execute(statement`create policy bizly_vendor_runtime on public.role for select to ${role} using (true)`);
  await tx.execute(statement`grant select on table public.role to ${role}`);
}

/** Upgrade an existing tenant's schema using its registry entry and provisioning lock. */
export async function migrateRegisteredVendor(connections: ClusterConnections, database: string) {
  if (database === PARENT_DATABASE || !isManagedDatabaseName(database)) {
    throw new DatabaseSetupError("Choose a registered vendor database.");
  }
  return withClusterLock(connections, "bizly:vendor:" + database, async cluster => {
    const parent = openParent(connections);
    try {
      const [vendor] = await parent.db.select({
        code: vendors.organization_code, runtimeRole: vendors.runtime_role, status: vendors.status,
      }).from(vendors).where(and(eq(vendors.database_name, database), eq(vendors.database_status, "ready")));
      if (!vendor || vendor.status === "purged") throw new DatabaseSetupError("Choose a ready vendor database from the registry.");

      const [target] = await cluster<{ markedAndOwned: boolean }[]>`
        select coalesce(shobj_description(oid, 'pg_database') = ${"bizly-managed:" + database}, false)
          and pg_catalog.pg_get_userbyid(datdba) = current_user as "markedAndOwned"
        from pg_catalog.pg_database where datname = ${database}
      `;
      if (!target?.markedAndOwned) throw new DatabaseSetupError("The vendor database must be marked and owned by the provisioning role.");

      const client = connections.connect(database);
      const db = drizzle(client, { schema: tenantSchema });
      try {
        const [profile] = await db.select({ code: coreSchema.business.organization_code }).from(coreSchema.business)
          .where(eq(coreSchema.business.business_key, "business"));
        if (profile?.code !== vendor.code) throw new DatabaseSetupError("The vendor database organization does not match the registry.");
        await client`set lock_timeout = '5s'`;
        await migrate(db, { migrationsFolder: fileURLToPath(tenantMigrations) });
        await applyColumnLayout(client, tenantSchema);
        await db.transaction(tx => grantRoleCatalogRead(tx, vendor.runtimeRole));
        return vendor.code;
      } finally {
        await client.end({ timeout: 5 });
      }
    } finally {
      await parent.client.end({ timeout: 5 });
    }
  });
}

async function migrateVendor(
  connections: ClusterConnections, vendor: Vendor, owner: typeof vendorOwners.$inferSelect, previousSeedOwnerName?: string,
  seedStaff?: VendorRegistration["seedStaff"],
) {
  const sql = connections.connect(vendor.database_name);
  const db = drizzle(sql, { schema: tenantSchema });
  try {
    await migrate(db, { migrationsFolder: fileURLToPath(tenantMigrations) });
    await applyColumnLayout(sql, tenantSchema);
    const { business, users, locations } = tenantSchema;
    const { country, timezone, currency_code, currency_exponent, business_description } = vendor.organization_details;
    return await db.transaction(async (tx) => {
      await tx.insert(coreSchema.roles).values(roleRows("tenant")).onConflictDoNothing({ target: coreSchema.roles.id });
      const initialSites = vendor.organization_details.initial_sites?.length ? vendor.organization_details.initial_sites : ["Main"];
      const initialLocations = initialSites.map((name, index) => ({
        id: randomUUID(), code: "LOC" + String(index + 1).padStart(2, "0"), name,
        is_default: index === 0, is_active: true, is_deleted: false,
      }));
      await tx.insert(business).values({
        organization_code: vendor.organization_code,
        name: vendor.business_name, country, timezone, currency_code, currency_exponent,
        setup_required: vendor.organization_details.setup_required ?? false,
        ...vendorProfile(vendor.organization_details),
        locations: initialLocations,
      }).onConflictDoNothing({ target: business.business_key });
      await tx.update(business).set({ organization_code: vendor.organization_code })
        .where(and(eq(business.business_key, "business"), isNull(business.organization_code)));
      if (business_description) {
        await tx.update(business).set({ business_description })
          .where(and(eq(business.business_key, "business"), isNull(business.business_description), isNull(business.profile_sync_token)));
      }
      const [profile] = await tx.select().from(business).where(eq(business.business_key, "business"));
      if (profile?.organization_code !== vendor.organization_code) {
        throw new DatabaseSetupError("The vendor business organization code does not match the parent registry.");
      }
      let [primarySite] = await tx.select().from(locations)
        .where(and(eq(locations.business_id, profile.uuid), eq(locations.is_default, true)));
      if (!primarySite) {
        const defaultLocation = profile.locations.find((entry) => entry.is_default && entry.is_active && !entry.is_deleted);
        if (!defaultLocation || typeof defaultLocation.id !== "string") {
          throw new DatabaseSetupError("The vendor business needs an active default location with a stable UUID.");
        }
        [primarySite] = await tx.insert(locations).values({
          uuid: defaultLocation.id, business_id: profile.uuid, name: defaultLocation.name,
          code: defaultLocation.code, is_default: true, is_active: true,
        }).onConflictDoUpdate({
          target: locations.uuid, set: { is_default: true, is_active: true },
        }).returning();
      }
      if (!primarySite) throw new DatabaseSetupError("The vendor default location could not be created.");
      const secondary = profile.locations.filter(site => !site.is_default && !site.is_deleted && typeof site.id === "string");
      if (secondary.length) {
        await tx.insert(locations).values(secondary.map(site => ({
          uuid: String(site.id), business_id: profile.uuid, name: site.name, code: site.code,
          is_active: site.is_active, is_default: false,
          ...(site.address ? { address: site.address } : {}), ...(site.phone ? { phone: site.phone } : {}),
        }))).onConflictDoNothing();
      }
      const siteGrant = [{ id: primarySite.uuid, name: primarySite.name }];
      const ownerSites = [...siteGrant, ...secondary.filter(site => site.is_active).map(site => ({ id: String(site.id), name: site.name }))];
      await tx.insert(users).values({
        uuid: owner.uuid, name: owner.name, user_name: owner.user_name, email: owner.email, phone: owner.phone,
        role_code: ROLE_VENDOR_OWNER, status: "invited", locations: ownerSites,
        permissions: [...getRoleDefinition(ROLE_VENDOR_OWNER).permissions], revenue_visible: true,
      }).onConflictDoNothing({ target: users.uuid });
      await tx.update(users).set({ locations: ownerSites }).where(and(
        eq(users.uuid, owner.uuid), eq(users.role_code, ROLE_VENDOR_OWNER),
        statement`jsonb_array_length(${users.locations}) = 0`,
      ));
      if (seedStaff) {
        await tx.insert(users).values({
          ...seedStaff, user_name: vendor.database_name + "_staff", role_code: ROLE_VENDOR_STAFF,
          status: "invited", locations: siteGrant,
        }).onConflictDoNothing({ target: users.email });
      }
      if (previousSeedOwnerName) {
        await tx.update(users).set({ name: owner.name }).where(and(
          eq(users.uuid, owner.uuid), eq(users.role_code, "VENDOR_OWNER"), eq(users.name, previousSeedOwnerName),
        ));
      }

      await tx.execute(statement`alter table public.business drop constraint if exists bizly_vendor_organization_code`);
      const [identityConstraint] = await tx.execute<{ command: string }>(statement`
        select format(
          'alter table public.business add constraint bizly_vendor_organization_code check (organization_code is not null and organization_code = %L)',
          ${vendor.organization_code}::text
        ) as command
      `);
      await tx.execute(statement.raw(identityConstraint!.command));
      await tx.execute(statement`alter table public."user" drop constraint if exists bizly_vendor_user_role`);
      await tx.execute(statement`alter table public."user" add constraint bizly_vendor_user_role
        check (role_code in ('VENDOR_OWNER', 'VENDOR_STAFF'))`);
      await tx.execute(statement`revoke all on schema public from public`);
      await tx.execute(statement`grant usage on schema public to ${statement.identifier(vendor.runtime_role)}`);
      await tx.execute(statement`grant usage, select on all sequences in schema public to ${statement.identifier(vendor.runtime_role)}`);
      const tables = Object.values(tenantSchema).filter((value) => is(value, Table)).map(getTableName);
      const appendOnly = new Set<string>([
        tenantSchema.stockLedger, tenantSchema.auditEvents, tenantSchema.stockMovements, tenantSchema.paymentRecords,
        tenantSchema.cashMovements, tenantSchema.receiptOrders, tenantSchema.workspaceSnapshots,
      ].map(getTableName));

      await grantRoleCatalogRead(tx, vendor.runtime_role);
      for (const table of tables) {
        if (table === getTableName(coreSchema.roles)) continue;
        const target = statement.identifier(table);
        const role = statement.identifier(vendor.runtime_role);
        await tx.execute(statement`revoke all on table public.${target} from public`);
        await tx.execute(statement`drop policy if exists bizly_vendor_runtime on public.${target}`);
        await tx.execute(statement`create policy bizly_vendor_runtime on public.${target} to ${role} using (true) with check (true)`);
        await tx.execute(statement`grant select, insert on table public.${target} to ${role}`);
        if (!appendOnly.has(table)) {
          await tx.execute(statement`grant update on table public.${target} to ${role}`);
        }
        if (table === getTableName(tenantSchema.orders)) await tx.execute(statement`grant delete on table public.${target} to ${role}`);
      }
      return tx.select({
        location_uuid: locations.uuid, code: locations.code, name: locations.name,
        is_default: locations.is_default, is_active: locations.is_active,
      }).from(locations).where(eq(locations.business_id, profile.uuid));
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function provisionVendor(connections: ClusterConnections, input: VendorRegistration, upgrade = false) {
  const { client, db } = openParent(connections);
  try {
    let database: string;
    if (input.existingOrganizationCode) {
      const [target] = await db.select({ name: vendors.database_name }).from(vendors)
        .where(eq(vendors.organization_code, input.existingOrganizationCode));
      if (!target) throw new DatabaseSetupError("No vendor has the specified organization code.");
      database = target.name;
    } else {
      database = vendorDatabaseName(input.business_name);
    }
    return await withClusterLock(connections, "bizly:vendor:" + database, async (cluster) => {
      const { vendor, owner } = await registerVendor(db, input, database);
      if (vendor.database_status === "ready" && !upgrade) return vendor;
      let provisioning = false;
      try {
        const connectionUrl = connections.vendorConnectionUrl(vendor.database_name, vendor.runtime_role);
        const key = vendorCredentialKey();
        const login = await prepareRuntimeLogin(connections, cluster, db, vendor, connectionUrl, key, input);
        await db.update(vendors).set({ database_status: "provisioning" }).where(eq(vendors.id, vendor.id));
        provisioning = true;
        await ensureDatabase(cluster, vendor.database_name);
        const sites = await migrateVendor(connections, vendor, owner, input.previousSeedOwnerName, input.seedStaff);
        await cluster`grant connect on database ${cluster(vendor.database_name)} to ${cluster(vendor.runtime_role)}`;
        await verifyRuntimeLogin(connections, vendor, login.password);
        const [ready] = await db.transaction(async (tx) => {
          if (login.adopt) {
            await tx.insert(vendorDatabaseCredentials).values({
              vendor_id: vendor.id, connection_url: connectionUrl, password_encrypted: encryptVendorPassword(login.password, vendor.uuid, key),
            });
          } else {
            await tx.update(vendorDatabaseCredentials).set({ connection_url: connectionUrl })
              .where(eq(vendorDatabaseCredentials.vendor_id, vendor.id));
          }
          await tx.delete(vendorSites).where(and(
            eq(vendorSites.vendor_id, vendor.id),
            notInArray(vendorSites.location_uuid, sites.map((site) => site.location_uuid)),
          ));
          await tx.insert(vendorSites).values(sites.map((site) => ({ ...site, vendor_id: vendor.id })))
            .onConflictDoUpdate({
              target: [vendorSites.vendor_id, vendorSites.location_uuid],
              set: {
                code: statement`excluded.code`, name: statement`excluded.name`,
                is_default: statement`excluded.is_default`, is_active: statement`excluded.is_active`,
              },
            });
          return tx.update(vendors).set({ database_status: "ready" }).where(eq(vendors.id, vendor.id)).returning();
        });
        if (!ready) throw new DatabaseSetupError("The vendor registry entry disappeared during provisioning.");
        return ready;
      } catch (error) {
        if (provisioning || vendor.database_status !== "ready") {
          await db.update(vendors).set({ database_status: "failed" }).where(eq(vendors.id, vendor.id)).catch(() => {});
        }
        throw error;
      }
    });
  } finally {
    await client.end({ timeout: 5 });
  }
}

