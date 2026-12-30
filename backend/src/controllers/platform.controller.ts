import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import countryToCurrency, { type Countries } from "country-to-currency";
import { and, eq } from "drizzle-orm";
import { currentOrganizationCode, getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { vendorDeletionRequests, vendors } from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { ClusterConnections, DatabaseSetupError } from "../db/database-address.ts";
import {
  assignPlatformPlan, getPlatformOverview, listPlatformPlans, listPlatformVendors, platformLifecycle,
  platformVendorDetail, recordPlatformPayment, reservePlatformVendor, resendPlatformActivation,
  retryPlatformProvisioning, savePlatformPlan, type PlanInput, type VendorInput,
} from "../db/platform-operations.ts";
import { storedVendorConnection } from "../db/vendor-credentials.ts";
import { activateVendorOwner } from "../db/vendor-lifecycle.ts";
import { lockVendorMutation } from "../db/vendor-policy.ts";
import type { ParentDb } from "../db/workflow-connections.ts";
import { hashPassword } from "../helper/password.helper.ts";
import type { AuthedRequest } from "../helper/auth.guard.ts";
import { formatSuccessResponse, pageCollection, parsePage, type ResponsePagination } from "../helper/response-formatter.ts";
import { isObject, isUuid, RequestError, respondToError } from "../helper/rest.controller.ts";
import { platformMe, platformSignOut, requirePlatformAdmin, type PlatformRequest } from "./platform-auth.controller.ts";
import { businessTypes, parseVendorProfile } from "../db/vendor-profile.ts";
import { imageBodyLimit, readVendorLogoUpload } from "../db/vendor-images.ts";
import { readPlatformVendorImages, signPlatformVendorImage, updatePlatformVendorProfile, uploadPlatformVendorImage } from "./vendor-media.controller.ts";

const platformStatuses = ["pending", "active", "suspended", "pending_deletion", "purged"] as const satisfies readonly (typeof vendors.$inferSelect)["status"][];
const lifecycleActions = ["activate", "suspend", "resume", "delete", "restore"] as const;
const responseWindow: { status: number; milliseconds: number; time: number }[] = [];
const activationAttempts = new Map<string, { count: number; reset: number }>();

export function observePlatformRequest(status: number, milliseconds: number) {
  responseWindow.push({ status, milliseconds, time: Date.now() });
  if (responseWindow.length > 1000) responseWindow.shift();
}

function apiHealth() {
  const recent = responseWindow.filter(item => item.time >= Date.now() - 5 * 60000);
  if (!recent.length) return null;
  const times = recent.map(item => item.milliseconds).sort((a, b) => a - b);
  return { sampled_requests: recent.length, error_rate: recent.filter(item => item.status >= 500).length / recent.length,
    latency_p95_ms: Math.round(times[Math.ceil(times.length * 0.95) - 1]!) };
}

function body(request: FastifyRequest) {
  if (!isObject(request.body)) throw new RequestError("Expected an object.");
  return request.body;
}

function text(value: unknown, label: string, max: number) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new RequestError(`Invalid ${label}.`);
  return value.trim();
}

function integer(value: unknown, label: string, min: number, max = 2147483647) {
  const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof number !== "number" || !Number.isSafeInteger(number) || number < min || number > max) throw new RequestError(`Invalid ${label}.`);
  return number;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (!allowed.some(entry => entry === value)) throw new RequestError(`Invalid ${label}.`);
  return value as T;
}

function date(value: unknown, label: string) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d\d:\d\d)$/.test(value)) throw new RequestError(`Invalid ${label}.`);
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) throw new RequestError(`Invalid ${label}.`);
  return time;
}

