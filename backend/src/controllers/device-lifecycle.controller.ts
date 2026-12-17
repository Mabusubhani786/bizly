import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { currentOrganizationCode, getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { vendors } from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { deviceUsers, devices, locations, receiptKind, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { ClusterConnections, DatabaseSetupError } from "../db/database-address.ts";
import { approveDevice, confirmDeviceSnapshot, createWorkspaceSnapshot, readDeviceSnapshot, registerDevice } from "../db/device-setup.ts";
import { processVendorReceipts, receiveVendorReceipt, retryableReceiptFailures, reviewHeldVendorReceipt } from "../db/sync-receipts.ts";
import { ReceiptIssue } from "../db/sync-stock.ts";
import { storedVendorConnection } from "../db/vendor-credentials.ts";
import { planIsReadOnly } from "../db/vendor-policy.ts";
import { withVendorDatabase } from "../db/workflow-connections.ts";
import type { AuthedRequest } from "../helper/auth.guard.ts";
import { buildPagination, formatSuccessResponse, parsePage, type ResponsePagination } from "../helper/response-formatter.ts";
import { isObject, isUuid, RequestError, respondToError } from "../helper/rest.controller.ts";
import { tenantAccount } from "../router/tenant-access.ts";

type DeviceGrant = { vendorUuid: string; deviceUuid: string; userUuid: string; expires: number; scope?: "lifecycle" };
const signature = (value: string) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Device signing key is unavailable.");
  return createHmac("sha256", secret).update("bizly-device-lifecycle:" + value).digest();
};

function signedGrant(grant: DeviceGrant) {
  const payload = Buffer.from(JSON.stringify(grant)).toString("base64url");
  return payload + "." + signature(payload).toString("base64url");
}

function grantFrom(request: FastifyRequest, allowLifecycleOnly = false): DeviceGrant {
  const token = request.headers["x-device-grant"];
  if (typeof token !== "string" || token.length > 1024) throw new RequestError("A device grant is required.", 401);
  try {
    const [payload, mac, extra] = token.split(".");
    if (!payload || !mac || extra !== undefined) throw new Error();
    const expected = signature(payload);
    const actual = Buffer.from(mac, "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(expected, actual)) throw new Error();
    const grant = JSON.parse(Buffer.from(payload, "base64url").toString()) as DeviceGrant;
    if (!isUuid(grant.vendorUuid) || !isUuid(grant.deviceUuid) || !isUuid(grant.userUuid) ||
        (grant.scope !== undefined && (grant.scope !== "lifecycle" || !allowLifecycleOnly)) ||
        !Number.isSafeInteger(grant.expires) || grant.expires <= Date.now()) throw new Error();
    return grant;
  } catch {
    throw new RequestError("Invalid or expired device grant.", 401);
  }
}

const handle = (action: (request: FastifyRequest) => Promise<unknown>) =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const data = await action(request);
      const pagination = isObject(data) ? data.pagination as ResponsePagination | undefined : undefined;
      return reply.send(formatSuccessResponse({ message: "Success", data, ...(pagination ? { pagination } : {}) }));
    } catch (error) {
      return respondToError(reply, "device", error instanceof DatabaseSetupError || error instanceof ReceiptIssue
        ? new RequestError(error.message, 409) : error);
    }
  };

function deviceAccount(request: FastifyRequest) {
  const account = tenantAccount(request);
  if (!account) throw new RequestError("Vendor access denied.", 403);
  return account;
}

function deviceId(request: FastifyRequest) {
  const { id } = request.params as { id?: string };
  if (!isUuid(id)) throw new RequestError("Device not found.", 404);
  return id;
}

export const registerWorkspaceDevice = handle(async request => {
  const account = deviceAccount(request);
  const body = request.body;
  if (!isObject(body) || !isUuid(body.location_uuid) || typeof body.name !== "string") {
    throw new RequestError("A device name and location UUID are required.");
  }
  return registerDevice(getTradingDatabase(), account.uuid, body.location_uuid, body.name);
});

