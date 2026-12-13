import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { parse as parseCsv } from "csv-parse/sync";
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { readSheet } from "read-excel-file/node";
import { SaxesParser } from "saxes";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { business, categories, menus, products } from "../../drizzle/schema.ts";
import { devices, importBatches, importRows, locations, stockMovements, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { applyStock, ReceiptIssue } from "../db/sync-stock.ts";
import type { TradingTransaction } from "../db/workflow-connections.ts";
import { formatSuccessResponse } from "../helper/response-formatter.ts";
import { databaseErrorCode, isObject, isUuid, recordIdentity, RequestError, respondToError } from "../helper/rest.controller.ts";
import { tenantAccount } from "../router/tenant-access.ts";

const maxBytes = 512 * 1024;
const contracts = {
  categories: ["name"], products: ["name", "price"], menus: ["name"], inventory: ["sku", "stock"],
} as const;
type Entity = keyof typeof contracts;
type Row = Record<string, string>;
type ImportLocation = { uuid: string };
type Actor = { uuid: string };
export const importBodyLimit = Math.ceil(maxBytes / 3) * 4 + 4096;

function checkWorksheet(xml: Buffer) {
  let worksheet = false;
  let cells = 0;
  let rows = 0;
  const withinBounds = (value: string) => {
    const position = /^([A-Z]{1,2})([1-9][0-9]{0,3})$/.exec(value);
    const column = position?.[1]?.split("").reduce((count, letter) => count * 26 + letter.charCodeAt(0) - 64, 0);
    return !!position && Number(position[2]) <= 2001 && !!column && column <= 30;
  };
  const parser = new SaxesParser();
  parser.on("doctype", () => { throw new RequestError("Unsupported XLSX XML."); });
  parser.on("opentag", tag => {
    const name = tag.name.split(":").at(-1);
    if (name === "worksheet") worksheet = true;
    if (!worksheet) return;
    if (name === "row" && (++rows > 2001 || (tag.attributes.r && !/^[1-9][0-9]{0,3}$/.test(tag.attributes.r)) ||
      Number(tag.attributes.r) > 2001)) throw new RequestError("Import at most 2,000 rows.");
    if ((name === "c" && (++cells > 60030 || !withinBounds(tag.attributes.r ?? ""))) ||
      (name === "dimension" && !(tag.attributes.ref ?? "").split(":").every(withinBounds))) {
      throw new RequestError("Import at most 2,000 rows and 30 columns.");
    }
  });
  parser.write(new TextDecoder("utf-8", { fatal: true }).decode(xml)).close();
}

function checkZip(buffer: Buffer) {
  // Keep workbook expansion bounded before loading its XML.
  const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > buffer.length || buffer.readUInt16LE(end + 4) || buffer.readUInt16LE(end + 6)) {
    throw new RequestError("Invalid XLSX file.");
  }
  const entries = buffer.readUInt16LE(end + 10);
  const directory = buffer.readUInt32LE(end + 16);
  let offset = directory;
  let expanded = 0;
  if (!entries || entries > 200) throw new RequestError("XLSX contains too many parts.");
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > end || buffer.readUInt32LE(offset) !== 0x02014b50) throw new RequestError("Invalid XLSX directory.");
    const compression = buffer.readUInt16LE(offset + 10);
    const compressed = buffer.readUInt32LE(offset + 20);
    const size = buffer.readUInt32LE(offset + 24);
    const local = buffer.readUInt32LE(offset + 42);
    if ((buffer.readUInt16LE(offset + 8) & 1) || local + 30 > directory || buffer.readUInt32LE(local) !== 0x04034b50) {
      throw new RequestError("Invalid XLSX entry.");
    }
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    if (start + compressed > directory || ![0, 8].includes(compression)) throw new RequestError("Invalid XLSX entry size.");
    expanded += size;
    if (expanded > 8 * 1024 * 1024) throw new RequestError("Expanded XLSX exceeds the import limit.");
    const data = buffer.subarray(start, start + compressed);
    const entry = compression === 0 ? data : inflateRawSync(data, { maxOutputLength: Math.max(1, size) });
    if (entry.length !== size) throw new RequestError("Invalid XLSX entry size.");
    const name = buffer.toString("utf8", offset + 46, offset + 46 + buffer.readUInt16LE(offset + 28));
    if (/\.xml$/i.test(name)) checkWorksheet(entry);
    offset += 46 + buffer.readUInt16LE(offset + 28) + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
  }
}

