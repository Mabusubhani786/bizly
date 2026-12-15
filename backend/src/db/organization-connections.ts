import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq, ne, sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { plans, vendors } from "../../drizzle/parent/schema.ts";
import { ClusterConnections, connectionUrlForLog, databaseErrorCode, DatabaseSetupError, validateVendorCode } from "./database-address.ts";
import { storedVendorConnection, vendorCredentialKey } from "./vendor-credentials.ts";
import { connectParent, openVendorDatabase, withVendorDatabase, type ParentQueries, type TradingDb } from "./workflow-connections.ts";
import { lockVendorMutation } from "./vendor-policy.ts";

/** Open the parent registry and connect to vendor databases only when requested. */
export function connectOrganizationDatabases(connections = ClusterConnections.fromEnv(process.env)) {
  vendorCredentialKey();
  const parentUrl = connections.urlFor(connections.parentDatabase);
  const parent = connectParent(parentUrl);
  const credentials = storedVendorConnection(parent.db, connections);

  const openOrganization = (organizationCode: string) =>
    openVendorDatabase(parent.db, { organizationCode }, credentials);

  const withOrganization = <T>(organizationCode: string, run: Parameters<typeof withVendorDatabase<T>>[3]) =>
    withVendorDatabase(parent.db, { organizationCode }, credentials, run);

  async function* checkConnections(organizationCode?: string) {
    const directory = await parent.db.select({
      organizationCode: vendors.organization_code,
      databaseName: vendors.database_name,
      databaseStatus: vendors.database_status,
      lifecycleStatus: vendors.status,
    }).from(vendors).where(organizationCode === undefined ? undefined :
      eq(vendors.organization_code, validateVendorCode(organizationCode))).orderBy(vendors.organization_code);
    if (organizationCode !== undefined && !directory.length) throw new DatabaseSetupError("Organization was not found in bizly.");

    // Probe one vendor at a time so the check does not exhaust the cluster's connection slots.
    for (const entry of directory) {
      if (entry.lifecycleStatus === "purged" || entry.databaseStatus !== "ready") {
        yield { ...entry, connection: "skipped" as const };
        continue;
      }
      let connection: "ok" | "failed" = "ok";
      try {
        await withOrganization(entry.organizationCode, async () => undefined);
      } catch {
        connection = "failed";
      }
      yield { ...entry, connection };
    }
  }

  return {
    parent: parent.db, parentDatabase: connections.parentDatabase, loggedParentUrl: connectionUrlForLog(parentUrl),
    close: parent.close, openOrganization, withOrganization, checkConnections,
  };
}

export type DatabaseLogger = Pick<FastifyBaseLogger, "info" | "warn">;