export const approveWorkspaceDevice = handle(async request => {
  const account = deviceAccount(request);
  const body = request.body;
  if (!isObject(body) || !Array.isArray(body.user_uuids) || !body.user_uuids.length ||
      body.user_uuids.length > 1000 || !body.user_uuids.every(isUuid) || typeof body.offline_until !== "string") {
    throw new RequestError("Assigned user UUIDs and an offline expiry are required.");
  }
  await approveDevice(getTradingDatabase(), account.uuid, deviceId(request), body.user_uuids, new Date(body.offline_until));
  return { status: "active" };
});

export const updateWorkspaceDeviceStatus = handle(async request => {
  const account = deviceAccount(request);
  const status = isObject(request.body) ? request.body.status : undefined;
  if (status !== "suspended" && status !== "retired") throw new RequestError("Choose suspended or retired.");
  const [device] = await getTradingDatabase().update(devices).set({ status, updated_by: account.uuid, updated_time: new Date() })
    .where(and(eq(devices.uuid, deviceId(request)), inArray(devices.status,
      status === "retired" ? ["pending", "active", "suspended", "retired"] : ["active", "suspended"])))
    .returning({ uuid: devices.uuid, status: devices.status });
  if (!device) throw new RequestError("Device cannot make this status change.", 409);
  return device;
});

export const publishWorkspaceSnapshot = handle(async request => {
  const account = deviceAccount(request);
  const location = isObject(request.body) ? request.body.location_uuid : undefined;
  if (!isUuid(location)) throw new RequestError("A location UUID is required.");
  const { uuid, version } = await createWorkspaceSnapshot(getTradingDatabase(), account.uuid, location);
  return { uuid, version };
});

export const downloadWorkspaceSnapshot = handle(async request => {
  const account = deviceAccount(request);
  const snapshot = await readDeviceSnapshot(getTradingDatabase(), deviceId(request), account.uuid);
  if (!snapshot || (account.role_code === "VENDOR_STAFF" && !account.locations.some(({ id }) => id === snapshot.location_id))) {
    throw new RequestError("Approved workspace snapshot not found.", 404);
  }
  return snapshot;
});

export const acknowledgeWorkspaceSnapshot = handle(async request => {
  const account = deviceAccount(request);
  const snapshot = isObject(request.body) ? request.body.snapshot_uuid : undefined;
  if (!isUuid(snapshot)) throw new RequestError("A snapshot UUID is required.");
  await confirmDeviceSnapshot(getTradingDatabase(), deviceId(request), account.uuid, snapshot);
  return { ready: true };
});

export const issueDeviceLifecycleGrant = handle(async request => {
  const parent = organizationDatabases?.parentForRequest();
  const code = currentOrganizationCode();
  const userUuid = (request as AuthedRequest).auth?.sub;
  const deviceUuid = isObject(request.body) ? request.body.device_uuid : undefined;
  if (!parent || !code || !isUuid(userUuid) || !isUuid(deviceUuid)) throw new RequestError("A vendor session and device UUID are required.");
  const [assignment] = await getTradingDatabase().select({
    until: deviceUsers.offline_until, location: devices.location_id, ready: devices.ready_at,
  }).from(deviceUsers)
    .innerJoin(devices, eq(devices.uuid, deviceUsers.device_id))
    .innerJoin(locations, and(eq(locations.uuid, devices.location_id), eq(locations.is_active, true)))
    .where(and(eq(deviceUsers.device_id, deviceUuid), eq(deviceUsers.user_id, userUuid), isNull(deviceUsers.revoked_at),
      eq(devices.status, "active")));
  const account = deviceAccount(request);
  if (!assignment || (account.role_code === "VENDOR_STAFF" && !account.locations.some(({ id }) => id === assignment.location))) {
    throw new RequestError("Approved device not found.", 404);
  }
  if (!assignment.ready || assignment.until.getTime() + 35 * 86400000 <= Date.now()) {
    throw new RequestError("The device has no live approval.", 403);
  }
  const [vendor] = await parent.select({ uuid: vendors.uuid }).from(vendors).where(eq(vendors.organization_code, code));
  if (!vendor) throw new RequestError("Vendor not found.", 404);
  const expires = assignment.until.getTime() + 35 * 86400000;
  const identity = { vendorUuid: vendor.uuid, deviceUuid, userUuid };
  return { device_grant: signedGrant({ ...identity, expires }), vendor_uuid: vendor.uuid,
    lifecycle_grant: signedGrant({ ...identity, scope: "lifecycle", expires: assignment.until.getTime() + 120 * 86400000 }) };
});