async function readRows(file: Buffer, filename: string, entity: Entity) {
  let sheet: unknown[][];
  try {
    if (/\.xlsx$/i.test(filename)) {
      checkZip(file);
      sheet = await readSheet(file, { parseNumber: value => value });
    } else if (/\.csv$/i.test(filename)) {
      const csv = new TextDecoder("utf-8", { fatal: true }).decode(file);
      if (csv.includes("\0")) throw new RequestError("Invalid CSV file.");
      sheet = parseCsv(csv, { bom: true, relax_column_count: true, max_record_size: 20000 }) as unknown[][];
    } else throw new RequestError("Choose CSV or XLSX.");
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("The import file could not be read.");
  }
  const headerRow = sheet[0];
  if (!headerRow?.length) throw new RequestError("The file has no header row.");
  if (sheet.length > 2001 || headerRow.length > 30) throw new RequestError("Import at most 2,000 rows and 30 columns.");
  const cell = (value: unknown): string => {
    if (value == null) return "";
    if (typeof value === "string" || typeof value === "boolean" || typeof value === "number") return String(value).trim();
    throw new RequestError("Use plain text or numbers in import cells.");
  };
  const headers = headerRow.map(value => cell(value).toLowerCase());
  while (headers.at(-1) === "") headers.pop();
  if (headers.some(header => !header) || new Set(headers).size !== headers.length ||
      !contracts[entity].every(header => headers.includes(header))) throw new RequestError("Required headers are missing or duplicated.");
  const rows: { number: number; values?: Row; error?: string }[] = [];
  for (let number = 2; number <= sheet.length; number++) {
    const row = sheet[number - 1] ?? [];
    try {
      const values = Object.fromEntries(headers.map((header, idx) => [header, cell(row[idx])]));
      if (row.slice(headers.length).some(value => value !== null && value !== "")) throw new RequestError("The row has data outside the headers.");
      if (Object.values(values).some(Boolean)) rows.push({ number, values });
    } catch (error) {
      rows.push({ number, error: error instanceof RequestError ? error.message : "Invalid row." });
    }
  }
  return rows;
}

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
    const items = [];
    const skuList = row.products?.split("|").map(value => value.trim()) ?? [];
    if (skuList.length > 250 || new Set(skuList).size !== skuList.length) throw new RequestError("Invalid menu product list.");
    for (const sku of skuList) {
      if (!sku) continue;
      const [product] = await tx.select({ uuid: products.uuid, name: products.name }).from(products)
        .where(and(eq(products.sku, sku), eq(products.is_deleted, false)));
      if (!product) throw new RequestError("A menu product SKU was not found.");
      items.push({ product_id: product.uuid, name: product.name, price_minor: null, display_order: items.length });
    }
    const values = { name: key, ...audit, ...(row.products ? { items } : {}),
      ...(row.active ? { is_active: bool(row.active, "active") } : {}) };
    const [result] = await tx.insert(menus).values({ ...values, created_by: actor.uuid })
      .onConflictDoUpdate({ target: menus.name, targetWhere: sql`not ${menus.is_deleted}`, set: values })
      .returning({ uuid: menus.uuid });
    return result!.uuid;
  }
  const threshold = row.low_stock_threshold ? { low_stock_threshold: number(row.low_stock_threshold, "low stock threshold") } : {};
  if (entity === "inventory") {
    const [product] = await tx.select({ uuid: products.uuid }).from(products)
      .where(and(eq(products.sku, key), eq(products.is_deleted, false), eq(products.track_inventory, true)));
    if (!location || !product) throw new RequestError("An active location and stock-tracked SKU are required.");
    await recordCount(tx, product.uuid, number(row.stock, "stock"), location, actor, false, reference, at);
    if (row.low_stock_threshold) await tx.update(products).set({ ...threshold, ...audit }).where(eq(products.uuid, product.uuid));
    return product.uuid;
  }
  const categoryName = field(row, "category", 150);
  const [category] = categoryName ? await tx.select({ id: categories.uuid, name: categories.name }).from(categories)
    .where(and(eq(categories.name, categoryName), eq(categories.is_deleted, false))) : [];
  if (categoryName && !category) throw new RequestError("Category was not found.");
  const values = { ...audit, ...threshold, name: field(row, "name", 200, true), sku: key || null,
    price_minor: number(row.price, "price", exponent, Number.MAX_SAFE_INTEGER),
    ...(category ? { categories: [category] } : {}),
    ...(row.description ? { description: field(row, "description", 1000) } : {}),
    ...(row.track_inventory ? { track_inventory: bool(row.track_inventory, "track inventory") } : {}),
    ...(row.active ? { is_available: bool(row.active, "active") } : {}) };
  const base = tx.insert(products).values({ ...values, created_by: actor.uuid });
  const [result] = await (key ? base.onConflictDoUpdate({ target: products.sku, targetWhere: sql`not ${products.is_deleted}`, set: values }) : base)
    .returning({ uuid: products.uuid, trackInventory: products.track_inventory });
  if (row.opening_stock) {
    if (!location || !result!.trackInventory) throw new RequestError("Opening stock requires an active location and tracked inventory.");
    await recordCount(tx, result!.uuid, number(row.opening_stock, "opening stock"), location, actor, true, reference, at);
  }
  return result!.uuid;
}

