import { and, asc, count, desc, eq, ilike, isNull, ne, or, sql } from "drizzle-orm";
import {
  ownerActivations, plans, platformAuditEvents, platformHealth, platformJobs, subscriptionPayments,
  vendorDatabaseCredentials, vendorDeletionRequests, vendorOwners, vendors, type OrganizationDetails,
} from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { RequestError } from "../helper/rest.controller.ts";
import { buildPagination, type PageRequest } from "../helper/response-formatter.ts";
import { hashToken } from "../helper/token.helper.ts";
import { ClusterConnections, vendorDatabaseName, vendorRuntimeRole } from "./database-address.ts";
import { newOrganizationCode } from "./tenant-provisioning.ts";
import { storedVendorConnection } from "./vendor-credentials.ts";
import { canInviteVendorOwner, changeVendorStatus, ownerInvitationAccepted, type VendorLifecycleAction } from "./vendor-lifecycle.ts";
import { lockVendorMutation } from "./vendor-policy.ts";
import { withVendorDatabase, type ParentDb } from "./workflow-connections.ts";
import { storeVendorImage, type readVendorLogoUpload } from "./vendor-images.ts";

type Vendor = typeof vendors.$inferSelect;
type Plan = typeof plans.$inferSelect;
export type PlanInput = Pick<Plan, "code" | "name" | "staff_limit" | "location_limit" | "is_active" | "price_minor" | "price_currency" | "billing_period">;
export type VendorInput = { business_name: string; owner_name: string; owner_email: string; owner_phone: string; plan_id: number; organization_details: OrganizationDetails };
type Job = typeof platformJobs.$inferInsert;

export async function enqueuePlatformJob(db: Pick<ParentDb, "insert">, job: Job) {
  await db.insert(platformJobs).values(job).onConflictDoNothing({ target: platformJobs.key });
}

async function audit(db: Pick<ParentDb, "insert">, actor: string, action: string, vendorUuid: string | null, detail: (typeof platformAuditEvents.$inferInsert)["detail"] = {}) {
  await db.insert(platformAuditEvents).values({ actor_uuid: actor, vendor_uuid: vendorUuid, action, detail, created_by: actor });
}

export const vendorProjection = {
  uuid: vendors.uuid, business_name: vendors.business_name, customer_code: vendors.organization_code,
  status: vendors.status, database_status: vendors.database_status, plan_id: vendors.plan_id, plan_name: plans.name,
  plan_expires_at: vendors.plan_expires_at, purge_after: vendors.purge_after, purged_at: vendors.purged_at,
  restore_status: vendors.restore_status, created_time: vendors.created_time,
  owner_name: vendorOwners.name, owner_email: vendorOwners.email, owner_phone: vendorOwners.phone,
  organization_details: vendors.organization_details,
};

function vendorDirectory(db: Pick<ParentDb, "select">) {
  return db.select(vendorProjection).from(vendors).innerJoin(plans, eq(vendors.plan_id, plans.id))
    .leftJoin(vendorOwners, eq(vendorOwners.vendor_id, vendors.id));
}

export async function listPlatformVendors(db: ParentDb, input: PageRequest & { search: string; status?: Vendor["status"]; planId?: number; businessType?: string }) {
  const filter = and(
    input.status ? eq(vendors.status, input.status) : undefined,
    input.planId ? eq(vendors.plan_id, input.planId) : undefined,
    input.businessType ? sql`${vendors.organization_details}->>'business_type' = ${input.businessType}` : undefined,
    input.search ? or(ilike(vendors.business_name, `%${input.search}%`), ilike(vendors.organization_code, `%${input.search}%`),
      ilike(vendorOwners.email, `%${input.search}%`)) : undefined,
  );
  const rows = await vendorDirectory(db).where(filter).orderBy(desc(vendors.created_time), asc(vendors.uuid))
    .limit(input.limit).offset(input.skip);
  const filtered = vendorDirectory(db).where(filter).as("filtered_vendors");
  const [total] = await db.select({ records: count(),
    active: sql<number>`count(*) filter (where ${filtered.status} = 'active')::integer`,
    provisioning: sql<number>`count(*) filter (where ${filtered.database_status} in ('pending', 'provisioning'))::integer`,
  }).from(filtered);
  const records = total?.records ?? 0;
  return { vendors: rows, more: input.skip + input.limit < records, pagination: buildPagination(input, records),
    summary: { active: total?.active ?? 0, provisioning: total?.provisioning ?? 0 } };
}

