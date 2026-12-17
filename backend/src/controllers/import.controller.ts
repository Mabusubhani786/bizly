import { createHash } from "node:crypto";
import { and, asc, DrizzleQueryError, eq, gt, inArray, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { business, categories, menus, pricingRules, products } from "../../drizzle/schema.ts";
import { devices, importBatches, importRows, locations, stockMovements, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { importContracts, maxImportBytes, readImportFile, type ImportEntity as Entity, type ImportRow as Row } from "../db/catalog-import-file.ts";
import { requireAvailableMenuItem, unpublishMenu } from "../db/menu-catalog.ts";
import { maxUnitsPerSale, sellableName, stockUnits, validateSellableSize } from "../db/product-units.ts";
import { applyStock, ReceiptIssue } from "../db/sync-stock.ts";
import type { TradingTransaction } from "../db/workflow-connections.ts";
import { buildPagination, formatSuccessResponse, parsePage } from "../helper/response-formatter.ts";
import { databaseErrorCode, isObject, isUuid, recordIdentity, RequestError, respondToError } from "../helper/rest.controller.ts";
import { tenantAccount } from "../router/tenant-access.ts";

type ImportLocation = { uuid: string };
type Actor = { uuid: string };

function field(row: Row, key: string, length: number, required = false) {
  const value = row[key] ?? "";
  if ((required && !value) || value.length > length) throw new RequestError("Invalid " + key + ".");
  return value;
}

function number(value: string | undefined, label: string, exponent = 0, max = 2147483647) {
  const match = value?.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match || match[1]!.length > 16 || (match[2]?.length ?? 0) > exponent) throw new RequestError("Invalid " + label + ".");
  const exact = BigInt(match[1]! + (match[2] ?? "").padEnd(exponent, "0"));
  if (exact > BigInt(max)) throw new RequestError(label + " exceeds the supported limit.");
  return Number(exact);
}

function bool(value: string, label: string) {
  if (["true", "yes", "1"].includes(value.toLowerCase())) return true;
  if (["false", "no", "0"].includes(value.toLowerCase())) return false;
  throw new RequestError("Invalid " + label + ".");
}

function choice<T extends string>(value: string | undefined, options: readonly T[], label: string): T {
  const match = options.find(option => option === value);
  if (!match) throw new RequestError("Invalid " + label + ".");
  return match;
}

function names(value: string | undefined, label: string) {
  const entries = value?.split("|").map(value => value.trim()).filter(Boolean) ?? [];
  if (entries.length > 250 || new Set(entries).size !== entries.length) throw new RequestError("Invalid " + label + ".");
  return entries;
}

function productPrice(row: Row, exponent: number) {
  if (row.price && row.price_minor) throw new RequestError("Use price or price_minor for each product.");
  return number(row.price_minor || row.price, "price", row.price_minor ? 0 : exponent, Number.MAX_SAFE_INTEGER);
}

function sellableSize(row: Row) {
  return {
    ...(row.variant_name ? { variant_name: field(row, "variant_name", 80) } : {}),
    ...(row.stock_unit ? { stock_unit: choice(row.stock_unit, stockUnits, "stock unit") } : {}),
    ...(row.units_per_sale ? { units_per_sale: number(row.units_per_sale, "units per sale", 0, maxUnitsPerSale) } : {}),
  };
}

function pricingDefinition(row: Row, exponent: number) {
  const kind = choice(row.kind, ["discount", "tax", "charge"], "rule kind");
  const value_type = choice(row.value_type, ["fixed", "percent"], "value type");
  const numericLimit = value_type === "percent" ? 10000 : Number.MAX_SAFE_INTEGER;
  if (row.value && row.value_minor) throw new RequestError("Use value or value_minor for each rule.");
  const value = number(row.value_minor || row.value, "rule value",
    row.value_minor ? 0 : value_type === "percent" ? 2 : exponent, numericLimit);
  const scope = choice(row.scope || "order", ["order", "item"], "rule scope");
  const applies_to = choice(row.applies_to || "all", ["all", "categories", "products"], "rule targets");
  const targetNames = names(row.targets, "rule target list");
  if ((applies_to === "all") !== (targetNames.length === 0)) {
    throw new RequestError("Provide target names or SKUs only for category or product rules.");
  }
  const order_types = names(row.order_types || "dine_in|take_away", "order types")
    .map(type => choice(type, ["dine_in", "take_away"] as const, "order type"));
  if (!order_types.length) throw new RequestError("Choose at least one order type.");
  return { kind, value_type, value, scope, applies_to, targetNames, order_types,
    is_inclusive: row.inclusive ? bool(row.inclusive, "inclusive") : false,
    is_taxable: row.taxable ? bool(row.taxable, "taxable") : false,
    is_active: row.active ? bool(row.active, "active") : true,
    is_auto_apply: row.auto_apply ? bool(row.auto_apply, "auto apply") : false,
  };
}

function validateRow(entity: Entity, row: Row, exponent: number) {
  const key = entity === "inventory" || entity === "products"
    ? field(row, "sku", 64, entity === "inventory") : field(row, "name", 150, true);
  if (row.active) bool(row.active, "active");
  if (row.low_stock_threshold) number(row.low_stock_threshold, "low stock threshold");
  if (row.opening_stock) number(row.opening_stock, "opening stock");
  switch (entity) {
    case "categories":
      field(row, "description", 500);
      if (row.display_order) number(row.display_order, "display order");
      break;
    case "products":
      field(row, "name", 200, true);
      field(row, "description", 1000);
      field(row, "category", 150);
      productPrice(row, exponent);
      validateSellableSize(sellableSize(row));
      if (row.track_inventory) bool(row.track_inventory, "track inventory");
      if (row.taxable) bool(row.taxable, "taxable");
      break;
    case "menus":
      field(row, "description", 500);
      names(row.products, "menu product list");
      break;
    case "pricing_rules":
      pricingDefinition(row, exponent);
      break;
    case "inventory":
      if (row.stock && row.opening_stock) throw new RequestError("Use stock or opening_stock for each product.");
      number(row.stock || row.opening_stock, "stock count");
      break;
  }
  return key;
}

function rowIdentity(entity: Entity, row: Row, key: string) {
  return entity === "pricing_rules" ? row.kind + ":" + key : key;
}

async function recordCount(tx: TradingTransaction, productUuid: string, counted: number, location: ImportLocation,
  actor: Actor, opening: boolean, reference: string, at: Date) {
  const [locked] = await tx.select({ uuid: products.uuid }).from(products).where(eq(products.uuid, productUuid)).for("update");
  if (!locked) throw new RequestError("Stock product not found.");
  if (opening && await tx.$count(stockMovements, and(
    eq(stockMovements.product_id, productUuid), eq(stockMovements.location_id, location.uuid),
  ))) return;
  // Server imports use a reserved device identity with no grants and never accept browser receipts.
  const id = createHash("sha256").update("bizly-import:" + location.uuid).digest("hex")
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, "$1-$2-$3-$4-$5");
  await tx.insert(devices).values({ uuid: id, location_id: location.uuid, name: "Catalog import", status: "retired",
    created_by: actor.uuid }).onConflictDoNothing();
  const [device] = await tx.update(devices).set({ last_resolved_sequence: sql`${devices.last_resolved_sequence} + 1` })
    .where(and(eq(devices.uuid, id), eq(devices.location_id, location.uuid), eq(devices.status, "retired")))
    .returning({ sequence: devices.last_resolved_sequence });
  if (!device) throw new RequestError("Import device is unavailable.");
  const [receipt] = await tx.insert(syncReceipts).values({
    reference, kind: "stock_count", content_hash: createHash("sha256").update(reference + ":" + counted).digest("hex"),
    location_id: location.uuid, device_id: id, user_id: actor.uuid, sequence: device.sequence,
    version: 1, occurred_at: at, payload: { productUuid, counted }, status: "applied", applied_at: new Date(),
    created_by: actor.uuid,
  }).returning();
  if (!receipt) throw new RequestError("Could not record stock count.");
  await applyStock(tx, receipt, productUuid, { counted }, opening ? "import opening stock" : "import stock count");
}

