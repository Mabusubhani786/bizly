import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { currentOrganizationCode, getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { vendors } from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { deviceUsers, devices, receiptKind, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { ClusterConnections, DatabaseSetupError } from "../db/database-address.ts";
import { processVendorReceipt, receiveVendorReceipt, reviewHeldVendorReceipt } from "../db/sync-receipts.ts";
import { ReceiptIssue } from "../db/sync-stock.ts";
import { storedVendorConnection } from "../db/vendor-credentials.ts";
import { planIsReadOnly } from "../db/vendor-policy.ts";
import type { AuthedRequest } from "../helper/auth.guard.ts";
import { formatSuccessResponse } from "../helper/response-formatter.ts";
import { isObject, isUuid, RequestError, respondToError } from "../helper/rest.controller.ts";

type DeviceGrant = { vendorUuid: string; deviceUuid: string; userUuid: string; expires: number };
const signature = (value: string) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Device signing key is unavailable.");
  return createHmac("sha256", secret).update("bizly-device-lifecycle:" + value).digest();
};

function signedGrant(grant: DeviceGrant) {
  const payload = Buffer.from(JSON.stringify(grant)).toString("base64url");
  return payload + "." + signature(payload).toString("base64url");
}

function grantFrom(request: FastifyRequest): DeviceGrant {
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
        !Number.isSafeInteger(grant.expires) || grant.expires <= Date.now()) throw new Error();
    return grant;
  } catch {
    throw new RequestError("Invalid or expired device grant.", 401);
  }
}

const handle = (action: (request: FastifyRequest) => Promise<unknown>) =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      return reply.send(formatSuccessResponse({ message: "Success", data: await action(request) }));
    } catch (error) {
      return respondToError(reply, "device", error instanceof DatabaseSetupError || error instanceof ReceiptIssue
        ? new RequestError(error.message, 409) : error);
    }
  };

export const issueDeviceLifecycleGrant = handle(async request => {
  const parent = organizationDatabases?.parentForRequest();
  const code = currentOrganizationCode();
  const userUuid = (request as AuthedRequest).auth?.sub;
  const deviceUuid = isObject(request.body) ? request.body.device_uuid : undefined;
  if (!parent || !code || !isUuid(userUuid) || !isUuid(deviceUuid)) throw new RequestError("A vendor session and device UUID are required.");
  const [assignment] = await getTradingDatabase().select({ until: deviceUsers.offline_until }).from(deviceUsers)
    .innerJoin(devices, eq(devices.uuid, deviceUsers.device_id))
    .where(and(eq(deviceUsers.device_id, deviceUuid), eq(deviceUsers.user_id, userUuid), isNull(deviceUsers.revoked_at),
      eq(devices.status, "active")));
  if (!assignment || assignment.until <= new Date()) throw new RequestError("The device has no live approval.", 403);
  const [vendor] = await parent.select({ uuid: vendors.uuid }).from(vendors).where(eq(vendors.organization_code, code));
  if (!vendor) throw new RequestError("Vendor not found.", 404);
  const expires = assignment.until.getTime() + 35 * 86400000;
  return { device_grant: signedGrant({ vendorUuid: vendor.uuid, deviceUuid, userUuid, expires }), vendor_uuid: vendor.uuid };
});

export const deviceLifecycleStatus = handle(async request => {
  const grant = grantFrom(request);
  const db = organizationDatabases?.parent;
  if (!db) throw new RequestError("Device status unavailable.", 503);
  const [vendor] = await db.select({ status: vendors.status, expiresAt: vendors.plan_expires_at })
    .from(vendors).where(eq(vendors.uuid, grant.vendorUuid));
  if (!vendor) throw new RequestError("Vendor not found.", 404);
  return { vendor_uuid: grant.vendorUuid, device_uuid: grant.deviceUuid,
    status: vendor.status === "active" && planIsReadOnly(vendor.expiresAt) ? "read_only" : vendor.status };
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
  if (received.status === "applied") return received;
  const processed = await processVendorReceipt(db, grant.vendorUuid, credentials, grant.deviceUuid);
  return processed?.reference === received.reference ? { ...received, status: processed.status } : received;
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
  const receipts = await getTradingDatabase().select({
    uuid: syncReceipts.uuid, reference: syncReceipts.reference, kind: syncReceipts.kind,
    occurred_at: syncReceipts.occurred_at, failure_reason: syncReceipts.failure_reason,
  }).from(syncReceipts).where(and(eq(syncReceipts.status, "needs_attention"),
    inArray(syncReceipts.failure_reason, ["vendor_unavailable", "plan_expired"]))).orderBy(desc(syncReceipts.id)).limit(100);
  return { receipts };
});

export const retryHeldReceipt = handle(async request => {
  const { parent, vendorUuid, userUuid } = await ownerSession(request);
  const { id } = request.params as { id?: string };
  if (!isUuid(id)) throw new RequestError("Upload not found.", 404);
  return reviewHeldVendorReceipt(parent, vendorUuid, storedVendorConnection(parent, ClusterConnections.fromEnv(process.env)), id, userUuid);
});