export async function platformVendorDetail(db: ParentDb, uuid: string) {
  const [vendor] = await vendorDirectory(db).where(eq(vendors.uuid, uuid));
  if (!vendor) throw new RequestError("Vendor not found.", 404);
  const [target] = await db.select({
    id: vendors.id, database: vendors.database_name, role: vendors.runtime_role,
    connection: sql<string | null>`to_jsonb(${vendorDatabaseCredentials})->>'connection_url'`,
  }).from(vendors).leftJoin(vendorDatabaseCredentials, eq(vendorDatabaseCredentials.vendor_id, vendors.id))
    .where(eq(vendors.uuid, uuid));
  const endpoint = target?.connection && URL.canParse(target.connection) ? new URL(target.connection) : null;
  const database_connection = target ? {
    database: target.database, role: target.role, host: endpoint?.hostname ?? null,
    port: endpoint ? Number(endpoint.port || 5432) : null,
  } : null;
  const [owner] = await db.select({ uuid: vendorOwners.uuid }).from(vendorOwners).where(eq(vendorOwners.vendor_id, target!.id));
  const [activation] = owner ? await db.select({ expires_at: ownerActivations.expires_at, consumed_at: ownerActivations.consumed_at })
    .from(ownerActivations).where(eq(ownerActivations.owner_id, owner.uuid)).orderBy(desc(ownerActivations.id)).limit(1) : [];
  const jobs = await db.select({ kind: platformJobs.kind, status: platformJobs.status, attempts: platformJobs.attempts,
    failure: platformJobs.failure, updated_time: platformJobs.updated_time })
    .from(platformJobs).where(eq(platformJobs.vendor_id, target!.id)).orderBy(desc(platformJobs.id)).limit(25);
  const payments = await db.select({
    id: subscriptionPayments.id, reference: subscriptionPayments.reference, amount_minor: subscriptionPayments.amount_minor,
    payment_status: subscriptionPayments.payment_status, currency_code: subscriptionPayments.currency_code,
    currency_exponent: subscriptionPayments.currency_exponent, recorded_at: subscriptionPayments.recorded_at, expires_at: subscriptionPayments.expires_at,
  }).from(subscriptionPayments).where(eq(subscriptionPayments.vendor_id, target!.id)).orderBy(desc(subscriptionPayments.id)).limit(50);
  const history = await db.select({ action: platformAuditEvents.action, created_time: platformAuditEvents.created_time, detail: platformAuditEvents.detail })
    .from(platformAuditEvents).where(eq(platformAuditEvents.vendor_uuid, uuid)).orderBy(desc(platformAuditEvents.id)).limit(50);
  const [deletion_request] = await db.select({ reason: vendorDeletionRequests.reason, created_time: vendorDeletionRequests.created_time })
    .from(vendorDeletionRequests).where(and(eq(vendorDeletionRequests.vendor_id, target!.id), isNull(vendorDeletionRequests.resolved_at)));
  return { ...vendor, database_connection, activation: activation ?? null, jobs, payments, history, deletion_request: deletion_request ?? null };
}