export const deviceLifecycleStatus = handle(async request => {
  const grant = grantFrom(request, true);
  const db = organizationDatabases?.parent;
  if (!db) throw new RequestError("Device status unavailable.", 503);
  const [vendor] = await db.select({ status: vendors.status, expiresAt: vendors.plan_expires_at })
    .from(vendors).where(eq(vendors.uuid, grant.vendorUuid));
  if (!vendor) throw new RequestError("Vendor not found.", 404);
  let status: typeof vendor.status | "read_only" = vendor.status;
  if (vendor.status === "active") {
    const credentials = storedVendorConnection(db, ClusterConnections.fromEnv(process.env));
    const mayTrade = await withVendorDatabase(db, grant.vendorUuid, credentials, async trading => {
      const [approval] = await trading.select({ until: deviceUsers.offline_until, location: devices.location_id,
        role: users.role_code, assignments: users.locations, ready: devices.ready_at }).from(deviceUsers)
        .innerJoin(devices, eq(devices.uuid, deviceUsers.device_id)).innerJoin(users, eq(users.uuid, deviceUsers.user_id))
        .innerJoin(locations, and(eq(locations.uuid, devices.location_id), eq(locations.is_active, true)))
        .where(and(eq(deviceUsers.device_id, grant.deviceUuid), eq(deviceUsers.user_id, grant.userUuid),
          isNull(deviceUsers.revoked_at), eq(devices.status, "active"), eq(users.status, "active")));
      if (!approval || (approval.role !== "VENDOR_OWNER" &&
          (approval.role !== "VENDOR_STAFF" || !approval.assignments.some(({ id }) => id === approval.location)))) {
        return "suspended";
      }
      if (!approval.ready) return "pending";
      return approval.until > new Date() ? "active" : "read_only";
    });
    status = mayTrade === "active" && planIsReadOnly(vendor.expiresAt) ? "read_only" : mayTrade;
  }
  return { vendor_uuid: grant.vendorUuid, device_uuid: grant.deviceUuid, status };
});

export const syncDeviceReceipt = handle(async request => {
  const grant = grantFrom(request);
  const db = organizationDatabases?.parent;
  if (!db) throw new RequestError("Sync unavailable.", 503);
  const envelope = request.body;
  if (!isObject(envelope) || typeof envelope.reference !== "string" || typeof envelope.sequence !== "number" ||
      typeof envelope.version !== "number" || typeof envelope.occurredAt !== "string" || !isObject(envelope.payload) ||
      !receiptKind.enumValues.some(kind => kind === envelope.kind)) throw new RequestError("Invalid upload.");
  const credentials = storedVendorConnection(db, ClusterConnections.fromEnv(process.env));
  const received = await receiveVendorReceipt(db, grant.vendorUuid, credentials, grant, {
    reference: envelope.reference, sequence: envelope.sequence, version: envelope.version,
    occurredAt: envelope.occurredAt, kind: envelope.kind as (typeof receiptKind.enumValues)[number], payload: envelope.payload,
  });
  // Closing a gap can unblock receipts that have already reached the database.
  const results = await processVendorReceipts(db, grant.vendorUuid, credentials, grant.deviceUuid, 32);
  const processed = results.find(result => result.reference === received.reference);
  return processed ? { ...received, status: processed.status } : received;
});

