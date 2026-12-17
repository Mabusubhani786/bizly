import { createHash } from "node:crypto";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { vendors } from "../../drizzle/parent/schema.ts";
import { auditEvents, users } from "../../drizzle/schema.ts";
import { cashSessions, devices, deviceUsers, locations, receiptKind, reconciliationExceptions, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { databaseErrorCode, DatabaseSetupError } from "./database-address.ts";
import { lockCashSession, postCashMovement } from "./sync-cash.ts";
import { int, text, uuid } from "./sync-input.ts";
import { applyOrderReceipt } from "./sync-orders.ts";
import { applyStock, flagReceipt, ReceiptIssue, type Receipt } from "./sync-stock.ts";
import { withVendorDatabase, type ParentDb, type ParentQueries, type TradingDb, type TradingTransaction } from "./workflow-connections.ts";
import { planIsReadOnly } from "./vendor-policy.ts";

type VendorConnection = Parameters<typeof withVendorDatabase>[2];
type Kind = (typeof receiptKind.enumValues)[number];
type Device = typeof devices.$inferSelect;
type User = typeof users.$inferSelect;
type Assignment = typeof deviceUsers.$inferSelect;
type Vendor = Parameters<Parameters<typeof withVendorDatabase>[3]>[1];
type Binding = { deviceUuid: string; userUuid: string };
export const retryableReceiptFailures = ["vendor_unavailable", "plan_expired", "user_unavailable", "location_unavailable", "device_unavailable", "device_clock"];
type Envelope = {
  reference: string; sequence: number; version: number; kind: Kind; occurredAt: string; payload: Record<string, unknown>;
};

function canonical(value: unknown, depth = 0): string {
  if (depth > 24) throw new DatabaseSetupError("Sync record nesting exceeds the supported limit.");
  if (Array.isArray(value)) return "[" + value.map((item) => canonical(item, depth + 1)).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => JSON.stringify(key) + ":" + canonical(item, depth + 1)).join(",") + "}";
  }
  if (value === null || typeof value === "string" || typeof value === "boolean" ||
      (typeof value === "number" && Number.isFinite(value))) return JSON.stringify(value);
  throw new DatabaseSetupError("Sync records must contain JSON values.");
}

async function receiptGate(tx: TradingTransaction, vendor: Vendor, device: Device, user: User, assignment: Assignment, occurredAt: Date, now: Date) {
  if (vendor.status !== "active") return "vendor_unavailable";
  if (planIsReadOnly(vendor.plan_expires_at, now) && planIsReadOnly(vendor.plan_expires_at, occurredAt)) return "plan_expired";
  if (device.status !== "active" || !device.ready_at) return "device_unavailable";
  if (user.status !== "active" || !["VENDOR_OWNER", "VENDOR_STAFF"].includes(user.role_code) || assignment.revoked_at) {
    return "user_unavailable";
  }
  const [site] = await tx.select({ uuid: locations.uuid }).from(locations)
    .where(and(eq(locations.uuid, device.location_id), eq(locations.is_active, true))).for("share");
  if (!site || (user.role_code === "VENDOR_STAFF" && !user.locations.some((location) => location.id === device.location_id))) {
    return "location_unavailable";
  }
  if (occurredAt > assignment.offline_until || occurredAt < device.ready_at) return "offline_grant_invalid";
  return null;
}

async function deviceAndUser(tx: TradingTransaction, binding: Binding) {
  const [device] = await tx.select().from(devices).where(eq(devices.uuid, binding.deviceUuid)).for("update");
  const [assignment] = await tx.select().from(deviceUsers).where(and(
    eq(deviceUsers.device_id, binding.deviceUuid), eq(deviceUsers.user_id, binding.userUuid),
  ));
  const [user] = await tx.select().from(users).where(eq(users.uuid, binding.userUuid));
  return { device, user, assignment };
}

