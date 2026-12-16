import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { vendorTemplates } from "../../drizzle/parent/schema.ts";
import { business, categories } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { formatSuccessResponse, pageCollection } from "../helper/response-formatter.ts";
import { RequestError, respondToError } from "../helper/rest.controller.ts";
import { tenantAccount } from "../router/tenant-access.ts";

function owner(request: FastifyRequest) {
  const account = tenantAccount(request);
  if (account?.role_code !== "VENDOR_OWNER") throw new RequestError("Owner access required.", 403);
  return account.uuid;
}

export async function listVendorTemplates(request: FastifyRequest, reply: FastifyReply) {
  try {
    owner(request);
    const parent = organizationDatabases?.parent;
    if (!parent) throw new RequestError("Vendor templates are unavailable.", 503);
    const templates = await parent.selectDistinctOn([vendorTemplates.code], {
      code: vendorTemplates.code, version: vendorTemplates.version, defaults: vendorTemplates.defaults,
    }).from(vendorTemplates).where(eq(vendorTemplates.is_active, true)).orderBy(asc(vendorTemplates.code), desc(vendorTemplates.version));
    return reply.send(formatSuccessResponse({ message: "Templates fetched.", ...pageCollection(templates, request.query) }));
  } catch (error) { return respondToError(reply, "templates", error); }
}

export async function applyVendorTemplate(request: FastifyRequest, reply: FastifyReply) {
  try {
    const actor = owner(request);
    const parent = organizationDatabases?.parentForRequest();
    if (!parent) throw new RequestError("Vendor templates are unavailable.", 503);
    const { code } = request.params as { code?: string };
    if (!code || !/^[a-z_]{1,32}$/.test(code)) throw new RequestError("Template not found.", 404);
    const [template] = await parent.select().from(vendorTemplates)
      .where(and(eq(vendorTemplates.code, code), eq(vendorTemplates.is_active, true))).orderBy(desc(vendorTemplates.version)).limit(1);
    const names = template?.defaults.categories;
    if (!Array.isArray(names) || names.length > 50 || names.some(name => typeof name !== "string" || !name.trim() || name.length > 150)) {
      throw new RequestError("Template not found or invalid.", 404);
    }
    const created = names.length ? await getTradingDatabase().insert(categories).values(
      [...new Set(names.map(name => String(name).trim()))].map(name => ({ name, created_by: actor })))
      .onConflictDoNothing({ target: categories.name, where: sql`not ${categories.is_deleted}` }).returning({ uuid: categories.uuid }) : [];
    return reply.send(formatSuccessResponse({ message: "Template categories applied.", data: { categories_added: created.length } }));
  } catch (error) { return respondToError(reply, "templates", error); }
}

export async function completeVendorSetup(request: FastifyRequest, reply: FastifyReply) {
  try {
    const actor = owner(request);
    await getTradingDatabase().transaction(async tx => {
      const [profile] = await tx.select().from(business).where(eq(business.business_key, "business")).for("update");
      if (!profile) throw new RequestError("Business profile not found.", 404);
      const [site] = await tx.select({ id: locations.id }).from(locations).where(and(
        eq(locations.business_id, profile.uuid), eq(locations.is_active, true), eq(locations.is_default, true),
      ));
      if (!site || !profile.name.trim() || !profile.payment_methods.length) {
        throw new RequestError("Set a business name, active default location, and payment methods first.", 409);
      }
      await tx.update(business).set({ setup_completed: true, updated_time: new Date(), updated_by: actor }).where(eq(business.uuid, profile.uuid));
    });
    return reply.send(formatSuccessResponse({ message: "Workspace setup complete.", data: { setup_completed: true } }));
  } catch (error) { return respondToError(reply, "workspace setup", error); }
}