function vendorInput(value: Record<string, unknown>): VendorInput {
  const email = text(value.owner_email, "Owner email", 320).toLowerCase();
  const phone = text(value.owner_phone, "Owner phone", 32);
  const country = text(value.country, "country", 2).toUpperCase();
  const currency = countryToCurrency[country as Countries];
  const timezone = text(value.timezone, "time zone", 64);
  const initialSites = value.initial_sites === undefined ? [] : value.initial_sites;
  if (!Array.isArray(initialSites) || initialSites.length > 100 ||
      initialSites.some(site => typeof site !== "string" || !site.trim() || site.trim().length > 200)) {
    throw new RequestError("Enter valid initial site names.");
  }
  const siteNames = initialSites.map(site => (site as string).trim());
  if (new Set(siteNames.map(site => site.toLocaleLowerCase("en"))).size !== siteNames.length) {
    throw new RequestError("Initial site names must be distinct.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[\d ()-]{7,32}$/.test(phone) ||
      phone.replace(/\D/g, "").length < 7 || !/^[A-Z]{2}$/.test(country) || !currency) {
    throw new RequestError("Check the Owner contact, country, and currency.");
  }
  if (value.currency_code !== undefined && text(value.currency_code, "currency", 3).toUpperCase() !== currency) {
    throw new RequestError("Use the default currency for the selected country.");
  }
  const currencyExponent = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); } catch { throw new RequestError("Invalid time zone."); }
  return {
    business_name: text(value.business_name, "business name", 200), owner_name: text(value.owner_name, "Owner name", 200),
    owner_email: email, owner_phone: phone, plan_id: integer(value.plan_id, "plan", 1),
    organization_details: { country, timezone, currency_code: currency, currency_exponent: currencyExponent, setup_required: true,
      ...(siteNames.length ? { initial_sites: siteNames } : {}),
      ...parseVendorProfile(value) },
  };
}

function planInput(value: Record<string, unknown>): PlanInput {
  const code = text(value.code, "plan code", 24).toLowerCase();
  if (!/^[a-z][a-z0-9_]{2,23}$/.test(code) || typeof value.is_active !== "boolean") throw new RequestError("Check plan code and status.");
  const price = value.price_minor == null ? null : integer(value.price_minor, "price", 0, Number.MAX_SAFE_INTEGER);
  const currency = price === null ? null : text(value.price_currency, "price currency", 3).toUpperCase();
  if (currency && !/^[A-Z]{3}$/.test(currency)) throw new RequestError("Invalid price currency.");
  return {
    code, name: text(value.name, "plan name", 150), is_active: value.is_active,
    staff_limit: integer(value.staff_limit, "staff limit", 0), location_limit: integer(value.location_limit, "location limit", 1),
    price_minor: price, price_currency: currency, billing_period: oneOf(value.billing_period, ["monthly", "yearly"], "billing period"),
  };
}

const vendorUuid = (request: FastifyRequest) => {
  const id = (request.params as { id?: unknown })?.id;
  if (!isUuid(id)) throw new RequestError("Vendor not found.", 404);
  return id;
};

const api = (action: (db: ParentDb, request: PlatformRequest) => unknown, status = 200) =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const db = organizationDatabases?.parent;
      if (!db) throw new RequestError("Platform database is unavailable.", 503);
      const data = await action(db, request as PlatformRequest);
      const pagination = isObject(data) ? data.pagination as ResponsePagination | undefined : undefined;
      return reply.code(status).send(formatSuccessResponse({ message: "Success", data, ...(pagination ? { pagination } : {}) }));
    } catch (error) {
      return respondToError(reply, "platform", error instanceof DatabaseSetupError ? new RequestError(error.message, 409) : error);
    }
  };

