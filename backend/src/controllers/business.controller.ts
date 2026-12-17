import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import RestController, { RequestError } from "@/helper/rest.controller.ts";
import { business, users } from "../../drizzle/schema.ts";
import { currentOrganizationCode } from "../../drizzle/index.ts";
import { parseVendorProfile } from "../db/vendor-profile.ts";
import type { AuthedRequest } from "../helper/auth.guard.ts";
import type { TradingDb, TradingTransaction } from "../db/workflow-connections.ts";
import { tenantAccount } from "../router/tenant-access.ts";

export async function requireVendorOwner(db: Pick<TradingDb | TradingTransaction, "select">, request: FastifyRequest) {
  const actor = (request as AuthedRequest).auth?.sub;
  if (!actor) throw new RequestError("Vendor access denied.", 403);
  const [owner] = await db.select({ uuid: users.uuid }).from(users).where(and(
    eq(users.uuid, actor), eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active"),
  ));
  if (!owner) throw new RequestError("Only the Vendor Owner can make this change.", 403);
  return owner.uuid;
}

export default new RestController(business, {
  resource: "business",
  singleton: { upsertOn: business.business_key },
  filter: () => eq(business.business_key, "business"),
  readColumns(request): Record<string, SQL> {
    const account = tenantAccount(request);
    if (account?.role_code !== "VENDOR_STAFF") return {};
    return { locations: sql`coalesce((select jsonb_agg(site) from jsonb_array_elements(${business.locations}) as site
      where ${inArray(sql`site->>'id'`, account.locations.map(site => String(site.id)))}), '[]'::jsonb)` };
  },
  writable: ["name", "business_description", "business_type", "business_type_label", "logo_url", "owner_image_url", "background_image_url",
    "address", "phone", "email", "country", "timezone", "currency_code",
    "currency_exponent", "tax_registration_number", "receipt_header", "receipt_footer",
    "week_starts_on", "negative_stock_policy", "return_window_days"],
  async preSave(values, _operation, { request, tx, existing }) {
    const changes = parseVendorProfile(values, existing);
    if (Object.keys(changes).length) {
      if (currentOrganizationCode()) await requireVendorOwner(tx, request);
      Object.assign(values, changes, { profile_sync_token: randomUUID() });
    }
    if (values.country !== undefined) values.country = values.country.toUpperCase();
    if (values.currency_code !== undefined) values.currency_code = values.currency_code.toUpperCase();
    if (values.email != null) values.email = values.email.toLowerCase();
  },
});
