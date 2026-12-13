import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { vendors, vendorSites, type OrganizationDetails } from "../../drizzle/parent/schema.ts";
import { business } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { RequestError } from "../helper/rest.controller.ts";
import type { ParentDb, TradingDb, TradingTransaction } from "./workflow-connections.ts";

export const businessTypes = ["restaurant", "cafe", "grocery", "retail", "services", "other"] as const;
const limits = {
  business_description: 500, business_type: 32, business_type_label: 100,
  logo_url: 2048, owner_image_url: 2048, background_image_url: 2048,
};
type ProfileKey = keyof typeof limits;
type Profile = Pick<OrganizationDetails, ProfileKey>;
const profileKeys = Object.keys(limits) as ProfileKey[];
const singleton = eq(business.business_key, "business");

export function vendorProfile(source: Profile): Profile {
  return Object.fromEntries(profileKeys.map(key => [key, source[key] ?? null]));
}

export function withoutVendorProfile(details: OrganizationDetails) {
  const regional = { ...details };
  for (const key of profileKeys) delete regional[key];
  return regional;
}

export function parseVendorProfile(input: Record<string, unknown>, current: Profile = {}): Profile {
  const changes: Profile = {};
  for (const key of profileKeys) {
    if (!Object.hasOwn(input, key)) continue;
    const value = input[key];
    const field = key.replaceAll("_", " ");
    if (value !== null && (typeof value !== "string" || value.trim().length > limits[key])) {
      throw new RequestError(`Invalid ${field}.`);
    }
    const normalized = typeof value === "string" ? value.trim() : "";
    if (normalized && key.endsWith("_url")) {
      const url = URL.parse(normalized);
      if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password || /\s/.test(normalized)) {
        throw new RequestError(`Invalid ${field}.`);
      }
    }
    changes[key] = normalized || null;
  }
  if ("business_type" in changes || "business_type_label" in changes) {
    const type = "business_type" in changes ? changes.business_type : current.business_type;
    const label = "business_type_label" in changes ? changes.business_type_label : current.business_type_label;
    if (type && !businessTypes.some(code => code === type)) throw new RequestError("Invalid business type.");
    if (type === "other" && !label) throw new RequestError("Enter a custom business type.");
    changes.business_type_label = type === "other" ? label ?? null : null;
  }
  return changes;
}

export async function saveTenantProfile(db: TradingDb | TradingTransaction, input: Record<string, unknown>, actor: string) {
  return db.transaction(async tx => {
    const [existing] = await tx.select().from(business).where(singleton).for("update");
    if (!existing) throw new RequestError("Business profile is unavailable.", 404);
    const values = parseVendorProfile(input, existing);
    if (!Object.keys(values).length) throw new RequestError("No profile fields were provided.");
    const [profile] = await tx.update(business).set({ ...values, profile_sync_token: randomUUID(), updated_by: actor })
      .where(singleton).returning();
    return profile!;
  });
}

export async function publishVendorProfile(db: Pick<ParentDb, "update">, vendor: typeof vendors.$inferSelect, profile: Profile) {
  await db.update(vendors).set({ organization_details: { ...vendor.organization_details, ...vendorProfile(profile) } })
    .where(eq(vendors.id, vendor.id));
}

export async function publishVendorSites(db: Pick<ParentDb, "insert">, vendorId: number,
  sites: Pick<typeof locations.$inferSelect, "uuid" | "code" | "name" | "is_default" | "is_active">[]) {
  if (!sites.length) return;
  await db.insert(vendorSites).values(sites.map(site => ({ vendor_id: vendorId, location_uuid: site.uuid,
    code: site.code, name: site.name, is_default: site.is_default, is_active: site.is_active })))
    .onConflictDoUpdate({
      target: [vendorSites.vendor_id, vendorSites.location_uuid],
      set: { code: sql`excluded.code`, name: sql`excluded.name`, is_default: sql`excluded.is_default`,
        is_active: sql`excluded.is_active`, updated_time: new Date() },
      setWhere: sql`(${vendorSites.code}, ${vendorSites.name}, ${vendorSites.is_default}, ${vendorSites.is_active})
        is distinct from (excluded.code, excluded.name, excluded.is_default, excluded.is_active)`,
    });
}

export async function pendingVendorProfile(db: TradingDb) {
  const [profile] = await db.select().from(business).where(and(singleton, isNotNull(business.profile_sync_token)));
  return profile;
}

export async function acknowledgeVendorProfile(db: TradingDb, token: string) {
  await db.update(business).set({ profile_sync_token: null })
    .where(and(singleton, eq(business.profile_sync_token, token)));
}