export function registerPlatformRoutes(server: FastifyInstance, prefix: string) {
  return server.register(async platform => {
    platform.addHook("preHandler", requirePlatformAdmin);
    platform.get("/auth/me", platformMe);
    platform.post("/auth/sign-out", platformSignOut);
    platform.get("/countries", api((_db, request) => {
      const names = new Intl.DisplayNames(["en"], { type: "region" });
      const rows = Object.entries(countryToCurrency).map(([code, currency]) => ({ code, currency, name: names.of(code) ?? code }))
        .sort((left, right) => left.name.localeCompare(right.name, "en"));
      const { data: countries, pagination } = pageCollection(rows, request.query);
      return { countries, pagination };
    }));
    platform.get("/overview", api(async db => ({ ...await getPlatformOverview(db), api_health: apiHealth() })));
    platform.get("/vendors", api((db, request) => {
      const query = isObject(request.query) ? request.query : {};
      const page = parsePage(query);
      const offset = query.page === undefined && query.offset !== undefined ? integer(query.offset, "offset", 0) : undefined;
      return listPlatformVendors(db, {
        ...page,
        ...(offset === undefined ? {} : { skip: offset, page: Math.floor(offset / page.limit) + 1 }),
        search: typeof query.q === "string" ? query.q.trim().slice(0, 150) : "",
        ...(query.status ? { status: oneOf(query.status, platformStatuses, "vendor status") } : {}),
        ...(query.plan_id ? { planId: integer(query.plan_id, "plan", 1) } : {}),
        ...(query.business_type ? { businessType: oneOf(query.business_type, businessTypes, "business type") } : {}),
      });
    }));
    platform.post("/vendors", { bodyLimit: imageBodyLimit }, api((db, request) => {
      const input = body(request);
      if (!isUuid(input.request_id)) throw new RequestError("A request UUID is required.");
      return reservePlatformVendor(db, request.platformActor, vendorInput(input), input.request_id, readVendorLogoUpload(input));
    }, 202));
    platform.get("/vendors/:id", api((db, request) => platformVendorDetail(db, vendorUuid(request))));
    platform.patch("/vendors/:id/profile", { bodyLimit: imageBodyLimit },
      api((db, request) => updatePlatformVendorProfile(db, vendorUuid(request), request, request.platformActor)));
    platform.get("/vendors/:id/images", api((db, request) => readPlatformVendorImages(db, vendorUuid(request), request.query)));
    platform.get("/vendors/:id/images/:imageId/url", api((db, request) => signPlatformVendorImage(db, vendorUuid(request), request)));
    platform.post("/vendors/:id/images", { bodyLimit: imageBodyLimit },
      api((db, request) => uploadPlatformVendorImage(db, vendorUuid(request), request, request.platformActor), 201));
    platform.post("/vendors/:id/retry", api((db, request) => retryPlatformProvisioning(db, request.platformActor, vendorUuid(request)), 202));
    platform.post("/vendors/:id/invite", api((db, request) => resendPlatformActivation(db, request.platformActor, vendorUuid(request)), 202));
    platform.post("/vendors/:id/lifecycle", api((db, request) => {
      const input = body(request);
      return platformLifecycle(db, request.platformActor, vendorUuid(request), oneOf(input.action, lifecycleActions, "action"),
        text(input.reason, "reason", 500), typeof input.confirmation === "string" ? input.confirmation : undefined);
    }));
    platform.post("/vendors/:id/plan", api((db, request) => assignPlatformPlan(db, request.platformActor, vendorUuid(request), integer(body(request).plan_id, "plan", 1))));
    platform.post("/vendors/:id/payments", api((db, request) => {
      const input = body(request);
      const recordedAt = date(input.recorded_at, "payment date");
      const expiresAt = date(input.expires_at, "expiry");
      if (expiresAt < recordedAt) throw new RequestError("Expiry must follow the payment date.");
      return recordPlatformPayment(db, request.platformActor, vendorUuid(request), {
        reference: text(input.reference, "payment reference", 128),
        amount_minor: integer(input.amount_minor, "amount", 0, Number.MAX_SAFE_INTEGER),
        payment_status: oneOf(input.payment_status, ["paid", "unpaid"], "payment status"),
        recorded_at: recordedAt, expires_at: expiresAt,
      });
    }, 201));
    platform.get("/plans", api(async (db, request) => {
      const query = isObject(request.query) ? request.query : {};
      const search = typeof query.q === "string" ? query.q.trim().slice(0, 150).toLowerCase() : "";
      const status = query.status === "active" || query.status === "retired" ? query.status : undefined;
      const results = (await listPlatformPlans(db)).filter(plan =>
        (!status || plan.is_active === (status === "active")) &&
        (!search || [plan.name, plan.code].some(value => value.toLowerCase().includes(search))));
      const { data: plans, pagination } = pageCollection(results, query);
      return { plans, pagination };
    }));
    platform.post("/plans", api((db, request) => savePlatformPlan(db, request.platformActor, planInput(body(request))), 201));
    platform.patch("/plans/:id", api((db, request) => savePlatformPlan(db, request.platformActor, planInput(body(request)),
      integer((request.params as { id?: unknown }).id, "plan", 1))));
  }, { prefix });
}