async function applyRow(tx: TradingTransaction, entity: Entity, row: Row, key: string, exponent: number,
  location: ImportLocation | undefined, actor: Actor, reference: string, at: Date) {
  const audit = { updated_by: actor.uuid, updated_time: new Date() };
  if (entity === "categories") {
    const values = { name: key, ...audit,
      ...(row.description ? { description: field(row, "description", 500) } : {}),
      ...(row.display_order ? { display_order: number(row.display_order, "display order") } : {}),
      ...(row.active ? { is_active: bool(row.active, "active") } : {}) };
    const [result] = await tx.insert(categories).values({ ...values, created_by: actor.uuid })
      .onConflictDoUpdate({ target: categories.name, targetWhere: sql`not ${categories.is_deleted}`, set: values })
      .returning({ uuid: categories.uuid });
    return result!.uuid;
  }
  if (entity === "menus") {
    const skuList = names(row.products, "menu product list");
    const records = skuList.length ? await tx.select({ uuid: products.uuid, name: products.name, variant_name: products.variant_name, sku: products.sku }).from(products)
      .where(and(inArray(products.sku, skuList), eq(products.is_deleted, false))) : [];
    const bySku = new Map(records.map(record => [record.sku, record]));
    const items = skuList.map((sku, display_order) => {
      const product = bySku.get(sku);
      if (!product) throw new RequestError("A menu product SKU was not found.");
      return { product_id: product.uuid, name: sellableName(product), price_minor: null, display_order };
    });
    const values = { name: key, ...audit, ...(row.products ? { items } : {}),
      ...(row.description ? { description: field(row, "description", 500) } : {}),
      ...(row.active ? { is_active: bool(row.active, "active") } : {}) };
    const [result] = await tx.insert(menus).values({ ...values, created_by: actor.uuid })
      .onConflictDoUpdate({ target: menus.name, targetWhere: sql`not ${menus.is_deleted}`, set: values })
      .returning({ uuid: menus.uuid, is_active: menus.is_active, items: menus.items });
    if (result!.is_active) await requireAvailableMenuItem(tx, result!.items);
    else await unpublishMenu(tx, result!.uuid, actor.uuid);
    return result!.uuid;
  }
  if (entity === "pricing_rules") {
    const { targetNames, ...definition } = pricingDefinition(row, exponent);
    const targets: typeof pricingRules.$inferInsert.targets = [];
    if (definition.applies_to === "products") {
      const records = await tx.select({ id: products.uuid, name: products.name }).from(products)
        .where(and(inArray(products.sku, targetNames), eq(products.is_deleted, false)));
      targets.push(...records.map(record => ({ ...record, kind: "product" as const })));
    } else if (definition.applies_to === "categories") {
      const records = await tx.select({ id: categories.uuid, name: categories.name }).from(categories)
        .where(and(inArray(categories.name, targetNames), eq(categories.is_deleted, false)));
      targets.push(...records.map(record => ({ ...record, kind: "category" as const })));
    }
    if (targets.length !== targetNames.length) throw new RequestError("A pricing rule target was not found.");
    const values = { ...definition, ...audit, name: key, targets };
    const [result] = await tx.insert(pricingRules).values({ ...values, created_by: actor.uuid })
      .onConflictDoUpdate({ target: [pricingRules.kind, pricingRules.name], targetWhere: sql`not ${pricingRules.is_deleted}`,
        set: { ...values, version: sql`${pricingRules.version} + 1` } }).returning({ uuid: pricingRules.uuid });
    return result!.uuid;
  }
  const threshold = row.low_stock_threshold ? { low_stock_threshold: number(row.low_stock_threshold, "low stock threshold") } : {};
  if (entity === "inventory") {
    const [product] = await tx.select({ uuid: products.uuid }).from(products)
      .where(and(eq(products.sku, key), eq(products.is_deleted, false), eq(products.track_inventory, true)));
    if (!location || !product) throw new RequestError("An active location and stock-tracked SKU are required.");
    await recordCount(tx, product.uuid, number(row.stock || row.opening_stock, "stock"), location, actor, !!row.opening_stock, reference, at);
    if (row.low_stock_threshold) await tx.update(products).set({ ...threshold, ...audit }).where(eq(products.uuid, product.uuid));
    return product.uuid;
  }
  const categoryName = field(row, "category", 150);
  const [category] = categoryName ? await tx.select({ id: categories.uuid, name: categories.name }).from(categories)
    .where(and(eq(categories.name, categoryName), eq(categories.is_deleted, false))) : [];
  if (categoryName && !category) throw new RequestError("Category was not found.");
  const size = sellableSize(row);
  const values = { ...audit, ...threshold, name: field(row, "name", 200, true), sku: key || null,
    ...(size.variant_name ? { variant_name: size.variant_name } : {}),
    price_minor: productPrice(row, exponent),
    ...(category ? { categories: [category] } : {}),
    ...(row.description ? { description: field(row, "description", 1000) } : {}),
    ...(row.track_inventory ? { track_inventory: bool(row.track_inventory, "track inventory") } : {}),
    ...(row.taxable ? { is_taxable: bool(row.taxable, "taxable") } : {}),
    ...(row.active ? { is_available: bool(row.active, "active") } : {}) };
  const base = tx.insert(products).values({ ...values, ...size, created_by: actor.uuid });
  const [result] = await (key ? base.onConflictDoUpdate({ target: products.sku, targetWhere: sql`not ${products.is_deleted}`, set: values }) : base)
    .returning({ uuid: products.uuid, trackInventory: products.track_inventory,
      stock_unit: products.stock_unit, units_per_sale: products.units_per_sale });
  validateSellableSize(size, result);
  if (row.opening_stock) {
    if (!location || !result!.trackInventory) throw new RequestError("Opening stock requires an active location and tracked inventory.");
    await recordCount(tx, result!.uuid, number(row.opening_stock, "opening stock"), location, actor, true, reference, at);
  }
  return result!.uuid;
}

