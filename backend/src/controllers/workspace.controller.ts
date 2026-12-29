import { randomUUID } from "node:crypto";
import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { currentLocationLimit, currentOrganizationCode, getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { vendors } from "../../drizzle/parent/schema.ts";
import { auditEvents, business, orders, products } from "../../drizzle/schema.ts";
import {
  cashSessions, devices, importBatches, locations, reconciliationExceptions, reversals, stockBalances, syncReceipts,
} from "../../drizzle/workflow-schema.ts";
import { analyticsCharts } from "../db/analytics-charts.ts";
import { reportPeriod } from "../db/report-period.ts";
import { readVendorReceipt } from "../db/receipt-lookup.ts";
import { cashReview } from "../db/sync-cash.ts";
import { ReceiptIssue, recordConnectedStock } from "../db/sync-stock.ts";
import { publishVendorSites } from "../db/vendor-profile.ts";
import { buildPagination, formatSuccessResponse, pageCollection, parsePage } from "../helper/response-formatter.ts";
import RestController, { isObject, isUuid, recordIdentity, RequestError, respondToError } from "../helper/rest.controller.ts";
import { staffHas, staffOrderLocation, tenantAccount } from "../router/tenant-access.ts";

export const workspaceDevices = new RestController(devices, { resource: "devices", searchable: ["name"], order: ["name"],
  summary: { ready: sql<number>`count(*) filter (where ${devices.status} = 'active' and ${devices.ready_at} is not null)::integer`,
    pending: sql<number>`count(*) filter (where ${devices.status} = 'pending')::integer` } });
export const workspaceImports = new RestController(importBatches, { resource: "import_batches", searchable: ["filename"], order: ["-created_time"] });
export const workspaceExceptions = new RestController(reconciliationExceptions, {
  resource: "reconciliation_exceptions", searchable: ["kind"], order: ["-created_time"],
  summary: { held: sql<number>`count(*) filter (where ${reconciliationExceptions.resolved_at} is null)::integer`,
    reviewed: sql<number>`count(*) filter (where ${reconciliationExceptions.resolved_at} is not null)::integer` },
});
export const workspaceCashSessions = new RestController(cashSessions, {
  resource: "cash_sessions", searchable: ["drawer", "reference"], order: ["-opened_at"],
  summary: { open: sql<number>`count(*) filter (where ${cashSessions.closed_at} is null)::integer`,
    closed: sql<number>`count(*) filter (where ${cashSessions.closed_at} is not null)::integer` },
  filter(request) {
    const account = tenantAccount(request);
    if (account?.role_code === "VENDOR_STAFF") {
      return and(eq(cashSessions.opened_by, account.uuid),
        inArray(sql`${cashSessions.location_id}::text`, account.locations.map(({ id }) => String(id))));
    }
  },
});

const stockBalanceController = new RestController(stockBalances, {
  resource: "stock_balances",
  searchable: ["product_name", "variant_name", "sku", "location_name"],
  order: ["location_id", "product_id"],
  summary: {
    tracked: sql<number>`count(distinct ${stockBalances.product_id})::integer`,
    on_hand: sql<number>`coalesce(sum(${stockBalances.quantity}), 0)::float8`,
    low: sql<number>`count(*) filter (where ${stockBalances.quantity} > 0 and ${stockBalances.quantity} <=
      (select ${products.low_stock_threshold} from ${products} where ${products.uuid} = ${stockBalances.product_id}))::integer`,
    empty: sql<number>`count(*) filter (where ${stockBalances.quantity} <= 0)::integer`,
  },
  readColumns() {
    const db = getTradingDatabase();
    const productMatch = eq(products.uuid, sql`"stock_balance"."product_id"`);
    const locationMatch = eq(locations.uuid, sql`"stock_balance"."location_id"`);
    return {
      product_name: sql`(${db.select({ name: products.name }).from(products).where(productMatch)})`,
      variant_name: sql`(${db.select({ size: products.variant_name }).from(products).where(productMatch)})`,
      sku: sql`(${db.select({ sku: products.sku }).from(products).where(productMatch)})`,
      stock_unit: sql`(${db.select({ unit: products.stock_unit }).from(products).where(productMatch)})`,
      units_per_sale: sql<number>`(${db.select({ quantity: products.units_per_sale }).from(products).where(productMatch)})`,
      low_stock_threshold: sql<number>`(${db.select({ threshold: products.low_stock_threshold }).from(products).where(productMatch)})`,
      product_categories: sql`(${db.select({ categories: products.categories }).from(products).where(productMatch)})`,
      location_name: sql`(${db.select({ name: locations.name }).from(locations).where(locationMatch)})`,
    };
  },
  filter(request) {
    const account = tenantAccount(request);
    if (account?.role_code === "VENDOR_STAFF") {
      const assigned = account.locations.map(({ id }) => String(id));
      return inArray(stockBalances.location_id, getTradingDatabase().select({ uuid: locations.uuid }).from(locations)
        .where(or(inArray(sql`${locations.uuid}::text`, assigned), inArray(sql`${locations.id}::text`, assigned))));
    }
  },
});
export const workspaceStockBalances = stockBalanceController.getAll;

export async function adjustWorkspaceStock(request: FastifyRequest, reply: FastifyReply) {
  try {
    const actor = tenantAccount(request);
    if (!actor || (actor.role_code !== "VENDOR_OWNER" && !staffHas(actor, "inventory.adjust"))) {
      throw new RequestError("Stock adjustment access required.", 403);
    }
    const body = request.body;
    if (!isObject(body) || !isUuid(body.location) || !isUuid(body.product) || !isUuid(body.reference) ||
        typeof body.reason !== "string" || !body.reason.trim() || body.reason.trim().length > 200 ||
        typeof body.quantity !== "number" || !Number.isInteger(body.quantity) || Math.abs(body.quantity) > 2147483647 ||
        (body.kind !== "count" && body.kind !== "movement") ||
        (body.kind === "count" ? body.quantity < 0 : body.quantity === 0)) {
      throw new RequestError("Provide a valid count or stock movement, location, product, and reason.", 422);
    }
    const { location, product, reference, quantity, kind } = body;
    const reason = body.reason.trim();
    const data = await getTradingDatabase().transaction(async tx => {
      const [site] = await tx.select().from(locations)
        .where(and(eq(locations.uuid, location), eq(locations.is_active, true))).for("share");
      if (!site || (actor.role_code === "VENDOR_STAFF" &&
          !actor.locations.some(item => item.id === site.uuid || Number(item.id) === site.id))) {
        throw new RequestError("Stock location not found.", 404);
      }
      const [record] = await tx.select({ uuid: products.uuid }).from(products)
        .where(and(eq(products.uuid, product), eq(products.is_deleted, false), eq(products.track_inventory, true))).for("share");
      if (!record) throw new RequestError("Tracked product not found.", 404);
      return recordConnectedStock(tx, { location, product, actor: actor.uuid, reference, reason,
        ...(kind === "count" ? { counted: quantity } : { delta: quantity }) });
    });
    return reply.send(formatSuccessResponse({ message: "Stock adjustment recorded.", data }));
  } catch (error) {
    return respondToError(reply, "stock adjustment", error instanceof ReceiptIssue ? new RequestError(error.message, 409) : error);
  }
}

export async function resolveWorkspaceException(request: FastifyRequest, reply: FastifyReply) {
  try {
    const actor = tenantAccount(request);
    if (actor?.role_code !== "VENDOR_OWNER") throw new RequestError("Owner access required.", 403);
    const { id } = request.params as { id?: string };
    const note = isObject(request.body) && typeof request.body.note === "string" ? request.body.note.trim() : "";
    if (!note || note.length > 500) throw new RequestError("A resolution note is required (up to 500 characters).");
    const row = await getTradingDatabase().transaction(async tx => {
      const condition = recordIdentity(reconciliationExceptions, id);
      const [current] = await tx.select().from(reconciliationExceptions).where(condition).for("update");
      if (!current) throw new RequestError("Exception not found.", 404);
      if (current.resolved_at) return current;
      if (current.kind === "negative_stock") throw new RequestError("Correct the stock balance to resolve this shortage.", 409);
      if (current.kind === "vendor_unavailable" || current.kind === "plan_expired") {
        throw new RequestError("Review and retry this upload from Held uploads.", 409);
      }
      const [resolved] = await tx.update(reconciliationExceptions).set({
        resolved_at: new Date(), resolved_by: actor.uuid, resolution: note, updated_by: actor.uuid, updated_time: new Date(),
      }).where(and(condition, isNull(reconciliationExceptions.resolved_at))).returning();
      await tx.insert(auditEvents).values({ actor: { id: actor.uuid, name: "Vendor Owner", role: actor.role_code },
        action: "reconciliation.resolved", entity: { type: "reconciliation_exception", id: current.uuid },
        after: { kind: current.kind }, created_by: actor.uuid });
      return resolved!;
    });
    return reply.send(formatSuccessResponse({ message: "Exception reviewed.", data: row }));
  } catch (error) {
    return respondToError(reply, "reconciliation exception", error);
  }
}

export async function workspaceReceipt(request: FastifyRequest, reply: FastifyReply) {
  try {
    const { bill_code } = request.params as { bill_code?: string };
    const account = tenantAccount(request);
    const receipt = isUuid(bill_code) && account && await readVendorReceipt(getTradingDatabase(),
      { id: account.uuid, role: account.role_code, locations: account.locations, revenueVisible: account.revenue_visible }, bill_code);
    if (!receipt) throw new RequestError("Receipt not found.", 404);
    return reply.send(formatSuccessResponse({ message: "Receipt fetched.", data: receipt }));
  } catch (error) {
    return respondToError(reply, "receipt", error);
  }
}

export async function workspaceCashReview(request: FastifyRequest, reply: FastifyReply) {
  try {
    const { id } = request.params as { id?: string };
    const account = tenantAccount(request);
    const db = getTradingDatabase();
    const [session] = await db.select({ uuid: cashSessions.uuid, location: cashSessions.location_id, opener: cashSessions.opened_by })
      .from(cashSessions).where(recordIdentity(cashSessions, id));
    if (!account || !session || (account.role_code === "VENDOR_STAFF" &&
      (session.opener !== account.uuid || !account.locations.some(({ id }) => id === session.location)))) {
      throw new RequestError("Cash session not found.", 404);
    }
    return reply.send(formatSuccessResponse({ message: "Cash session fetched.", data: await cashReview(db, session.uuid, account.uuid) }));
  } catch (error) {
    return respondToError(reply, "cash session", error);
  }
}

export async function workspaceLocations(request: FastifyRequest, reply: FastifyReply) {
  try {
    const user = tenantAccount(request);
    const ids = user?.role_code === "VENDOR_STAFF" ? user.locations.map(location => String(location.id)) : null;
    const page = parsePage(request.query);
    const db = getTradingDatabase();
    const query = isObject(request.query) && typeof request.query.q === "string" ? request.query.q.trim().slice(0, 150) : "";
    const term = "%" + query.replace(/[\\%_]/g, "\\$&") + "%";
    const scope = and(ids ? or(
      inArray(sql`${locations.uuid}::text`, ids), inArray(sql`${locations.id}::text`, ids),
    ) : undefined, query ? or(ilike(locations.name, term), ilike(locations.code, term), ilike(locations.address, term)) : undefined);
    const rows = await db.select({
      id: locations.id, uuid: locations.uuid, name: locations.name, code: locations.code,
      is_active: locations.is_active, is_default: locations.is_default, address: locations.address,
    }).from(locations).where(scope).orderBy(asc(locations.name), asc(locations.id)).limit(page.limit).offset(page.skip);
    const [summary] = isObject(request.query) && request.query.summary === "true" ? await db.select({
      total: sql<number>`count(*)::integer`,
      active: sql<number>`count(*) filter (where ${locations.is_active})::integer`,
      default: sql<number>`count(*) filter (where ${locations.is_default})::integer`,
    }).from(locations).where(scope) : [];
    return reply.send(formatSuccessResponse({ message: "Locations fetched.", data: rows,
      pagination: buildPagination(page, summary?.total ?? await db.$count(locations, scope)),
      ...(summary ? { keyValue: { summary } } : {}) }));
  } catch (error) {
    return respondToError(reply, "locations", error);
  }
}

export async function saveWorkspaceLocation(request: FastifyRequest, reply: FastifyReply) {
  try {
    const account = tenantAccount(request);
    if (account?.role_code !== "VENDOR_OWNER") throw new RequestError("Owner access required.", 403);
    const body = request.body;
    if (!isObject(body)) throw new RequestError("A location is required.");
    const creating = request.method === "POST";
    const values: Partial<typeof locations.$inferInsert> = {};
    for (const [field, limit] of [["name", 200], ["code", 32], ["address", 500], ["phone", 32]] as const) {
      const value = body[field];
      if (value === undefined) {
        if (creating && (field === "name" || field === "code")) throw new RequestError("Location name and code are required.");
        continue;
      }
      if (value === null && (field === "address" || field === "phone")) {
        values[field] = null;
        continue;
      }
      if (typeof value !== "string" || !value.trim() || value.trim().length > limit) throw new RequestError("Invalid location " + field + ".");
      values[field] = field === "code" ? value.trim().toUpperCase() : value.trim();
    }
    for (const field of ["is_active", "is_default"] as const) {
      if (body[field] === undefined) continue;
      if (typeof body[field] !== "boolean") throw new RequestError("Invalid location flags.");
      values[field] = body[field];
    }
    const parent = organizationDatabases?.parentForRequest();
    const code = currentOrganizationCode();
    const [vendor] = parent && code ? await parent.select({ id: vendors.id }).from(vendors)
      .where(eq(vendors.organization_code, code)) : [];
    const db = getTradingDatabase();
    const { row, sites } = await db.transaction(async tx => {
      const [profile] = await tx.select({ uuid: business.uuid }).from(business).where(eq(business.business_key, "business")).for("update");
      if (!profile) throw new RequestError("Business profile not found.", 404);
      const scope = eq(locations.business_id, profile.uuid);
      const id = creating ? undefined : (request.params as { id?: string }).id;
      const [current] = creating ? [] : await tx.select().from(locations).where(and(scope, recordIdentity(locations, id))).for("update");
      if (!creating && !current) throw new RequestError("Location not found.", 404);
      const active = values.is_active ?? current?.is_active ?? true;
      const defaultLocation = values.is_default ?? current?.is_default ?? false;
      if ((!active || !defaultLocation) && current?.is_default) {
        throw new RequestError("Choose another default location first.", 409);
      }
      if (defaultLocation && !active) throw new RequestError("The default location must be active.");
      if (!active && current?.is_active && await tx.$count(orders, and(inArray(orders.status, ["draft", "confirmed"]),
        inArray(sql`${orders.location}->>'id'`, [current.uuid, String(current.id)]))) > 0) {
        throw new RequestError("Finish the open orders at this location before deactivating it.", 409);
      }
      const limit = currentLocationLimit();
      if (active && !current?.is_active && limit !== undefined &&
          await tx.$count(locations, and(scope, eq(locations.is_active, true))) >= limit) {
        throw new RequestError("The plan location limit has been reached.", 409);
      }
      if (defaultLocation && !current?.is_default) await tx.update(locations).set({ is_default: false, updated_by: account.uuid })
        .where(and(scope, eq(locations.is_default, true)));
      const [row] = current
        ? await tx.update(locations).set({ ...values, updated_by: account.uuid, updated_time: new Date() })
          .where(eq(locations.uuid, current.uuid)).returning()
        : await tx.insert(locations).values({ ...values, business_id: profile.uuid, code: values.code!, name: values.name!,
          created_by: account.uuid }).returning();
      if (!row) throw new RequestError("Location unavailable.", 409);
      const sites = await tx.select().from(locations).where(scope);
      await tx.update(business).set({ locations: sites.map(site => ({ id: site.uuid, code: site.code, name: site.name,
        is_default: site.is_default, is_active: site.is_active, is_deleted: false,
        ...(site.address ? { address: site.address } : {}), ...(site.phone ? { phone: site.phone } : {}),
      })), ...(vendor ? { profile_sync_token: randomUUID() } : {}),
        updated_by: account.uuid, updated_time: new Date() }).where(eq(business.uuid, profile.uuid));
      return { row, sites };
    });
    // The vendor is authoritative. The worker retries the mirror from the durable sync marker.
    if (parent && vendor) await publishVendorSites(parent, vendor.id, sites);
    return reply.code(creating ? 201 : 200).send(formatSuccessResponse({ message: "Location saved.", data: row }));
  } catch (error) {
    return respondToError(reply, "locations", error);
  }
}

export async function workspaceAnalytics(request: FastifyRequest, reply: FastifyReply) {
  try {
    const query = (request.query ?? {}) as { period?: string; location?: string; by_staff?: string; charts?: string };
    const actor = tenantAccount(request);
    if (query.by_staff === "true" && actor?.role_code !== "VENDOR_OWNER") {
      throw new RequestError("Only Owners can view sales by staff.", 403);
    }
    const response = await getTradingDatabase().transaction(async db => {
      const [profile] = await db.select({ zone: business.timezone, weekStart: business.week_starts_on,
        currencyCode: business.currency_code, currencyExponent: business.currency_exponent })
        .from(business).where(eq(business.business_key, "business"));
      if (!profile) throw new RequestError("Business profile is unavailable.", 404);
      const period = query.period ?? "today";
      const { today, start } = reportPeriod(profile.zone, profile.weekStart, period);
      if (query.location !== undefined && typeof query.location !== "string") throw new RequestError("Invalid location.");
      const withinPeriod = (at: ReturnType<typeof sql>) =>
        and(sql`${at} >= ((${start})::timestamp at time zone ${profile.zone})`, sql`${at} <= now()`);
      const scope = and(staffOrderLocation(request),
        query.location ? sql`${orders.location}->>'id' = ${query.location}` : undefined);
      const includedSales = and(scope, withinPeriod(sql`${orders.confirmed_at}`),
        inArray(orders.status, ["confirmed", "completed", "partially_returned", "fully_returned"]));
      const orderValue = sql`(${orders.totals}->>'grand_minor')::numeric`;
      const sales = db.select({
        currency_code: orders.currency_code, currency_exponent: orders.currency_exponent,
        order_count: sql`count(*)`,
        paid_minor: sql`coalesce(sum((${orders.totals}->>'grand_minor')::numeric)
          filter (where ${orders.payment_status} = 'paid'), 0)`,
        refund_minor: sql`0::numeric`,
        gross_minor: sql`coalesce(sum((${orders.totals}->>'subtotal_minor')::numeric), 0)`,
        discount_minor: sql`coalesce(sum((${orders.totals}->>'discount_minor')::numeric), 0)`,
        tax_minor: sql`coalesce(sum((${orders.totals}->>'tax_minor')::numeric), 0)`,
        charge_minor: sql`coalesce(sum((${orders.totals}->>'charge_minor')::numeric), 0)`,
        dine_in_count: sql`count(*) filter (where ${orders.order_type} = 'dine_in')`,
        takeaway_count: sql`count(*) filter (where ${orders.order_type} = 'take_away')`,
        dine_in_minor: sql`coalesce(sum(${orderValue}) filter (where ${orders.order_type} = 'dine_in'), 0)`,
        takeaway_minor: sql`coalesce(sum(${orderValue}) filter (where ${orders.order_type} = 'take_away'), 0)`,
        return_count: sql`0::bigint`,
      }).from(orders).where(includedSales).groupBy(orders.currency_code, orders.currency_exponent);
      const offlineRefunds = db.select({
        currency_code: orders.currency_code, currency_exponent: orders.currency_exponent,
        order_count: sql`0::bigint`, paid_minor: sql`0::numeric`,
        refund_minor: sql`sum(${reversals.refund_due_minor})::numeric`, gross_minor: sql`0::numeric`, discount_minor: sql`0::numeric`,
        tax_minor: sql`0::numeric`, charge_minor: sql`0::numeric`, dine_in_count: sql`0::bigint`, takeaway_count: sql`0::bigint`,
        dine_in_minor: sql`0::numeric`, takeaway_minor: sql`0::numeric`,
        return_count: sql`count(*)`,
      }).from(reversals).innerJoin(orders, eq(orders.uuid, reversals.order_id))
        .innerJoin(syncReceipts, eq(syncReceipts.uuid, reversals.receipt_id))
        .where(and(scope, eq(reversals.kind, "return"), withinPeriod(sql`${syncReceipts.occurred_at}`)))
        .groupBy(orders.currency_code, orders.currency_exponent);
      const legacyRefunds = db.select({
        currency_code: orders.currency_code, currency_exponent: orders.currency_exponent,
        order_count: sql`0::bigint`, paid_minor: sql`0::numeric`,
        refund_minor: sql`sum((return_entry.value->>'refund_minor')::numeric)`, gross_minor: sql`0::numeric`, discount_minor: sql`0::numeric`,
        tax_minor: sql`0::numeric`, charge_minor: sql`0::numeric`, dine_in_count: sql`0::bigint`, takeaway_count: sql`0::bigint`,
        dine_in_minor: sql`0::numeric`, takeaway_minor: sql`0::numeric`,
        return_count: sql`count(*)`,
      }).from(orders).crossJoin(sql`lateral jsonb_array_elements(${orders.returns}) as return_entry(value)`)
        .where(and(scope, withinPeriod(sql`(return_entry.value->>'at')::timestamptz`)))
        .groupBy(orders.currency_code, orders.currency_exponent);
      const rows = await db.execute(sql`
        select currency_code, currency_exponent, sum(order_count)::integer as order_count,
          sum(paid_minor)::text as paid_minor, sum(refund_minor)::text as refund_minor,
          sum(gross_minor)::text as gross_minor, sum(discount_minor)::text as discount_minor,
          sum(tax_minor)::text as tax_minor, sum(charge_minor)::text as charge_minor,
          sum(dine_in_count)::integer as dine_in_count, sum(takeaway_count)::integer as takeaway_count,
          sum(dine_in_minor)::text as dine_in_minor, sum(takeaway_minor)::text as takeaway_minor,
          sum(return_count)::integer as return_count
        from (${sales} union all ${offlineRefunds} union all ${legacyRefunds})
          as report(currency_code, currency_exponent, order_count, paid_minor, refund_minor, gross_minor, discount_minor,
            tax_minor, charge_minor, dine_in_count, takeaway_count, dine_in_minor, takeaway_minor, return_count)
        group by currency_code, currency_exponent order by currency_code, currency_exponent
      `);
      const creatorId = sql<string>`${orders.creator}->>'id'`;
      const staffSales = query.by_staff === "true" ? await db.select({
        creator_id: creatorId,
        staff_name: sql<string>`(array_agg(${orders.creator}->>'name' order by ${orders.confirmed_at} desc, ${orders.uuid}))[1]`,
        currency_code: orders.currency_code,
        currency_exponent: orders.currency_exponent,
        order_count: sql<number>`count(*)::integer`,
        sales_minor: sql<string>`coalesce(sum(${orderValue}), 0)::text`,
      }).from(orders).where(includedSales)
        .groupBy(creatorId, orders.currency_code, orders.currency_exponent)
        .orderBy(orders.currency_code, sql`sum(${orderValue}) desc`, creatorId) : undefined;
      const [visibility] = await db.select({
        last_applied_at: sql<string | null>`max(${syncReceipts.applied_at})::text`,
        waiting_devices: sql<number>`count(distinct ${syncReceipts.device_id}) filter (where ${syncReceipts.status} = 'received')::integer`,
      }).from(syncReceipts).where(and(
        actor?.role_code === "VENDOR_STAFF" ? inArray(sql`${syncReceipts.location_id}::text`, actor.locations.map(({ id }) => String(id))) : undefined,
        query.location ? sql`${syncReceipts.location_id}::text = ${query.location}` : undefined,
      ));
      return formatSuccessResponse({ message: "Analytics fetched.", ...pageCollection(rows, query),
        keyValue: { as_of: new Date().toISOString(), ...visibility, staff_sales: staffSales,
          charts: query.charts === "true" ? await analyticsCharts(db, { start, today, scope, zone: profile.zone,
            hourly: period === "today", currencyCode: profile.currencyCode, currencyExponent: profile.currencyExponent }) : undefined } });
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
    return reply.send(response);
  } catch (error) {
    return respondToError(reply, "analytics", error);
  }
}