export const readDeviceReceiptStatus = handle(async request => {
  const grant = grantFrom(request);
  const parent = organizationDatabases?.parent;
  if (!parent) throw new RequestError("Sync unavailable.", 503);
  const { reference } = request.params as { reference?: string };
  if (!reference || reference.length > 128) throw new RequestError("Upload not found.", 404);
  const credentials = storedVendorConnection(parent, ClusterConnections.fromEnv(process.env));
  return withVendorDatabase(parent, grant.vendorUuid, credentials, async (db, vendor) => {
    if (vendor.status !== "active") throw new RequestError("Upload not found.", 404);
    const [receipt] = await db.select({
      reference: syncReceipts.reference, status: syncReceipts.status, failure_reason: syncReceipts.failure_reason,
    }).from(syncReceipts)
      .innerJoin(deviceUsers, and(eq(deviceUsers.device_id, syncReceipts.device_id), eq(deviceUsers.user_id, syncReceipts.user_id)))
      .innerJoin(devices, eq(devices.uuid, deviceUsers.device_id))
      .innerJoin(locations, eq(locations.uuid, devices.location_id))
      .innerJoin(users, eq(users.uuid, deviceUsers.user_id))
      .where(and(eq(syncReceipts.reference, reference), eq(syncReceipts.device_id, grant.deviceUuid),
        eq(syncReceipts.user_id, grant.userUuid), isNull(deviceUsers.revoked_at), eq(devices.status, "active"),
        eq(locations.is_active, true), eq(users.status, "active"),
        or(eq(users.role_code, "VENDOR_OWNER"), and(eq(users.role_code, "VENDOR_STAFF"),
          sql`${users.locations} @> jsonb_build_array(jsonb_build_object('id', ${devices.location_id}::text))`))));
    if (!receipt) throw new RequestError("Upload not found.", 404);
    return receipt;
  });
});

async function ownerSession(request: FastifyRequest) {
  const parent = organizationDatabases?.parentForRequest();
  const code = currentOrganizationCode();
  const userUuid = (request as AuthedRequest).auth?.sub;
  if (!parent || !code || !isUuid(userUuid)) throw new RequestError("Vendor access denied.", 403);
  const [owner] = await getTradingDatabase().select({ uuid: users.uuid }).from(users).where(and(
    eq(users.uuid, userUuid), eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active")));
  if (!owner) throw new RequestError("Owner access required.", 403);
  const [vendor] = await parent.select({ uuid: vendors.uuid }).from(vendors).where(eq(vendors.organization_code, code));
  if (!vendor) throw new RequestError("Vendor not found.", 404);
  return { parent, vendorUuid: vendor.uuid, userUuid };
}

export const listHeldReceipts = handle(async request => {
  await ownerSession(request);
  const db = getTradingDatabase();
  const page = parsePage(request.query);
  const scope = and(eq(syncReceipts.status, "needs_attention"),
    inArray(syncReceipts.failure_reason, retryableReceiptFailures));
  const receipts = await db.select({
    uuid: syncReceipts.uuid, reference: syncReceipts.reference, kind: syncReceipts.kind,
    occurred_at: syncReceipts.occurred_at, failure_reason: syncReceipts.failure_reason,
  }).from(syncReceipts).where(scope).orderBy(desc(syncReceipts.id)).limit(page.limit).offset(page.skip);
  return { receipts, pagination: buildPagination(page, await db.$count(syncReceipts, scope)) };
});

export const retryHeldReceipt = handle(async request => {
  const { parent, vendorUuid, userUuid } = await ownerSession(request);
  const { id } = request.params as { id?: string };
  if (!isUuid(id)) throw new RequestError("Upload not found.", 404);
  const note = isObject(request.body) ? request.body.note : undefined;
  if (note !== undefined && (typeof note !== "string" || !note.trim() || note.length > 500)) {
    throw new RequestError("Supply a review reason of up to 500 characters.", 422);
  }
  return reviewHeldVendorReceipt(parent, vendorUuid, storedVendorConnection(parent, ClusterConnections.fromEnv(process.env)),
    id, userUuid, typeof note === "string" ? note.trim() : undefined);
});