async function receive(tx: TradingTransaction, vendor: Vendor, binding: Binding, event: Envelope) {
  const occurredAt = new Date(event.occurredAt);
  if (!event.reference || event.reference.startsWith("conflict:") || event.reference.length > 128 || !Number.isInteger(event.sequence) ||
      event.sequence <= 0 || event.sequence > 2147483647 ||
      !Number.isInteger(event.version) || event.version <= 0 || event.version > 2147483647 ||
      !receiptKind.enumValues.includes(event.kind) || !Number.isFinite(occurredAt.getTime()) ||
      !event.payload || typeof event.payload !== "object" || Array.isArray(event.payload)) {
    throw new DatabaseSetupError("Invalid sync envelope.");
  }
  const fingerprint = canonical({ ...event, occurredAt: occurredAt.toISOString(), userUuid: binding.userUuid });
  if (Buffer.byteLength(fingerprint) > 256 * 1024) throw new DatabaseSetupError("Sync record is too large.");
  const hash = createHash("sha256").update(fingerprint).digest("hex");
  const { device, user, assignment } = await deviceAndUser(tx, binding);
  if (!device || !user || !assignment) throw new DatabaseSetupError("Device and user assignment could not be verified.");
  const now = new Date();
  const reason = await receiptGate(tx, vendor, device, user, assignment, occurredAt, now);
  const [inserted] = await tx.insert(syncReceipts).values({
    reference: event.reference, device_id: device.uuid, location_id: device.location_id, user_id: user.uuid,
    sequence: event.sequence, version: event.version, kind: event.kind, payload: event.payload,
    occurred_at: occurredAt, content_hash: hash, created_by: user.uuid,
    status: reason ? "needs_attention" : "received", failure_reason: reason,
  }).onConflictDoNothing().returning();
  if (inserted) {
    await tx.update(devices).set({ last_received_at: now }).where(eq(devices.id, device.id));
    if (reason) await flagReceipt(tx, inserted, reason, { reference: event.reference });
    return { reference: inserted.reference, status: inserted.status, duplicate: false };
  }
  const [atSequence] = await tx.select().from(syncReceipts).where(and(
    eq(syncReceipts.device_id, device.uuid), eq(syncReceipts.sequence, event.sequence),
  ));
  const [byReference] = await tx.select().from(syncReceipts).where(eq(syncReceipts.reference, event.reference));
  const existing = atSequence ?? byReference;
  if (existing?.device_id === device.uuid && existing.content_hash === hash) {
    return { reference: event.reference, status: existing.status, duplicate: true };
  }
  if (!atSequence) {
    // Reserve the conflicting sequence as held so a legitimate later upload can still advance.
    await tx.insert(syncReceipts).values({
      reference: "conflict:" + createHash("sha256").update(device.uuid + ":" + hash).digest("hex"),
      device_id: device.uuid, location_id: device.location_id, user_id: user.uuid,
      sequence: event.sequence, version: event.version, kind: event.kind, payload: event.payload,
      occurred_at: occurredAt, content_hash: hash, status: "needs_attention", failure_reason: "device_reference_conflict",
    }).onConflictDoNothing();
  }
  await tx.insert(reconciliationExceptions).values({
    kind: "device_reference_conflict", receipt_id: existing?.uuid ?? null,
    dedupe_key: "device_reference_conflict:" + device.uuid + ":" + event.reference + ":" + hash,
    detail: { event, deviceUuid: device.uuid, userUuid: user.uuid, contentHash: hash },
  }).onConflictDoNothing();
  return { reference: event.reference, status: "needs_attention" as const, duplicate: false };
}

/** Binding must be established by the authentication layer, never supplied by the sync payload. */
export function receiveVendorReceipt(parent: ParentDb, vendorUuid: string, credentials: VendorConnection, binding: Binding, event: Envelope) {
  return withVendorDatabase(parent, vendorUuid, credentials, (db, vendor) =>
    db.transaction((tx) => receive(tx, vendor, binding, event)));
}

