import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { business, orders } from "../../drizzle/schema.ts";
import { cashSessions, devices, importBatches, locations, reconciliationExceptions } from "../../drizzle/workflow-schema.ts";
import { formatSuccessResponse } from "../helper/response-formatter.ts";
import RestController, { RequestError, respondToError } from "../helper/rest.controller.ts";
import { staffOrderLocation, tenantAccount } from "../router/tenant-access.ts";

export const workspaceDevices = new RestController(devices, { resource: "devices", searchable: ["name"], order: ["name"] });
export const workspaceImports = new RestController(importBatches, { resource: "import_batches", searchable: ["filename"], order: ["-created_time"] });
export const workspaceExceptions = new RestController(reconciliationExceptions, {
  resource: "reconciliation_exceptions", searchable: ["kind"], order: ["-created_time"],
});
export const workspaceCashSessions = new RestController(cashSessions, {
  resource: "cash_sessions", searchable: ["drawer", "reference"], order: ["-opened_at"],
  filter(request) {
    const account = tenantAccount(request);
    if (account?.role_code === "VENDOR_STAFF") {
      return eq(cashSessions.opened_by, account.uuid);
    }
  },
});

export async function workspaceLocations(request: FastifyRequest, reply: FastifyReply) {
  try {
    const user = tenantAccount(request);
    const ids = user?.role_code === "VENDOR_STAFF" ? user.locations.map(location => String(location.id)) : null;
    const rows = await getTradingDatabase().select({
      id: locations.id, uuid: locations.uuid, name: locations.name, code: locations.code,
      is_active: locations.is_active, is_default: locations.is_default, address: locations.address,
    }).from(locations).where(ids ? or(
      inArray(sql`${locations.uuid}::text`, ids), inArray(sql`${locations.id}::text`, ids),
    ) : undefined).orderBy(asc(locations.name));
    return reply.send(formatSuccessResponse({ message: "Locations fetched.", data: rows }));
  } catch (error) {
    return respondToError(reply, "locations", error);
  }
}

export async function workspaceAnalytics(request: FastifyRequest, reply: FastifyReply) {
  try {
    const query = (request.query ?? {}) as { period?: string; location?: string };
    const db = getTradingDatabase();
    const [profile] = await db.select({ zone: business.timezone, weekStart: business.week_starts_on })
      .from(business).where(eq(business.business_key, "business"));
    if (!profile) throw new RequestError("Business profile is unavailable.", 404);
    const today = sql`(now() at time zone ${profile.zone})::date`;
    const starts = {
      today,
      last_2_days: sql`${today} - 1`,
      last_7_days: sql`${today} - 6`,
      this_week: sql`${today} - ((extract(dow from ${today})::int - ${profile.weekStart} + 7) % 7)`,
      this_month: sql`date_trunc('month', ${today}::timestamp)::date`,
    };
    const period = query.period ?? "today";
    if (!Object.hasOwn(starts, period)) throw new RequestError("Invalid analytics period.");
    const start = starts[period as keyof typeof starts];
    const rows = await db.select({
      currency_code: orders.currency_code, currency_exponent: orders.currency_exponent,
      order_count: sql<number>`count(*)::integer`,
      paid_minor: sql<string>`coalesce(sum((${orders.totals}->>'grand_minor')::numeric), 0)::text`,
      refund_minor: sql<string>`coalesce(sum((select coalesce(sum((entry->>'refund_minor')::numeric), 0)
        from jsonb_array_elements(${orders.returns}) as entry)), 0)::text`,
    }).from(orders).where(and(
      staffOrderLocation(request), eq(orders.payment_status, "paid"),
      inArray(orders.status, ["confirmed", "completed", "partially_returned", "fully_returned"]),
      sql`${orders.confirmed_at} >= ((${start})::timestamp at time zone ${profile.zone})`,
      sql`${orders.confirmed_at} < ((${today} + 1)::timestamp at time zone ${profile.zone})`,
      query.location ? sql`${orders.location}->>'id' = ${query.location}` : undefined,
    )).groupBy(orders.currency_code, orders.currency_exponent);
    return reply.send(formatSuccessResponse({ message: "Analytics fetched.", data: rows }));
  } catch (error) {
    return respondToError(reply, "analytics", error);
  }
}