export async function reservePlatformVendor(
  db: ParentDb, actor: string, input: VendorInput, requestKey: string, logo?: NonNullable<ReturnType<typeof readVendorLogoUpload>>,
) {
  const key = "provision:" + requestKey;
  const fingerprint = hashToken(JSON.stringify(logo ? { ...input, logo: hashToken(logo.content) } : input));
  const database = vendorDatabaseName(input.business_name);
  const uuid = await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const [previous] = await tx.select({ uuid: vendors.uuid, payload: platformJobs.payload }).from(platformJobs)
      .innerJoin(vendors, eq(platformJobs.vendor_id, vendors.id)).where(eq(platformJobs.key, key));
    if (previous) {
      if (previous.payload.fingerprint !== fingerprint) throw new RequestError("Request reference is already used.", 409);
      return previous.uuid;
    }
    const [plan] = await tx.select().from(plans).where(eq(plans.id, input.plan_id)).for("share");
    if (!plan?.is_active) throw new RequestError("Choose an active plan.", 409);
    if ((input.organization_details.initial_sites?.length ?? 1) > plan.location_limit) {
      throw new RequestError("The initial sites exceed the selected plan's location limit.", 409);
    }
    const [vendor] = await tx.insert(vendors).values({
      business_name: input.business_name, organization_details: input.organization_details, plan_id: plan.id,
      organization_code: newOrganizationCode(), database_name: database, runtime_role: vendorRuntimeRole(database),
      created_by: actor,
    }).returning();
    if (!vendor) throw new RequestError("Vendor could not be reserved.", 409);
    const [owner] = await tx.insert(vendorOwners).values({
      vendor_id: vendor.id, email: input.owner_email, name: input.owner_name, phone: input.owner_phone,
      user_name: database + "_owner", created_by: actor,
    }).onConflictDoNothing({ target: vendorOwners.email }).returning({ id: vendorOwners.id });
    if (!owner) throw new RequestError("Owner email is already registered.", 409);
    if (logo) {
      const { image } = await storeVendorImage(tx, vendor, undefined, logo, actor);
      await tx.update(vendors).set({ organization_details: { ...vendor.organization_details, logo_url: image.url } })
        .where(eq(vendors.id, vendor.id));
    }
    await enqueuePlatformJob(tx, { key, kind: "provision", vendor_id: vendor.id, payload: { fingerprint }, created_by: actor });
    await enqueuePlatformJob(tx, {
      key: "activation:initial:" + vendor.uuid, kind: "activation", vendor_id: vendor.id, run_after: new Date("9999-01-01T00:00:00Z"), created_by: actor,
    });
    await audit(tx, actor, "vendor.created", vendor.uuid, { plan_id: plan.id });
    return vendor.uuid;
  });
  return platformVendorDetail(db, uuid);
}

async function findVendor(db: Pick<ParentDb, "select">, uuid: string) {
  const [vendor] = await db.select().from(vendors).where(eq(vendors.uuid, uuid));
  if (!vendor || vendor.status === "purged") throw new RequestError("Vendor not found.", 404);
  return vendor;
}

export async function retryPlatformProvisioning(db: ParentDb, actor: string, uuid: string) {
  const vendor = await findVendor(db, uuid);
  if (vendor.status !== "pending" && vendor.status !== "active") throw new RequestError("This vendor cannot be provisioned.", 409);
  const pending = await db.update(platformJobs).set({ status: "queued", attempts: 0, run_after: new Date(), failure: null, updated_by: actor })
    .where(and(eq(platformJobs.vendor_id, vendor.id), eq(platformJobs.kind, "provision"), eq(platformJobs.status, "failed")))
    .returning({ id: platformJobs.id });
  if (!pending.length) throw new RequestError("There is no failed provisioning job to retry.", 409);
  return platformVendorDetail(db, uuid);
}

export async function resendPlatformActivation(db: ParentDb, actor: string, uuid: string) {
  const vendor = await findVendor(db, uuid);
  await db.transaction(async tx => {
    await lockVendorMutation(tx, vendor.organization_code);
    const current = await findVendor(tx, uuid);
    if (!canInviteVendorOwner(current) || await ownerInvitationAccepted(tx, current.id)) {
      throw new RequestError("The vendor owner cannot be invited in the current state.", 409);
    }
    await tx.update(platformJobs).set({ status: "cancelled", payload: {}, updated_by: actor })
      .where(and(eq(platformJobs.vendor_id, current.id), eq(platformJobs.kind, "activation"), ne(platformJobs.status, "done")));
    await enqueuePlatformJob(tx, { key: "activation:resend:" + crypto.randomUUID(), kind: "activation", vendor_id: current.id, created_by: actor });
    await audit(tx, actor, "vendor.invite_resent", uuid);
  });
  return platformVendorDetail(db, uuid);
}