async function apply(tx: TradingTransaction, receipt: Receipt, user: User) {
  const data = receipt.payload;
  switch (receipt.kind) {
    case "sale": case "payment": case "settlement": case "complete": case "cancel": case "return":
      return applyOrderReceipt(tx, receipt, user);
    case "stock_movement": case "stock_count": {
      if (user.role_code !== "VENDOR_OWNER" && !user.permissions.includes("tenant.inventory.adjust")) {
        throw new ReceiptIssue("stock_permission", "Stock adjustment permission required.");
      }
      const product = uuid(data.productUuid, "product UUID");
      const reason = text(data.reason, "movement reason", 200);
      const value = receipt.kind === "stock_count" ? { counted: int(data.counted, "stock count") } :
        { delta: int(data.delta, "stock delta", -2147483647) };
      if ("delta" in value && value.delta === 0) throw new ReceiptIssue("invalid_stock_delta", "Stock delta must be nonzero.");
      return applyStock(tx, receipt, product, value, reason);
    }
    case "cash_open": {
      const drawer = text(data.drawer, "drawer", 64);
      const inserted = await tx.insert(cashSessions).values({
        location_id: receipt.location_id, drawer, reference: receipt.reference, opened_by: receipt.user_id,
        opened_at: receipt.occurred_at, opening_minor: int(data.openingMinor, "opening float", 0, Number.MAX_SAFE_INTEGER),
        created_by: receipt.user_id,
      }).onConflictDoNothing().returning({ id: cashSessions.id });
      if (!inserted.length) throw new ReceiptIssue("cash_drawer_open", "Drawer already has an open session.");
      return;
    }
    case "cash_movement": {
      const kind = data.direction;
      if (kind !== "in" && kind !== "out") throw new ReceiptIssue("invalid_cash_movement", "Cash direction must be in or out.");
      const amount = int(data.amountMinor, "cash amount", 1, Number.MAX_SAFE_INTEGER);
      return postCashMovement(tx, receipt, text(data.session, "cash session"), kind, kind === "in" ? amount : -amount,
        text(data.reason, "cash movement reason", 500));
    }
    case "cash_close": {
      const session = await lockCashSession(tx, receipt, text(data.session, "cash session"));
      if (session.closed_at) throw new ReceiptIssue("cash_session_closed", "The drawer is already closed.");
      if (user.role_code !== "VENDOR_OWNER" && session.opened_by !== receipt.user_id) {
        throw new ReceiptIssue("cash_close_permission", "Only the opener or an Owner can close this session.");
      }
      await tx.update(cashSessions).set({
        closed_at: receipt.occurred_at, closed_by: receipt.user_id, updated_by: receipt.user_id,
        counted_minor: int(data.countedMinor, "counted cash", 0, Number.MAX_SAFE_INTEGER),
        note: data.note === undefined ? null : text(data.note, "close note", 500),
      }).where(eq(cashSessions.id, session.id));
      return;
    }
  }
}

async function processNext(db: TradingDb, vendor: Vendor, deviceUuid: string) {
  return db.transaction(async (tx) => {
    const [device] = await tx.select().from(devices).where(eq(devices.uuid, deviceUuid)).for("update");
    if (!device) return undefined;
    const [receipt] = await tx.select().from(syncReceipts).where(and(
      eq(syncReceipts.device_id, deviceUuid), eq(syncReceipts.sequence, device.last_resolved_sequence + 1),
    )).for("update");
    if (!receipt) return undefined;
    let status = receipt.status;
    if (status === "received") {
      const [user] = await tx.select().from(users).where(eq(users.uuid, receipt.user_id));
      const [assignment] = await tx.select().from(deviceUsers).where(and(
        eq(deviceUsers.device_id, deviceUuid), eq(deviceUsers.user_id, receipt.user_id),
      ));
      try {
        if (!user || !assignment) throw new ReceiptIssue("user_unavailable", "Device assignment is unavailable.");
        const reason = await receiptGate(tx, vendor, device, user, assignment, receipt.occurred_at, new Date());
        if (reason) throw new ReceiptIssue(reason, "Vendor, device or user status requires review.");
        if (receipt.version !== 1) throw new ReceiptIssue("unsupported_receipt_version", "Record version is not supported.");
        if (receipt.occurred_at.getTime() > Date.now() + 300000) {
          throw new ReceiptIssue("device_clock", "Check the timestamp of this device record.");
        }
        // A malformed business operation cannot leave half an applied sale or movement.
        await tx.transaction(async (savepoint) => {
          await apply(savepoint, receipt, user);
          await savepoint.insert(auditEvents).values({
            actor: { id: user.uuid, name: user.name ?? "Staff", role: user.role_code },
            action: "sync." + receipt.kind,
            entity: { type: "sync_receipt", id: receipt.uuid },
            after: { reference: receipt.reference, deviceUuid }, created_by: user.uuid,
          });
        });
        status = "applied";
        await tx.update(syncReceipts).set({ status, applied_at: new Date() }).where(eq(syncReceipts.id, receipt.id));
      } catch (error) {
        const sqlState = databaseErrorCode(error);
        const issue = error instanceof ReceiptIssue ? error : sqlState === "22003" || sqlState === "23514"
          ? new ReceiptIssue("invalid_record_value", "Recorded values exceed the supported range or violate a trading rule.") : null;
        if (!issue) throw error;
        status = "needs_attention";
        await flagReceipt(tx, receipt, issue.kind, { reason: issue.message });
        await tx.update(syncReceipts).set({ status, failure_reason: issue.kind }).where(eq(syncReceipts.id, receipt.id));
      }
    }
    await tx.update(devices).set({ last_resolved_sequence: receipt.sequence }).where(eq(devices.id, device.id));
    return { reference: receipt.reference, status };
  });
}

