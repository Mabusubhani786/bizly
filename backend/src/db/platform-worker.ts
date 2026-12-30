import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { lstat, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { and, between, eq, gte, inArray, lte, ne, or, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import {
  ownerActivations, plans, platformAuditEvents, platformHealth, platformJobs, purgeReceipts, subscriptionPayments,
  vendorDatabaseCredentials, vendorDeletionRequests, vendorLifecycleEvents, vendorOwners, vendorSites, vendors,
} from "../../drizzle/parent/schema.ts";
import { orders } from "../../drizzle/schema.ts";
import { locations, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { hashToken } from "../helper/token.helper.ts";
import { ClusterConnections, databaseErrorCode, DatabaseSetupError, withClusterLock } from "./database-address.ts";
import { enqueuePlatformJob } from "./platform-operations.ts";
import { lockVendorMutation } from "./vendor-policy.ts";
import { provisionVendor } from "./tenant-provisioning.ts";
import { decryptVendorPassword, encryptVendorPassword, storedVendorConnection, vendorCredentialKey } from "./vendor-credentials.ts";
import { canInviteVendorOwner, issueOwnerActivation, ownerInvitationAccepted } from "./vendor-lifecycle.ts";
import { refreshDeviceSnapshots } from "./device-setup.ts";
import { connectParent, withVendorDatabase, type ParentDb } from "./workflow-connections.ts";
import { eraseVendorImages } from "./vendor-images.ts";
import { acknowledgeVendorProfile, pendingVendorProfile, publishVendorProfile, publishVendorSites } from "./vendor-profile.ts";
import { deliverAccountLinks, deliverInboxNotifications, publishReceiptUpdates, queueDailyRefundReminders, queueTradingNotice, supabaseReceiptBroadcast, type ReceiptBroadcast } from "./workflow-delivery.ts";

const day = 86400000;
type Job = typeof platformJobs.$inferSelect;
type Vendor = typeof vendors.$inferSelect;
type Mail = { to: string; subject: string; text: string; messageId: string };
type Worker = { db: ParentDb; connections: ClusterConnections; frontendOrigin: string; sendMail: (mail: Mail) => Promise<void>;
  broadcast?: ReceiptBroadcast };

function dueKey(kind: string, vendor: Vendor, deadline: Date) {
  return `${kind}:${vendor.uuid}:${deadline.toISOString()}`;
}

export async function schedulePlatformJobs(db: ParentDb, now = new Date()) {
  const due = await db.select().from(vendors).where(or(
    and(eq(vendors.status, "pending_deletion"), lte(vendors.purge_after, new Date(now.getTime() + 5 * day))),
    and(eq(vendors.status, "active"), between(vendors.plan_expires_at, now, new Date(now.getTime() + 7 * day))),
  ));
  for (const vendor of due) {
    if (vendor.status === "pending_deletion" && vendor.purge_after) {
      const deadline = vendor.purge_after;
      await enqueuePlatformJob(db, { key: dueKey("purge", vendor, deadline), kind: "purge", vendor_id: vendor.id, run_after: deadline });
      await enqueuePlatformJob(db, { key: dueKey("purge-warning", vendor, deadline), kind: "notice", vendor_id: vendor.id,
        payload: { notice: "purge_warning", expiresAt: deadline.toISOString() }, run_after: new Date(deadline.getTime() - 5 * day) });
    } else if (vendor.plan_expires_at) {
      const deadline = vendor.plan_expires_at;
      for (const days of [7, 1]) {
        const sendAt = new Date(deadline.getTime() - days * day);
        if (days === 7 && now.getTime() > deadline.getTime() - day) continue;
        await enqueuePlatformJob(db, { key: dueKey("expiry-" + days, vendor, deadline), kind: "notice", vendor_id: vendor.id,
          payload: { notice: "expiry", expiresAt: deadline.toISOString() }, run_after: sendAt });
      }
    }
  }
}

async function claimJob(db: ParentDb, now: Date, jobIds?: readonly number[]): Promise<Job | undefined> {
  return db.transaction(async tx => {
    const [job] = await tx.select().from(platformJobs).where(and(
      jobIds ? inArray(platformJobs.id, jobIds) : undefined,
      or(
        and(eq(platformJobs.status, "queued"), lte(platformJobs.run_after, now)),
        and(eq(platformJobs.status, "running"), lte(platformJobs.lease_until, now)),
      ),
    )).orderBy(platformJobs.run_after, platformJobs.id).limit(1).for("update", { skipLocked: true });
    if (!job) return undefined;
    const [claimed] = await tx.update(platformJobs).set({
      status: "running", attempts: job.attempts + 1, lease: randomUUID(), lease_until: new Date(now.getTime() + 10 * 60000),
    }).where(eq(platformJobs.id, job.id)).returning();
    return claimed;
  });
}

async function eraseVendorFiles(vendorUuid: string) {
  const root = process.env.PLATFORM_VENDOR_FILES_ROOT?.trim();
  if (!root) return;
  const directory = resolve(root, vendorUuid);
  try {
    const info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new DatabaseSetupError("Vendor file directory is not managed.");
    await rm(directory, { recursive: true, force: true });
  } catch (error) {
    if (databaseErrorCode(error) !== "ENOENT") throw error;
  }
}

export async function purgePlatformVendor(worker: Pick<Worker, "db" | "connections">, vendor: Vendor, now = new Date()) {
  await withClusterLock(worker.connections, "bizly:vendor:" + vendor.database_name, catalog =>
    worker.db.transaction(async tx => {
      await lockVendorMutation(tx, vendor.organization_code);
      const [current] = await tx.select().from(vendors).where(eq(vendors.id, vendor.id)).for("update");
      if (!current || current.status !== "pending_deletion" || !current.purge_after || current.purge_after > now) return;
      const [database] = await catalog<{ marker: string | null; owned: boolean }[]>`
        select shobj_description(oid,'pg_database') as marker, pg_has_role(datdba, 'MEMBER') as owned
        from pg_database where datname = ${current.database_name}
      `;
      if (database && (!database.owned || database.marker !== "bizly-managed:" + current.database_name)) {
        throw new DatabaseSetupError("Vendor database ownership could not be verified.");
      }
      if (database && current.database_status === "ready") {
        const [profile] = await withVendorDatabase(tx, current.uuid, storedVendorConnection(worker.db, worker.connections),
          trading => trading.execute<{ code: string }>(sql`select organization_code as code from public.business where business_key = 'business'`));
        if (profile?.code !== current.organization_code) throw new DatabaseSetupError("Vendor database profile could not be verified.");
      }
      if (database) await catalog`drop database ${catalog(current.database_name)} with (force)`;
      await catalog`drop role if exists ${catalog(current.runtime_role)}`;
      await eraseVendorFiles(current.uuid);
      await eraseVendorImages(tx, current);
      const [owner] = await tx.select({ uuid: vendorOwners.uuid }).from(vendorOwners).where(eq(vendorOwners.vendor_id, current.id));
      if (owner) await tx.delete(ownerActivations).where(eq(ownerActivations.owner_id, owner.uuid));
      await tx.delete(vendorSites).where(eq(vendorSites.vendor_id, current.id));
      await tx.delete(vendorOwners).where(eq(vendorOwners.vendor_id, current.id));
      await tx.delete(vendorDatabaseCredentials).where(eq(vendorDatabaseCredentials.vendor_id, current.id));
      await tx.delete(vendorDeletionRequests).where(eq(vendorDeletionRequests.vendor_id, current.id));
      await tx.delete(subscriptionPayments).where(eq(subscriptionPayments.vendor_id, current.id));
      await tx.delete(vendorLifecycleEvents).where(eq(vendorLifecycleEvents.vendor_id, current.id));
      await tx.delete(platformAuditEvents).where(eq(platformAuditEvents.vendor_uuid, current.uuid));
      await tx.delete(platformJobs).where(eq(platformJobs.vendor_id, current.id));
      await tx.insert(purgeReceipts).values({ vendor_uuid: current.uuid, completed_at: now }).onConflictDoNothing();
      await tx.update(vendors).set({
        status: "purged", database_status: "failed", purged_at: now, business_name: "Purged vendor",
        database_name: "bizly_vendor_" + current.uuid.replaceAll("-", ""), runtime_role: "bizly_app_" + current.organization_code,
        organization_details: { country: "", timezone: "UTC", currency_code: "", currency_exponent: 0 },
        plan_expires_at: null, suspended_at: null, restore_status: null,
      }).where(eq(vendors.id, current.id));
    }));
}

async function sendActivation(worker: Worker, job: Job, vendor: Vendor, owner: typeof vendorOwners.$inferSelect) {
  if (!canInviteVendorOwner(vendor) || await ownerInvitationAccepted(worker.db, vendor.id)) return;
  const key = vendorCredentialKey();
  let encrypted = job.payload.token;
  let expiry = job.payload.expiresAt;
  if (!encrypted || !expiry || new Date(expiry) <= new Date()) {
    const raw = randomBytes(32).toString("base64url");
    encrypted = encryptVendorPassword(raw, "activation:" + job.id, key);
    const envelope = encrypted;
    const issued = await issueOwnerActivation(worker.db, job.created_by, owner.uuid, hashToken(raw), async (tx, expires) => {
      const [saved] = await tx.update(platformJobs).set({ payload: { token: envelope, expiresAt: expires.toISOString() } })
        .where(and(eq(platformJobs.id, job.id), eq(platformJobs.lease, job.lease!), eq(platformJobs.status, "running")))
        .returning({ id: platformJobs.id });
      if (!saved) throw new DatabaseSetupError("Activation was superseded.");
    });
    expiry = issued.expiresAt.toISOString();
  }
  const [current] = await worker.db.select({ status: platformJobs.status }).from(platformJobs).where(eq(platformJobs.id, job.id));
  if (current?.status !== "running") return;
  const link = new URL("/activate", worker.frontendOrigin);
  link.searchParams.set("token", decryptVendorPassword(encrypted, "activation:" + job.id, key));
  await worker.sendMail({
    to: owner.email, subject: "Activate your Bizly workspace",
    text: `Activate your Bizly workspace using this link: ${link.toString()}\nThe link expires ${expiry}.`,
    messageId: `<bizly-platform-${job.uuid}@bizly.local>`,
  });
}

const noticeText: Record<string, string> = {
  suspend: "Your Bizly workspace has been suspended.", resume: "Your Bizly workspace is active again.",
  delete: "Your Bizly workspace is pending deletion. It can be restored during the 30-day retention window.",
  restore: "Your Bizly workspace was restored.", plan: "Your Bizly subscription plan changed.",
  expiry: "Your Bizly subscription is approaching expiry.", purge_warning: "Your Bizly workspace is scheduled for permanent deletion.",
};

async function executeJob(worker: Worker, job: Job, now: Date) {
  if (job.vendor_id === null) return;
  const [vendor] = await worker.db.select().from(vendors).where(eq(vendors.id, job.vendor_id));
  if (!vendor || vendor.status === "purged") return;
  if (job.kind === "purge") return purgePlatformVendor(worker, vendor, now);
  const [owner] = await worker.db.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, vendor.id));
  if (!owner) throw new DatabaseSetupError("Vendor Owner is missing.");
  if (job.kind === "provision") {
    if (vendor.status !== "pending" && vendor.status !== "active") return;
    const [plan] = await worker.db.select().from(plans).where(eq(plans.id, vendor.plan_id));
    if (!plan) throw new DatabaseSetupError("The vendor plan is missing.");
    await provisionVendor(worker.connections, {
      business_name: vendor.business_name, planCode: plan.code, organization_details: vendor.organization_details,
      owner: { name: owner.name, email: owner.email, phone: owner.phone }, existingOrganizationCode: vendor.organization_code,
    });
    await worker.db.update(platformJobs).set({ run_after: now })
      .where(and(eq(platformJobs.key, "activation:initial:" + vendor.uuid), eq(platformJobs.status, "queued")));
    return;
  }
  if (job.kind === "activation") return sendActivation(worker, job, vendor, owner);
  const notice = job.payload.notice;
  if (!notice || !noticeText[notice]) throw new DatabaseSetupError("Unknown notice.");
  if (notice === "purge_warning" && (vendor.status !== "pending_deletion" || vendor.purge_after?.toISOString() !== job.payload.expiresAt)) return;
  if (notice === "expiry" && (vendor.status !== "active" || vendor.plan_expires_at?.toISOString() !== job.payload.expiresAt)) return;
  if (notice === "expiry") {
    const credentials = storedVendorConnection(worker.db, worker.connections);
    await withVendorDatabase(worker.db, vendor.uuid, credentials, trading => trading.transaction(tx =>
      queueTradingNotice(tx, "subscription_expiry", job.uuid, { kind: "subscription", id: vendor.uuid })));
  }
  await worker.sendMail({ to: owner.email, subject: "Bizly account update",
    text: noticeText[notice] + (job.payload.expiresAt ? "\n" + job.payload.expiresAt : ""),
    messageId: `<bizly-platform-${job.uuid}@bizly.local>` });
}

export async function processPlatformJob(worker: Worker, now = new Date(), jobIds?: readonly number[]) {
  const job = await claimJob(worker.db, now, jobIds);
  if (!job) return false;
  const lease = and(eq(platformJobs.id, job.id), eq(platformJobs.lease, job.lease!), eq(platformJobs.status, "running"));
  try {
    await executeJob(worker, job, now);
    await worker.db.update(platformJobs).set({
      status: "done", lease: null, lease_until: null, failure: null,
      ...(job.kind === "activation" ? { payload: {} } : {}),
    }).where(lease);
  } catch (error) {
    const smtpStatus = (error as { responseCode?: number }).responseCode;
    const retry = job.kind === "purge" || (job.attempts < 4 && !(smtpStatus && smtpStatus >= 500));
    const minutes = [1, 5, 30][job.attempts - 1] ?? 60;
    await worker.db.update(platformJobs).set({
      status: retry ? "queued" : "failed", lease: null, lease_until: null,
      failure: databaseErrorCode(error) ?? "JOB_FAILED", run_after: new Date(now.getTime() + minutes * 60000),
      ...(!retry && job.kind === "activation" ? { payload: {} } : {}),
    }).where(lease);
  }
  return true;
}

async function sampleTrading(worker: Worker, now: Date) {
  const directory = await worker.db.select({ uuid: vendors.uuid, code: vendors.organization_code }).from(vendors)
    .where(and(or(eq(vendors.status, "active"), eq(vendors.status, "pending")), eq(vendors.database_status, "ready")));
  const credentials = storedVendorConnection(worker.db, worker.connections);
  let orderCount = 0;
  let heldReceipts = 0;
  const orderDays = new Map<string, number>();
  const firstDay = new Date(now);
  firstDay.setUTCHours(0, 0, 0, 0);
  firstDay.setUTCDate(firstDay.getUTCDate() - 59);
  for (const { uuid, code } of directory) {
    const stats = await withVendorDatabase(worker.db, uuid, credentials, async (trading, vendor) => {
      const token = await worker.db.transaction(async tx => {
        await lockVendorMutation(tx, code);
        const [current] = await tx.select().from(vendors).where(and(eq(vendors.uuid, uuid), eq(vendors.database_status, "ready")));
        if (!current || !["pending", "active"].includes(current.status)) return undefined;
        const profile = await pendingVendorProfile(trading);
        if (!profile) return undefined;
        await publishVendorProfile(tx, current, profile);
        const sites = await trading.select().from(locations).where(eq(locations.business_id, profile.uuid));
        await publishVendorSites(tx, current.id, sites);
        return profile.profile_sync_token;
      });
      if (token) await acknowledgeVendorProfile(trading, token);
      if (vendor.status === "active") {
        await refreshDeviceSnapshots(trading);
        await queueDailyRefundReminders(trading, now);
        await deliverInboxNotifications(trading, now);
        await deliverAccountLinks(trading, now, worker.frontendOrigin, worker.sendMail);
        if (worker.broadcast) await publishReceiptUpdates(trading, uuid, worker.broadcast, now);
      }
      return vendor.status === "active" ? {
        orders: await trading.$count(orders),
        held: await trading.$count(syncReceipts, eq(syncReceipts.status, "needs_attention")),
        days: await trading.select({
          day: sql<string>`to_char(${orders.created_time} at time zone 'UTC', 'YYYY-MM-DD')`,
          count: sql<number>`count(*)::integer`,
        }).from(orders).where(and(gte(orders.created_time, firstDay), lte(orders.created_time, now)))
          .groupBy(sql`1`),
      } : { orders: 0, held: 0, days: [] };
    });
    orderCount += stats.orders;
    heldReceipts += stats.held;
    for (const { day, count } of stats.days) orderDays.set(day, (orderDays.get(day) ?? 0) + count);
  }
  const days = Array.from({ length: 60 }, (_, index) => {
    const day = new Date(firstDay);
    day.setUTCDate(day.getUTCDate() + index);
    const label = day.toISOString().slice(0, 10);
    return { day: label, count: orderDays.get(label) ?? 0 };
  });
  const snapshot = { key: "trading", metrics: { orderCount, heldReceipts, days }, measured_at: now };
  await worker.db.insert(platformHealth).values(snapshot).onConflictDoUpdate({ target: platformHealth.key, set: snapshot });
}

export async function refreshPlatformHealth(worker: Worker, now = new Date()) {
  await worker.db.insert(platformHealth).values({ key: "worker", measured_at: now })
    .onConflictDoUpdate({ target: platformHealth.key, set: { measured_at: now } });
  await sampleTrading(worker, now);
}

async function main() {
  const origin = process.env.PLATFORM_FRONTEND_ORIGIN?.trim();
  const smtp = process.env.PLATFORM_SMTP_URL?.trim();
  const from = process.env.PLATFORM_SMTP_FROM?.trim();
  if (!origin || !smtp || !from) throw new DatabaseSetupError("Set PLATFORM_FRONTEND_ORIGIN, PLATFORM_SMTP_URL, and PLATFORM_SMTP_FROM.");
  if (!["http:", "https:"].includes(new URL(origin).protocol) || !["smtp:", "smtps:"].includes(new URL(smtp).protocol)) {
    throw new DatabaseSetupError("Invalid platform worker URL configuration.");
  }
  const workerUrl = process.env.PLATFORM_WORKER_DATABASE_URL;
  const connections = ClusterConnections.fromEnv(workerUrl ? { ...process.env, DATABASE_URL: workerUrl } : process.env);
  const parent = connectParent(connections.urlFor("bizly"));
  const mail = nodemailer.createTransport(smtp, { from });
  const realtimeUrl = process.env.SUPABASE_REALTIME_URL?.trim();
  const realtimeKey = process.env.SUPABASE_REALTIME_SECRET_KEY?.trim();
  if (!!realtimeUrl !== !!realtimeKey) throw new DatabaseSetupError("Set both SUPABASE_REALTIME_URL and SUPABASE_REALTIME_SECRET_KEY.");
  const worker: Worker = { db: parent.db, connections, frontendOrigin: origin, sendMail: async message => { await mail.sendMail(message); },
    ...(realtimeUrl && realtimeKey ? { broadcast: supabaseReceiptBroadcast(realtimeUrl, realtimeKey) } : {}) };
  const abort = new AbortController();
  process.once("SIGTERM", () => abort.abort());
  process.once("SIGINT", () => abort.abort());
  let nextSample = 0;
  let started = false;
  try {
    while (!abort.signal.aborted) {
      const now = new Date();
      try {
        if (now.getTime() >= nextSample) {
          nextSample = now.getTime() + 60000;
          await schedulePlatformJobs(parent.db, now);
          if (!started) {
            console.log("Platform worker is running and checking for jobs.");
            started = true;
          }
          await refreshPlatformHealth(worker, now).catch(error => console.error("Platform health sample failed.", databaseErrorCode(error) ?? "SAMPLE_FAILED"));
        }
        if (await processPlatformJob(worker, now)) continue;
      } catch (error) {
        console.error("Platform worker cycle failed.", databaseErrorCode(error) ?? "WORKER_FAILED");
      }
      await delay(2000, undefined, { signal: abort.signal }).catch(() => undefined);
    }
  } finally {
    mail.close();
    await parent.close();
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(error instanceof DatabaseSetupError ? error.message : "Platform worker failed to start.");
    process.exitCode = 1;
  });
}
