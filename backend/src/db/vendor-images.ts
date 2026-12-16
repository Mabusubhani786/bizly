import { createHash } from "node:crypto";
import { and, count, desc, eq, or } from "drizzle-orm";
import { imageKinds, images, vendorOwners, vendors } from "../../drizzle/parent/schema.ts";
import { categories, products, users } from "../../drizzle/schema.ts";
import { isUuid, RequestError } from "../helper/rest.controller.ts";
import { buildPagination, type PageRequest } from "../helper/response-formatter.ts";
import type { ParentDb, TradingDb } from "./workflow-connections.ts";
import { supabaseS3, supabaseS3Config } from "./supabase-s3.ts";
import { ensureVendorImageBucket, imageBucket, json, maxImageBytes, objectKey, storage } from "./vendor-storage.ts";

type Vendor = typeof vendors.$inferSelect;
type Image = typeof images.$inferSelect;
type ImageKind = typeof imageKinds[number];
export const imageBodyLimit = Math.ceil(maxImageBytes / 3) * 4 + 4096;
export const profileImageFields = {
  logo: "logo_url", owner: "owner_image_url", background: "background_image_url",
} as const;

export function readVendorLogoUpload(values: Record<string, unknown>) {
  if (!Object.hasOwn(values, "logo_upload")) return undefined;
  if (typeof values.logo_upload !== "string" || !isUuid(values.request_id)) {
    throw new RequestError("Invalid vendor logo upload.");
  }
  if (values.logo_url) throw new RequestError("Choose one source for the vendor logo.");
  return { kind: "logo", request_id: values.request_id, content: values.logo_upload };
}