export async function submitImport(request: FastifyRequest, reply: FastifyReply) {
  try {
    const actor = tenantAccount(request);
    if (actor?.role_code !== "VENDOR_OWNER") throw new RequestError("Owner access required.", 403);
    const body = request.body;
    if (!isObject(body) || typeof body.entity !== "string" || !Object.hasOwn(contracts, body.entity) ||
        typeof body.filename !== "string" || !body.filename.length || body.filename.length > 255 ||
        typeof body.content !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.content) ||
        (body.location_uuid !== undefined && !isUuid(body.location_uuid))) throw new RequestError("Invalid import request.");
    const { filename, location_uuid } = body;
    const entity = body.entity as Entity;
    const file = Buffer.from(body.content, "base64");
    if (file.length > maxBytes || file.toString("base64") !== body.content) throw new RequestError("Invalid file or file exceeds 512 KB.");
    const rows = await readRows(file, filename, entity);
    const result = await getTradingDatabase().transaction(async tx => {
      const [profile] = await tx.select({ uuid: business.uuid, currency: business.currency_exponent })
        .from(business).where(eq(business.business_key, "business")).for("update");
      if (!profile) throw new RequestError("Business settings unavailable.", 409);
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
        actor_id: actor.uuid, created_by: actor.uuid }).returning();
      const report = [];
      const seen = new Set<string>();
      for (const entry of rows) {
        let naturalKey: string | undefined;
        let target: string | undefined;
        let message = entry.error;
        if (entry.values) {
          try {
            naturalKey = entity === "inventory" || entity === "products"
              ? field(entry.values, "sku", 64, entity === "inventory") : field(entry.values, "name", 150, true);
            if (naturalKey && seen.has(naturalKey)) throw new RequestError("Duplicate key in this file.");
            if (naturalKey) seen.add(naturalKey);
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
    const rows = await db.select({ row_number: importRows.row_number, natural_key: importRows.natural_key,
      target_id: importRows.target_id, error: importRows.error }).from(importRows)
      .where(and(eq(importRows.batch_id, batch.uuid), gt(importRows.row_number, 0))).orderBy(asc(importRows.row_number)).limit(2000);
    return reply.send(formatSuccessResponse({ message: "Import report fetched.", data: rows }));
  } catch (error) {
    return respondToError(reply, "import report", error);
  }
}