export async function activateOwner(request: FastifyRequest, reply: FastifyReply) {
  try {
    const now = Date.now();
    const previous = activationAttempts.get(request.ip);
    if (previous && previous.reset > now && previous.count >= 10) throw new RequestError("Try again in a few minutes.", 429);
    if (activationAttempts.size >= 4096) activationAttempts.delete(activationAttempts.keys().next().value!);
    activationAttempts.set(request.ip, previous && previous.reset > now
      ? { count: previous.count + 1, reset: previous.reset } : { count: 1, reset: now + 300000 });
    const parent = organizationDatabases?.parent;
    if (!parent) throw new RequestError("Owner activation is unavailable.", 503);
    const fields = body(request);
    const token = text(fields.token, "activation link", 128);
    const password = fields.password;
    if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password) > 72) {
      throw new RequestError("Choose a password between 8 and 72 bytes.");
    }
    const result = await activateVendorOwner(parent, token, await hashPassword(password),
      storedVendorConnection(parent, ClusterConnections.fromEnv(process.env)));
    const [vendor] = await parent.select({ customer_code: vendors.organization_code }).from(vendors)
      .where(eq(vendors.uuid, result.vendorUuid));
    return reply.send(formatSuccessResponse({ message: "Owner account activated.", data: vendor! }));
  } catch (error) {
    return respondToError(reply, "owner activation", error instanceof DatabaseSetupError ? new RequestError("Activation link is invalid or expired.", 400) : error);
  }
}

export async function requestVendorDeletion(request: FastifyRequest, reply: FastifyReply) {
  try {
    const parent = organizationDatabases?.parent;
    const code = currentOrganizationCode();
    const actor = (request as AuthedRequest).auth?.sub;
    if (!parent || !code || !isUuid(actor)) throw new RequestError("Vendor access denied.", 403);
    const reason = text(body(request).reason, "reason", 500);
    const submitted = await parent.transaction(async tx => {
      await lockVendorMutation(tx, code);
      const [vendor] = await tx.select({ id: vendors.id }).from(vendors).where(and(
        eq(vendors.organization_code, code), eq(vendors.status, "active"), eq(vendors.database_status, "ready"),
      ));
      if (!vendor) throw new RequestError("Vendor is unavailable.", 403);
      const [owner] = await getTradingDatabase().select({ id: users.id }).from(users)
        .where(and(eq(users.uuid, actor), eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active")));
      if (!owner) throw new RequestError("Only the Vendor Owner can request deletion.", 403);
      const [row] = await tx.insert(vendorDeletionRequests).values({ vendor_id: vendor.id, reason, created_by: actor })
        .onConflictDoNothing().returning({ uuid: vendorDeletionRequests.uuid });
      if (!row) throw new RequestError("A deletion request is already open.", 409);
      return row;
    });
    return reply.code(202).send(formatSuccessResponse({ message: "Deletion request submitted.", data: submitted }));
  } catch (error) {
    return respondToError(reply, "deletion request", error);
  }
}