export async function platformLifecycle(db: ParentDb, actor: string, uuid: string, action: VendorLifecycleAction, reason: string, confirmation?: string, now = new Date()) {
  const vendor = await findVendor(db, uuid);
  if (action === "delete" && confirmation !== vendor.business_name) throw new RequestError("Enter the vendor business name to confirm deletion.");
  await changeVendorStatus(db, uuid, actor, action, reason, now, async (tx, target, state) => {
    await audit(tx, actor, "vendor." + action, uuid, { from: target.status, to: state, reason });
    if (action !== "activate") {
      await enqueuePlatformJob(tx, { key: "notice:" + crypto.randomUUID(), kind: "notice", vendor_id: target.id, payload: { notice: action }, created_by: actor });
    }
    if (action === "delete") {
      await tx.update(vendorDeletionRequests).set({ resolved_at: now })
        .where(and(eq(vendorDeletionRequests.vendor_id, target.id), isNull(vendorDeletionRequests.resolved_at)));
    }
    if (action === "restore" && state === "pending" && target.database_status !== "ready") {
      await tx.update(platformJobs).set({ status: "queued", attempts: 0, run_after: now, failure: null, updated_by: actor })
        .where(and(eq(platformJobs.vendor_id, target.id), eq(platformJobs.kind, "provision"), ne(platformJobs.status, "running")));
    }
  });
  return platformVendorDetail(db, uuid);
}

async function checkPlanUsage(db: Pick<ParentDb, "select">, vendor: Vendor, plan: Pick<PlanInput, "staff_limit" | "location_limit">) {
  if (vendor.database_status !== "ready") return;
  const credentials = storedVendorConnection(db, ClusterConnections.fromEnv(process.env));
  await withVendorDatabase(db, vendor.uuid, credentials, async trading => {
    const staff = await trading.$count(users, and(eq(users.role_code, "VENDOR_STAFF"), ne(users.status, "deactivated")));
    const sites = await trading.$count(locations, eq(locations.is_active, true));
    if (staff > plan.staff_limit || sites > plan.location_limit) {
      throw new RequestError(`This vendor uses ${staff} staff and ${sites} locations. The selected plan is too small.`, 409);
    }
  });
}

export const listPlatformPlans = (db: ParentDb) => db.select().from(plans).orderBy(asc(plans.name));

export async function savePlatformPlan(db: ParentDb, actor: string, input: PlanInput, id?: number) {
  return db.transaction(async tx => {
    if (id === undefined) {
      const [plan] = await tx.insert(plans).values({ ...input, created_by: actor }).returning();
      await audit(tx, actor, "plan.created", null, { plan_id: plan!.id });
      return plan;
    }
    const [existing] = await tx.select().from(plans).where(eq(plans.id, id)).for("update");
    if (!existing) throw new RequestError("Plan not found.", 404);
    if (input.staff_limit < existing.staff_limit || input.location_limit < existing.location_limit) {
      const members = await tx.select().from(vendors).where(and(eq(vendors.plan_id, id), ne(vendors.status, "purged")))
        .orderBy(asc(vendors.organization_code));
      for (const vendor of members) {
        await lockVendorMutation(tx, vendor.organization_code);
        await checkPlanUsage(tx, vendor, input);
      }
    }
    const [plan] = await tx.update(plans).set({ ...input, updated_by: actor }).where(eq(plans.id, id)).returning();
    await audit(tx, actor, "plan.updated", null, { plan_id: id });
    return plan;
  });
}

export async function assignPlatformPlan(db: ParentDb, actor: string, uuid: string, planId: number) {
  const vendor = await findVendor(db, uuid);
  await db.transaction(async tx => {
    const [plan] = await tx.select().from(plans).where(eq(plans.id, planId)).for("share");
    if (!plan?.is_active) throw new RequestError("Choose an active plan.", 409);
    await lockVendorMutation(tx, vendor.organization_code);
    const current = await findVendor(tx, uuid);
    await checkPlanUsage(tx, current, plan);
    if (current.plan_id === plan.id) return;
    await tx.update(vendors).set({ plan_id: plan.id, updated_by: actor }).where(eq(vendors.id, current.id));
    await audit(tx, actor, "vendor.plan_changed", uuid, { old_plan_id: current.plan_id, plan_id: plan.id });
    await enqueuePlatformJob(tx, { key: "plan-change:" + crypto.randomUUID(), vendor_id: current.id, kind: "notice", payload: { notice: "plan" }, created_by: actor });
  });
  return platformVendorDetail(db, uuid);
}