function imageBytes(value: unknown) {
  if (typeof value !== "string" || value.length > Math.ceil(maxImageBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new RequestError("Choose an image of up to 5 MB.");
  }
  const bytes = Buffer.from(value, "base64");
  if (bytes.length > maxImageBytes || bytes.toString("base64") !== value) throw new RequestError("Invalid image upload.");
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { bytes, type: "image/png", extension: "png" };
  if (bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return { bytes, type: "image/jpeg", extension: "jpg" };
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    return { bytes, type: "image/webp", extension: "webp" };
  }
  throw new RequestError("Choose a JPEG, PNG, or WebP image.");
}

export function imageKind(value: unknown): ImageKind {
  const kind = imageKinds.find(entry => entry === value);
  if (!kind) throw new RequestError("Invalid image type.");
  return kind;
}

export async function listVendorImages(db: Pick<ParentDb, "select">, vendor: Vendor) {
  return db.select().from(images).where(eq(images.vendor_id, vendor.id)).orderBy(desc(images.id));
}

export async function listVendorImagePage(db: Pick<ParentDb, "select">, vendor: Vendor, page: PageRequest) {
  const scope = eq(images.vendor_id, vendor.id);
  const rows = await db.select().from(images).where(scope).orderBy(desc(images.id)).limit(page.limit).offset(page.skip);
  const [total] = await db.select({ records: count() }).from(images).where(scope);
  return { images: rows, pagination: buildPagination(page, total?.records ?? 0) };
}

export async function signVendorImage(db: Pick<ParentDb, "select">, vendor: Vendor, id: string) {
  const [image] = await db.select().from(images).where(and(eq(images.vendor_id, vendor.id), eq(images.uuid, id)));
  if (!image) throw new RequestError("Image not found.", 404);
  const s3 = supabaseS3Config();
  if (s3) return { url: await supabaseS3(s3).sign(image.bucket, image.object_path) };
  const client = storage();
  const response = await client.request("/object/sign/" + objectKey(image.bucket, image.object_path), json({ expiresIn: 300 }));
  if (!response.ok) throw new RequestError("Image is temporarily unavailable.", 503);
  const { signedURL } = await response.json() as { signedURL?: string };
  if (!signedURL?.startsWith("/object/sign/")) throw new RequestError("Image is temporarily unavailable.", 503);
  return { url: client.base + signedURL };
}

export async function storeVendorImage(
  db: Pick<ParentDb, "insert" | "select">, vendor: Vendor, trading: TradingDb | undefined,
  input: Record<string, unknown>, actor: string,
) {
  const kind = imageKind(input.kind);
  const requestId = input.request_id;
  if (!isUuid(requestId)) throw new RequestError("An image request UUID is required.");
  const file = imageBytes(input.content);
  let entity = vendor.uuid;
  let folder = `profile_images/${kind}`;
  if (kind === "owner") {
    const [owner] = await db.select({ uuid: vendorOwners.uuid }).from(vendorOwners).where(eq(vendorOwners.vendor_id, vendor.id));
    if (!owner) throw new RequestError("Vendor Owner not found.", 404);
    entity = owner.uuid;
  }
  if (kind === "staff" || kind === "product") {
    if (!trading || !isUuid(input.entity_uuid)) throw new RequestError("Choose a valid image owner.");
    entity = input.entity_uuid;
    if (kind === "staff") {
      const [staff] = await trading.select({ uuid: users.uuid }).from(users)
        .where(and(eq(users.uuid, entity), eq(users.role_code, "VENDOR_STAFF")));
      if (!staff) throw new RequestError("Staff member not found.", 404);
      folder = `profile_images/staff/${entity}`;
    } else {
      const [product] = await trading.select({ categories: products.categories }).from(products)
        .where(and(eq(products.uuid, entity), eq(products.is_deleted, false)));
      if (!product) throw new RequestError("Product not found.", 404);
      const related = product.categories.map(category => String(category.id));
      const selected = input.category_id ?? related[0];
      let categoryFolder = "uncategorized";
      if (selected !== undefined) {
        if (typeof selected !== "string" || !related.includes(selected) || (!isUuid(selected) && !/^\d{1,9}$/.test(selected))) {
          throw new RequestError("Choose a category assigned to the product.");
        }
        const [category] = await trading.select({ uuid: categories.uuid }).from(categories).where(and(
          eq(categories.is_deleted, false),
          isUuid(selected) ? eq(categories.uuid, selected) : eq(categories.id, Number(selected)),
        ));
        if (!category) throw new RequestError("Product category is unavailable.");
        categoryFolder = category.uuid;
      }
      folder = `menu_items/${categoryFolder}/${entity}`;
    }
  }
  const childImage = kind === "staff" || kind === "product";
  const checksum = createHash("sha256").update(file.bytes).digest("hex");
  const previousPath = `${vendor.database_name}/${folder}/${requestId}-${checksum}.${file.extension}`;
  const path = `${childImage ? "child" : "parent"}/${previousPath}`;
  const previousBucket = childImage ? `vendor-${vendor.database_name.replaceAll("_", "-")}` : imageBucket;
  const [existing] = await db.select().from(images).where(and(eq(images.vendor_id, vendor.id), or(
    and(eq(images.bucket, imageBucket), eq(images.object_path, path)),
    and(eq(images.bucket, previousBucket), eq(images.object_path, previousPath)),
  )));
  if (existing) return { image: existing, created: false };

  const { base, s3, rest } = await ensureVendorImageBucket();
  const key = objectKey(imageBucket, path);
  if (s3) {
    await s3.put(imageBucket, path, file.bytes, file.type);
  } else {
    const uploaded = await rest.request("/object/" + key, {
      method: "POST",
      headers: { "Content-Type": file.type, "x-upsert": "true" },
      body: new Uint8Array(file.bytes),
    });
    if (!uploaded.ok) throw new RequestError("The image could not be uploaded.", 503);
  }
  const [image] = await db.insert(images).values({
    vendor_id: vendor.id, entity_uuid: entity, kind, bucket: imageBucket, object_path: path, content_type: file.type,
    url: base + "/object/authenticated/" + key, created_by: actor,
  }).returning();
  return { image: image!, created: true };
}

export async function eraseVendorImages(db: Pick<ParentDb, "select" | "delete">, vendor: Vendor) {
  const rows = await listVendorImages(db, vendor);
  if (!rows.length) return;
  const config = supabaseS3Config();
  const s3 = config ? supabaseS3(config) : undefined;
  const client = s3 ? undefined : storage();
  const buckets = Map.groupBy(rows, row => row.bucket);
  for (const [bucket, files] of buckets) {
    for (let offset = 0; offset < files.length; offset += 100) {
      const paths = files.slice(offset, offset + 100).map((file: Image) => file.object_path);
      if (s3) {
        await s3.remove(bucket, paths);
      } else if (client) {
        const response = await client.request("/object/" + encodeURIComponent(bucket), {
          ...json({ prefixes: paths }), method: "DELETE",
        });
        if (!response.ok && response.status !== 404) throw new RequestError("Image cleanup will be retried.", 503);
      }
    }
  }
  await db.delete(images).where(eq(images.vendor_id, vendor.id));
}