function readUpload(request: FastifyRequest) {
  const actor = tenantAccount(request);
  if (actor?.role_code !== "VENDOR_OWNER") throw new RequestError("Owner access required.", 403);
  const body = request.body;
  if (!isObject(body) || typeof body.entity !== "string" || !Object.hasOwn(importContracts, body.entity) ||
      typeof body.filename !== "string" || !body.filename.length || body.filename.length > 255 ||
      typeof body.content !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.content) ||
      (body.location_uuid !== undefined && !isUuid(body.location_uuid))) throw new RequestError("Invalid import request.");
  const { filename, location_uuid } = body;
  const entity = body.entity as Entity;
  const file = Buffer.from(body.content, "base64");
  if (file.length > maxImportBytes || file.toString("base64") !== body.content) throw new RequestError("Invalid file or file exceeds 512 KB.");
  return { actor, filename, location_uuid, entity, file };
}

function checkCurrency(expected: Awaited<ReturnType<typeof readImportFile>>["currency"], profile: { code: string; currency: number }, entity: Entity) {
  if ((entity === "products" || entity === "pricing_rules") && expected &&
      (expected.code !== profile.code || expected.exponent !== profile.currency)) {
    throw new RequestError("The file currency does not match this workspace's " + profile.code + " settings.");
  }
}

