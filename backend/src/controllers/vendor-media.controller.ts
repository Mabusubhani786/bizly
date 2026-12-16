import { and, asc, eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { vendors } from "../../drizzle/parent/schema.ts";
import { currentOrganizationCode, getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { products, users } from "../../drizzle/schema.ts";
import { ClusterConnections } from "../db/database-address.ts";
import { imageKind, listVendorImagePage, profileImageFields, readVendorLogoUpload, signVendorImage, storeVendorImage } from "../db/vendor-images.ts";
import { publishVendorProfile, saveTenantProfile, vendorProfile } from "../db/vendor-profile.ts";
import { storedVendorConnection } from "../db/vendor-credentials.ts";
import { lockVendorMutation } from "../db/vendor-policy.ts";
import { withVendorDatabase, type ParentDb } from "../db/workflow-connections.ts";
import { buildPagination, formatSuccessResponse, parsePage, type ResponsePagination } from "../helper/response-formatter.ts";
import { isObject, isUuid, RequestError, respondToError } from "../helper/rest.controller.ts";
import { requireVendorOwner } from "./business.controller.ts";

type Vendor = typeof vendors.$inferSelect;
type ParentAccess = Pick<ParentDb, "insert" | "select" | "update">;
type Trading = ReturnType<typeof getTradingDatabase>;

function mediaBody(request: FastifyRequest) {
  if (!isObject(request.body)) throw new RequestError("Expected an object.");
  return request.body;
}

function imageId(request: FastifyRequest) {
  const id = (request.params as { imageId?: unknown }).imageId;
  if (!isUuid(id)) throw new RequestError("Image not found.", 404);
  return id;
}

async function findMediaVendor(db: Pick<ParentDb, "select">, identity: { uuid: string } | { code: string }) {
  const [vendor] = await db.select().from(vendors).where("uuid" in identity
    ? eq(vendors.uuid, identity.uuid) : eq(vendors.organization_code, identity.code));
  if (!vendor || vendor.status === "purged") throw new RequestError("Vendor not found.", 404);
  return vendor;
}

async function updateProfile(db: ParentAccess, vendor: Vendor, trading: Trading, input: Record<string, unknown>, actor: string) {
  const logoUpload = readVendorLogoUpload(input);
  if (logoUpload) {
    const { image } = await storeVendorImage(db, vendor, trading, logoUpload, actor);
    input = { ...input, logo_url: image.url };
  }
  const profile = await saveTenantProfile(trading, input, actor);
  await publishVendorProfile(db, vendor, profile);
  return vendorProfile(profile);
}

async function upload(db: ParentAccess, vendor: Vendor, trading: Trading, request: FastifyRequest, actor: string, profileOnly = false) {
  const fields = mediaBody(request);
  const kind = imageKind(fields.kind);
  if (profileOnly && (kind === "staff" || kind === "product")) throw new RequestError("Upload this image from the vendor account.", 403);
  const { image, created } = await storeVendorImage(db, vendor, trading, fields, actor);
  if (!created) return image;
  if (kind === "staff") {
    await trading.update(users).set({ avatar_url: image.url, updated_by: actor })
      .where(and(eq(users.uuid, image.entity_uuid), eq(users.role_code, "VENDOR_STAFF")));
  } else if (kind === "product") {
    await trading.update(products).set({ image_url: image.url, updated_by: actor })
      .where(and(eq(products.uuid, image.entity_uuid), eq(products.is_deleted, false)));
  } else {
    await updateProfile(db, vendor, trading, { [profileImageFields[kind]]: image.url }, actor);
  }
  return image;
}

async function withPlatformProfile(db: ParentDb, uuid: string, run: (parent: ParentAccess, vendor: Vendor, trading: Trading) => Promise<unknown>) {
  const target = await findMediaVendor(db, { uuid });
  return db.transaction(async tx => {
    await lockVendorMutation(tx, target.organization_code);
    const vendor = await findMediaVendor(tx, { uuid });
    if (vendor.database_status !== "ready" || !["active", "pending"].includes(vendor.status)) {
      throw new RequestError("The vendor database must be ready and available before editing its profile.", 409);
    }
    return withVendorDatabase(tx, vendor.uuid, storedVendorConnection(db, ClusterConnections.fromEnv(process.env)),
      trading => run(tx, vendor, trading));
  });
}

export const updatePlatformVendorProfile = (db: ParentDb, uuid: string, request: FastifyRequest, actor: string) =>
  withPlatformProfile(db, uuid, (parent, vendor, trading) => updateProfile(parent, vendor, trading, mediaBody(request), actor));

export const uploadPlatformVendorImage = (db: ParentDb, uuid: string, request: FastifyRequest, actor: string) =>
  withPlatformProfile(db, uuid, (parent, vendor, trading) => upload(parent, vendor, trading, request, actor, true));

export async function readPlatformVendorImages(db: ParentDb, uuid: string, query?: unknown) {
  return listVendorImagePage(db, await findMediaVendor(db, { uuid }), parsePage(query));
}

export async function signPlatformVendorImage(db: ParentDb, uuid: string, request: FastifyRequest) {
  return signVendorImage(db, await findMediaVendor(db, { uuid }), imageId(request));
}

const ownerApi = (action: (db: ParentAccess, vendor: Vendor, trading: Trading, request: FastifyRequest, actor: string) => Promise<unknown>, status = 200) =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const code = currentOrganizationCode();
      const db = organizationDatabases?.parentForRequest();
      if (!code || !db) throw new RequestError("Vendor access denied.", 403);
      const trading = getTradingDatabase();
      const actor = await requireVendorOwner(trading, request);
      const vendor = await findMediaVendor(db, { code });
      const data = await action(db, vendor, trading, request, actor);
      const pagination = isObject(data) ? data.pagination as ResponsePagination | undefined : undefined;
      return reply.code(status).send(formatSuccessResponse({ message: "Success", data, ...(pagination ? { pagination } : {}) }));
    } catch (error) {
      return respondToError(reply, "vendor media", error);
    }
  };

export const updateOwnerVendorProfile = ownerApi((db, vendor, trading, request, actor) =>
  updateProfile(db, vendor, trading, mediaBody(request), actor));
export const uploadOwnerVendorImage = ownerApi(upload, 201);
export const readOwnerVendorImages = ownerApi((db, vendor, _trading, request) => listVendorImagePage(db, vendor, parsePage(request.query)));
export const signOwnerVendorImage = ownerApi((db, vendor, _trading, request) => signVendorImage(db, vendor, imageId(request)));
export const readVendorImageTargets = ownerApi(async (_db, _vendor, trading, request) => {
  const page = parsePage(request.query);
  const staffScope = eq(users.role_code, "VENDOR_STAFF");
  const productScope = eq(products.is_deleted, false);
  const [staff, items, staffCount, itemCount] = await Promise.all([
    trading.select({ uuid: users.uuid, name: users.name, user_name: users.user_name }).from(users)
      .where(staffScope).orderBy(asc(users.name), asc(users.uuid)).limit(page.limit).offset(page.skip),
    trading.select({ uuid: products.uuid, name: products.name, categories: products.categories }).from(products)
      .where(productScope).orderBy(asc(products.name), asc(products.uuid)).limit(page.limit).offset(page.skip),
    trading.$count(users, staffScope), trading.$count(products, productScope),
  ]);
  return { staff, products: items, pagination: buildPagination(page, Math.max(staffCount, itemCount)) };
});