/** Maintain one reusable client per registered trading database for the API process. */
export function manageOrganizationDatabases(registry = connectOrganizationDatabases(), logger?: DatabaseLogger) {
  const connections = new Map<string, ReturnType<typeof registry.openOrganization>>();
  const mutationContext = new AsyncLocalStorage<ParentQueries>();
  let closing: Promise<void> | undefined;

  function open(code: string) {
    if (closing) throw new DatabaseSetupError("The database manager is closed.");
    validateVendorCode(code);
    const existing = connections.get(code);
    if (existing) return existing;
    const startedAt = performance.now();
    const opening = registry.openOrganization(code).then((connection) => {
      logger?.info({
        event: "db.vendor.verified", organizationCode: connection.vendor.organization_code,
        databaseName: connection.vendor.database_name, databaseRole: connection.vendor.runtime_role,
        connectionUrl: connection.loggedConnectionUrl,
        databaseStatus: connection.vendor.database_status, lifecycleStatus: connection.vendor.status,
        durationMs: Math.round(performance.now() - startedAt),
      }, "Vendor database connection verified");
      return connection;
    }, (error: unknown) => {
      connections.delete(code);
      logger?.warn({
        event: "db.vendor.failed", organizationCode: code, databaseCode: databaseErrorCode(error),
        durationMs: Math.round(performance.now() - startedAt),
      }, "Vendor database connection failed and may be retried on the next request");
      throw error;
    });
    connections.set(code, opening);
    return opening;
  }

  async function warm() {
    await ping();
    logger?.info({ event: "db.registry.verified", databaseName: registry.parentDatabase, connectionUrl: registry.loggedParentUrl },
      "Parent database connection verified");
    const ready = await registry.parent.select({ code: vendors.organization_code }).from(vendors)
      .where(and(eq(vendors.database_status, "ready"), ne(vendors.status, "purged"))).orderBy(vendors.organization_code);
    const results = [];
    for (const { code } of ready) {
      try {
        await open(code);
        results.push({ code, connected: true });
      } catch {
        results.push({ code, connected: false });
      }
    }
    const verified = results.filter((result) => result.connected).length;
    logger?.info({ event: "db.vendor.checks.completed", total: results.length, verified, failed: results.length - verified },
      "Vendor database checks completed");
    return results;
  }

  async function ping() {
    const [identity] = await registry.parent.execute<{ name: string }>(sql`select current_database() as name`);
    if (identity?.name !== registry.parentDatabase) throw new DatabaseSetupError("Unexpected parent database connection identity.");
  }

  async function organizationSignInStatus(code: string) {
    const [vendor] = await registry.parent.select({ status: vendors.status }).from(vendors).where(and(
      eq(vendors.organization_code, validateVendorCode(code)), eq(vendors.database_status, "ready"),
    ));
    return vendor?.status;
  }

  async function activeOrganization(code: string, vendorId?: string) {
    const [vendor] = await registry.parent.select({ vendor_id: vendors.uuid, vendor_name: vendors.business_name })
      .from(vendors).where(and(
        eq(vendors.organization_code, validateVendorCode(code)), eq(vendors.status, "active"),
        eq(vendors.database_status, "ready"), vendorId ? eq(vendors.uuid, vendorId) : undefined,
      ));
    if (!vendor) throw new DatabaseSetupError("Organization is unavailable.");
    return { vendor, trading: (await open(code)).db };
  }

  const activeDatabase = async (code: string) => (await activeOrganization(code)).trading;

  async function withVendorMutation<T>(code: string, vendorId: string, work: (limits: { expiry: Date | null; staff: number; locations: number; vendor_id: string; vendor_name: string }, trading: TradingDb) => Promise<T>) {
    const { trading } = await activeOrganization(code, vendorId);
    return registry.parent.transaction(async tx => {
      await lockVendorMutation(tx, validateVendorCode(code));
      const [vendor] = await tx.select({ vendor_id: vendors.uuid, vendor_name: vendors.business_name, expiry: vendors.plan_expires_at, staff: plans.staff_limit, locations: plans.location_limit })
        .from(vendors).innerJoin(plans, eq(vendors.plan_id, plans.id))
        .where(and(eq(vendors.organization_code, code), eq(vendors.uuid, vendorId), eq(vendors.status, "active"), eq(vendors.database_status, "ready")));
      if (!vendor) throw new DatabaseSetupError("Organization is unavailable.");
      return mutationContext.run(tx, () => work(vendor, trading));
    });
  }

  function close() {
    closing ??= (async () => {
      const closed = await Promise.allSettled([...connections.values()].map(async (opening) => (await opening).close()));
      connections.clear();
      await registry.close();
      const failed = closed.filter((result) => result.status === "rejected").length;
      if (failed) logger?.warn({ event: "db.connections.close_failed", failed }, "Some database connections did not close cleanly");
      else logger?.info({ event: "db.connections.closed", vendorCount: closed.length }, "Database connections closed");
    })();
    return closing;
  }

  const parentForRequest = () => mutationContext.getStore() ?? registry.parent;
  return { warm, close, activeDatabase, activeOrganization, withVendorMutation, organizationSignInStatus, ping, parent: registry.parent, parentForRequest };
}