function prepareRows(rows: Awaited<ReturnType<typeof readImportFile>>["rows"], entity: Entity, exponent: number) {
  const seen = new Set<string>();
  return rows.map(entry => {
    let naturalKey: string | undefined;
    let message = entry.error;
    if (entry.values) {
      try {
        naturalKey = validateRow(entity, entry.values, exponent);
        const identity = rowIdentity(entity, entry.values, naturalKey);
        if (identity && seen.has(identity)) throw new RequestError("Duplicate key in this file.");
        if (identity) seen.add(identity);
      } catch (error) {
        if (!(error instanceof RequestError)) throw error;
        message = error.message;
        naturalKey ??= (entry.values[entity === "inventory" || entity === "products" ? "sku" : "name"] ?? "").slice(0, 150);
      }
    }
    return { ...entry, naturalKey, error: message };
  });
}

export async function previewImport(request: FastifyRequest, reply: FastifyReply) {
  try {
    const { filename, entity, file } = readUpload(request);
    const parsed = await readImportFile(file, filename, entity);
    const [profile] = await getTradingDatabase().select({ currency: business.currency_exponent, code: business.currency_code })
      .from(business).where(eq(business.business_key, "business"));
    if (!profile) throw new RequestError("Business settings unavailable.", 409);
    checkCurrency(parsed.currency, profile, entity);
    const rows = prepareRows(parsed.rows, entity, profile.currency).map(row => ({
      row_number: row.number, natural_key: row.naturalKey || null, error: row.error ?? null,
    }));
    return reply.send(formatSuccessResponse({ message: "File preview ready.", data: {
      total: rows.length, rows, absent: parsed.absent, bundle: parsed.bundle, failed: rows.filter(row => row.error).length,
    } }));
  } catch (error) {
    return respondToError(reply, "import preview", error);
  }
}