type Payment = Pick<typeof subscriptionPayments.$inferInsert, "reference" | "amount_minor" | "recorded_at" | "expires_at"> & { payment_status: "paid" | "unpaid" };

export async function recordPlatformPayment(db: ParentDb, actor: string, uuid: string, input: Payment) {
  const vendor = await findVendor(db, uuid);
  return db.transaction(async tx => {
    await lockVendorMutation(tx, vendor.organization_code);
    const current = await findVendor(tx, uuid);
    const [payment] = await tx.insert(subscriptionPayments).values({
      ...input, vendor_id: current.id, plan_id: current.plan_id, currency_code: current.organization_details.currency_code,
      currency_exponent: current.organization_details.currency_exponent, created_by: actor,
    }).onConflictDoNothing({ target: subscriptionPayments.reference }).returning();
    if (!payment) {
      const [existing] = await tx.select().from(subscriptionPayments).where(eq(subscriptionPayments.reference, input.reference));
      if (!existing || existing.vendor_id !== current.id || existing.amount_minor !== input.amount_minor ||
          existing.payment_status !== input.payment_status || existing.recorded_at.getTime() !== input.recorded_at.getTime() ||
          existing.expires_at.getTime() !== input.expires_at.getTime()) throw new RequestError("Payment reference is already used.", 409);
      return existing;
    }
    if (payment.payment_status === "paid" && (!current.plan_expires_at || payment.expires_at > current.plan_expires_at)) {
      await tx.update(vendors).set({ plan_expires_at: payment.expires_at, updated_by: actor }).where(eq(vendors.id, current.id));
    }
    await audit(tx, actor, "vendor.subscription_payment", uuid, { payment_id: payment.id, paid: payment.payment_status === "paid" });
    return payment;
  });
}

export async function getPlatformOverview(db: ParentDb) {
  const [vendorStates, planCounts, jobStates, metrics, vendorTypes] = await Promise.allSettled([
    db.select({ status: vendors.status, count: count() }).from(vendors).groupBy(vendors.status),
    db.select({ name: plans.name, count: count(vendors.id) }).from(plans)
      .leftJoin(vendors, and(eq(vendors.plan_id, plans.id), ne(vendors.status, "purged"))).groupBy(plans.id),
    db.select({ kind: platformJobs.kind, status: platformJobs.status, count: count() })
      .from(platformJobs).groupBy(platformJobs.kind, platformJobs.status),
    db.select().from(platformHealth),
    db.select({ type: sql<string | null>`nullif(${vendors.organization_details}->>'business_type', '')`, count: count() })
      .from(vendors).where(ne(vendors.status, "purged")).groupBy(sql`1`),
  ]);
  const rows = metrics.status === "fulfilled" ? metrics.value : [];
  const updated = (key: string) => rows.find(row => row.key === key && Date.now() - row.measured_at.getTime() <= 180000);
  const trading = updated("trading")?.metrics;
  const { orderCount, heldReceipts, days } = trading ?? {};
  const orderActivity = Array.isArray(days) ? days.flatMap(row => {
    if (!row || typeof row !== "object" || !("day" in row) || !("count" in row)) return [];
    const { day, count } = row;
    return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && typeof count === "number" &&
      Number.isSafeInteger(count) && count >= 0 ? [{ day, count }] : [];
  }).slice(-60) : [];
  return {
    vendors: vendorStates.status === "fulfilled" ? vendorStates.value : null,
    plans: planCounts.status === "fulfilled" ? planCounts.value : null,
    jobs: jobStates.status === "fulfilled" ? jobStates.value : null,
    order_activity: orderActivity,
    vendor_types: vendorTypes.status === "fulfilled" ? vendorTypes.value : [],
    worker_available: Boolean(updated("worker")),
    trading: typeof orderCount === "number" && Number.isSafeInteger(orderCount) && orderCount >= 0 &&
      typeof heldReceipts === "number" && Number.isSafeInteger(heldReceipts) && heldReceipts >= 0
      ? { orderCount, heldReceipts } : null,
    uptime_seconds: Math.floor(process.uptime()),
  };
}
