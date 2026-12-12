import { randomUUID } from "node:crypto";
import { RequestError } from "../helper/request-error.ts";
import { supabaseS3, supabaseS3Config } from "./supabase-s3.ts";

export const imageBucket = "bizly";
export const maxImageBytes = 5 * 1024 * 1024;
const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp"];
const bucketSettings = { public: false, file_size_limit: maxImageBytes, allowed_mime_types: allowedMimeTypes };

export function isVendorStorageConfigured() {
  return [
    process.env.SUPABASE_URL, process.env.SUPABASE_STORAGE_SECRET_KEY, process.env.SUPABASE_S3_ENDPOINT,
    process.env.SUPABASE_S3_ACCESS_KEY_ID, process.env.SUPABASE_S3_SECRET_ACCESS_KEY,
  ].some(value => Boolean(value?.trim()));
}

function storageBase() {
  const origin = URL.parse(process.env.SUPABASE_URL?.trim() ?? "");
  const local = origin?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if (!origin || (origin.protocol !== "https:" && !local) || origin.username || origin.password || origin.search || origin.hash) {
    throw new RequestError("Set SUPABASE_URL to the Supabase project URL.", 503);
  }
  return origin.href.replace(/\/+$/, "") + "/storage/v1";
}

export function storage() {
  const key = process.env.SUPABASE_STORAGE_SECRET_KEY?.trim();
  if (!key) throw new RequestError("Supabase Storage needs S3 credentials or a Storage REST key.", 503);
  const base = storageBase();
  return {
    base,
    request: (path: string, options: RequestInit = {}) => fetch(base + path, {
      ...options,
      headers: { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: `Bearer ${key}` }), ...options.headers },
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    }).catch(() => { throw new RequestError("Image storage is temporarily unavailable.", 503); }),
  };
}

export const objectKey = (bucket: string, path: string) => [bucket, ...path.split("/")].map(encodeURIComponent).join("/");
export const json = (value: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });

async function verifyPrivateS3Bucket(base: string) {
  // Public object info checks bucket visibility before looking up the object.
  const probe = objectKey(imageBucket, `bizly-privacy-check-${randomUUID()}`);
  const response = await fetch(base + "/object/info/public/" + probe, {
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  }).catch(() => { throw new RequestError("Could not verify the Supabase bucket is private.", 503); });
  const result = await response.json().catch(() => null);
  const missingBucket = result?.code === "NoSuchBucket" ||
    (result?.error === "Bucket not found" && result?.message === "Bucket not found");
  if (![400, 404].includes(response.status) || !missingBucket) {
    throw new RequestError("Could not verify the Supabase bucket is private.", 503);
  }
}

async function ensurePrivateRestBucket(rest: ReturnType<typeof storage>, configureLimits: boolean) {
  const path = "/bucket/" + imageBucket;
  let response = await rest.request(path);
  const legacyStatus = response.status === 400 ? (await response.clone().json().catch(() => null))?.statusCode : undefined;
  if (response.status === 404 || Number(legacyStatus) === 404) {
    await rest.request("/bucket", json({ id: imageBucket, name: imageBucket, ...bucketSettings }));
    response = await rest.request(path);
  }
  const bucket = response.ok ? await response.json().catch(() => null) : null;
  if (bucket?.public !== false) throw new RequestError("An available private Supabase bucket is required for these images.", 503);
  if (!configureLimits) return;

  const mimeTypes = bucket.allowed_mime_types;
  const sizeLimit = bucket.file_size_limit;
  const safeSize = typeof sizeLimit === "number" && sizeLimit > 0 && sizeLimit <= maxImageBytes;
  const safeTypes = Array.isArray(mimeTypes) && mimeTypes.length > 0 &&
    mimeTypes.every(type => allowedMimeTypes.includes(type));
  if (safeSize && safeTypes) return;
  const updated = await rest.request(path, { ...json({
    ...bucketSettings,
    file_size_limit: safeSize ? sizeLimit : maxImageBytes,
    allowed_mime_types: safeTypes ? mimeTypes : allowedMimeTypes,
  }), method: "PUT" });
  if (!updated.ok) throw new RequestError("Could not apply the Supabase bucket upload limits.", 503);
}

export async function ensureVendorImageBucket(configureLimits = false) {
  const base = storageBase();
  const config = supabaseS3Config();
  if (!config) {
    const rest = storage();
    await ensurePrivateRestBucket(rest, configureLimits);
    return { base, s3: undefined, rest };
  }
  const s3 = supabaseS3(config);
  if (process.env.SUPABASE_STORAGE_SECRET_KEY?.trim()) {
    await ensurePrivateRestBucket(storage(), configureLimits);
  } else {
    await s3.ensureBucket(imageBucket);
    await verifyPrivateS3Bucket(base);
  }
  return { base, s3, rest: undefined };
}