export async function submitImport(request: FastifyRequest, reply: FastifyReply) {
  try {
    const { actor, filename, location_uuid, entity, file } = readUpload(request);
    const parsed = await readImportFile(file, filename, entity);
    if (parsed.absent) throw new RequestError("This file does not include " + entity + ".");
    const result = await getTradingDatabase().transaction(async tx => {
      const [profile] = await tx.select({ uuid: business.uuid, currency: business.currency_exponent, code: business.currency_code })
        .from(business).where(eq(business.business_key, "business")).for("update");
      if (!profile) throw new RequestError("Business settings unavailable.", 409);
      checkCurrency(parsed.currency, profile, entity);
      const [location] = await tx.select({ uuid: locations.uuid }).from(locations).where(and(
        eq(locations.business_id, profile.uuid), eq(locations.is_active, true),
        isUuid(location_uuid) ? eq(locations.uuid, location_uuid) : eq(locations.is_default, true),
      ));
      if ((location_uuid || entity === "inventory") && !location) throw new RequestError("Active import location not found.", 404);
      const contentHash = createHash("sha256").update(entity + ":" + (location?.uuid ?? "none") + ":").update(file).digest("hex");
      const [previous] = await tx.select({ uuid: importBatches.uuid }).from(importBatches)
        .where(and(eq(importBatches.content_hash, contentHash), eq(importBatches.status, "completed"))).limit(1);
      if (previous) {
        const saved = await tx.select().from(importRows).where(eq(importRows.batch_id, previous.uuid)).orderBy(importRows.row_number);
        return { uuid: previous.uuid, rows: saved };
      }
      const [batch] = await tx.insert(importBatches).values({ entity, filename, status: "processing", content_hash: contentHash,
        actor_id: actor.uuid, created_by: actor.uuid }).returning().catch((error: unknown) => {
          const cause = error instanceof DrizzleQueryError ? error.cause : error;
          if (entity === "pricing_rules" && isObject(cause) && cause.code === "23514" &&
              cause.constraint_name === "import_batches_entity_check") {
            throw new RequestError("Pricing rule imports require migration 0017 on this vendor database. Apply it, then retry the same file.", 409);
          }
          throw error;
        });
      const report = [];
      for (const entry of prepareRows(parsed.rows, entity, profile.currency)) {
        const naturalKey = entry.naturalKey;
        let target: string | undefined;
        let message = entry.error;
        if (entry.values && naturalKey !== undefined && !message) {
          try {
            target = await tx.transaction(savepoint => applyRow(savepoint, entity, entry.values!, naturalKey!, profile.currency,
              location, actor, `import:${batch!.uuid}:${entry.number}`, batch!.created_time));
          } catch (error) {
            const code = databaseErrorCode(error);
            if (!(error instanceof RequestError || error instanceof ReceiptIssue || code?.startsWith("22") || code?.startsWith("23"))) throw error;
            message = error instanceof RequestError || error instanceof ReceiptIssue ? error.message : "Row violates a database constraint.";
          }
        }
        report.push({ batch_id: batch!.uuid, row_number: entry.number, natural_key: naturalKey || null,
          target_id: target ?? null, error: message ?? null, created_by: actor.uuid });
      }
      const saved = report.length ? await tx.insert(importRows).values(report).returning() : [];
      await tx.update(importBatches).set({ status: "completed", finished_at: new Date() }).where(eq(importBatches.id, batch!.id));
      return { uuid: batch!.uuid, rows: saved };
    });
    return reply.code(201).send(formatSuccessResponse({ message: "Import completed.", data: {
      ...result, total: result.rows.length, failed: result.rows.filter(row => row.error).length,
    } }));
  } catch (error) {
    return respondToError(reply, "import", error);
  }
}

export async function importReport(request: FastifyRequest, reply: FastifyReply) {
  try {
    const { id } = request.params as { id?: string };
    const db = getTradingDatabase();
    const [batch] = await db.select({ uuid: importBatches.uuid }).from(importBatches).where(recordIdentity(importBatches, id));
    if (!batch) throw new RequestError("Import batch not found.", 404);
    const page = parsePage(request.query);
    const scope = and(eq(importRows.batch_id, batch.uuid), gt(importRows.row_number, 0));
    const rows = await db.select({ row_number: importRows.row_number, natural_key: importRows.natural_key,
      target_id: importRows.target_id, error: importRows.error }).from(importRows)
      .where(scope).orderBy(asc(importRows.row_number)).limit(page.limit).offset(page.skip);
    return reply.send(formatSuccessResponse({ message: "Import report fetched.", data: rows,
      pagination: buildPagination(page, await db.$count(importRows, scope)) }));
  } catch (error) {
    return respondToError(reply, "import report", error);
  }
}
