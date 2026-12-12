import { randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { vendors, type OrganizationDetails } from "../../drizzle/parent/schema.ts";
import { business } from "../../drizzle/schema.ts";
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

export async function pendingVendorProfile(db: TradingDb) {
  const [profile] = await db.select().from(business).where(and(singleton, isNotNull(business.profile_sync_token)));
  return profile;
}

export async function acknowledgeVendorProfile(db: TradingDb, token: string) {
  await db.update(business).set({ profile_sync_token: null })
    .where(and(singleton, eq(business.profile_sync_token, token)));
}