export function processVendorReceipts(parent: ParentDb, vendorUuid: string, credentials: VendorConnection, deviceUuid: string, limit: number) {
  return parent.transaction(async (tx) => {
    // Serialize receipt application with parent lifecycle transitions while the tenant transaction commits.
    const [vendor] = await tx.select({ id: vendors.id }).from(vendors)
      .where(eq(vendors.uuid, vendorUuid)).for("share");
    if (!vendor) throw new DatabaseSetupError("Vendor database is unavailable.");
    return withVendorDatabase(tx, vendorUuid, credentials, async (db, current) => {
      const results = [];
      for (let index = 0; index < limit; index++) {
        const receipt = await processNext(db, current, deviceUuid);
        if (!receipt) break;
        results.push(receipt);
      }
      return results;
    });
  });
}

export async function processVendorReceipt(parent: ParentDb, vendorUuid: string, credentials: VendorConnection, deviceUuid: string) {
  return (await processVendorReceipts(parent, vendorUuid, credentials, deviceUuid, 1))[0];
}

export async function reviewHeldVendorReceipt(parent: ParentQueries, vendorUuid: string, credentials: VendorConnection,
  receiptUuid: string, ownerUuid: string, note = "Owner reviewed the restored workspace access.") {
  return parent.transaction(async parentTx => {
    const [target] = await parentTx.select({ id: vendors.id }).from(vendors).where(eq(vendors.uuid, vendorUuid)).for("share");
    if (!target) throw new DatabaseSetupError("Vendor database is unavailable.");
    return withVendorDatabase(parentTx, vendorUuid, credentials, (db, vendor) => db.transaction(async tx => {
      const [owner] = await tx.select({ uuid: users.uuid }).from(users).where(and(eq(users.uuid, ownerUuid),
        eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active")));
      if (!owner || vendor.status !== "active") throw new DatabaseSetupError("An active Vendor Owner must review the upload.");
      const [candidate] = await tx.select({ deviceUuid: syncReceipts.device_id, userUuid: syncReceipts.user_id })
        .from(syncReceipts).where(eq(syncReceipts.uuid, receiptUuid));
      if (!candidate) throw new DatabaseSetupError("Upload not found.");
      const { device, user, assignment } = await deviceAndUser(tx, candidate);
      const [receipt] = await tx.select().from(syncReceipts).where(eq(syncReceipts.uuid, receiptUuid)).for("update");
      if (receipt?.status === "applied") return { reference: receipt.reference, status: "applied" };
      if (!receipt || receipt.status !== "needs_attention" || !retryableReceiptFailures.includes(receipt.failure_reason ?? "") ||
          !device || !user || !assignment || receipt.sequence > device.last_resolved_sequence + 1 || receipt.version !== 1 ||
          await receiptGate(tx, vendor, device, user, assignment, receipt.occurred_at, new Date()) || receipt.occurred_at.getTime() > Date.now() + 300000) {
        throw new DatabaseSetupError("This upload still requires review or has an unresolved predecessor.");
      }
      await apply(tx, receipt, user);
      const now = new Date();
      await tx.update(syncReceipts).set({ status: "applied", applied_at: now, failure_reason: null }).where(eq(syncReceipts.id, receipt.id));
      await tx.update(reconciliationExceptions).set({ resolved_at: now, resolved_by: ownerUuid, resolution: note })
        .where(and(eq(reconciliationExceptions.receipt_id, receipt.uuid), isNull(reconciliationExceptions.resolved_at),
          inArray(reconciliationExceptions.kind, retryableReceiptFailures)));
      await tx.insert(auditEvents).values({
        actor: { id: ownerUuid, name: "Vendor Owner", role: "VENDOR_OWNER" },
        action: "sync.review_applied", entity: { type: "sync_receipt", id: receipt.uuid },
        before: { status: receipt.status, reason: receipt.failure_reason },
        after: { status: "applied", note }, created_by: ownerUuid,
      });
      if (device.last_resolved_sequence < receipt.sequence) {
        await tx.update(devices).set({ last_resolved_sequence: receipt.sequence }).where(eq(devices.id, device.id));
      }
      return { reference: receipt.reference, status: "applied" };
    }));
  });
}
