import { inflateRawSync } from "node:zlib";
import { parse as parseCsv } from "csv-parse/sync";
import { readSheet } from "read-excel-file/node";
import { SaxesParser } from "saxes";
import { isObject, RequestError } from "../helper/rest.controller.ts";

export const maxImportBytes = 512 * 1024;
export const importBodyLimit = Math.ceil(maxImportBytes / 3) * 4 + 4096;
export const importContracts = {
  categories: ["name"], products: ["name", "price"], menus: ["name"],
  pricing_rules: ["name", "kind", "value_type", "value"], inventory: ["sku", "stock"],
} as const;
export type ImportEntity = keyof typeof importContracts;
export type ImportRow = Record<string, string>;
type ParsedRow = { number: number; values?: ImportRow; error?: string };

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

const maxRows = 2000;
const maxColumns = 30;

function cell(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number" && Number.isFinite(value) || typeof value === "boolean") return String(value);
  if (typeof value === "string") return value.trim();
  throw new RequestError("Use plain text, numbers, or yes/no values.");
}

function listCell(value: unknown) {
  if (!Array.isArray(value)) return cell(value);
  if (value.length > 250) throw new RequestError("A list can contain at most 250 values.");
  return value.map(value => {
    const text = cell(value);
    if (!text || text.includes("|")) throw new RequestError("Invalid list value.");
    return text;
  }).join("|");
}

function jsonValues(entry: unknown, entity: ImportEntity, seed: boolean): ImportRow {
  if (!isObject(entry)) throw new RequestError("Each JSON row must be an object.");
  const row: ImportRow = Object.create(null) as ImportRow;
  const copy = (key: string, value: unknown = entry[key]) => { row[key] = cell(value); };
  copy("name");
  copy("active", entry.active ?? entry.is_available ?? entry.is_active);
  switch (entity) {
    case "categories":
      copy("description");
      copy("display_order");
      break;
    case "products":
      copy("sku");
      copy("variant_name");
      copy("stock_unit");
      copy("units_per_sale");
      copy("price");
      copy("price_minor");
      copy("description");
      copy("category", entry.category ?? entry.category_name);
      copy("track_inventory");
      copy("opening_stock");
      copy("low_stock_threshold");
      copy("taxable", entry.taxable ?? entry.is_taxable);
      break;
    case "menus":
      copy("description");
      row.products = listCell(entry.products ?? entry.product_skus);
      break;
    case "pricing_rules":
      copy("kind");
      copy("value_type");
      copy("value", seed ? null : entry.value);
      copy("value_minor", entry.value_minor ?? (seed ? entry.value : null));
      copy("scope");
      copy("applies_to");
      row.order_types = listCell(entry.order_types);
      row.targets = listCell(entry.targets);
      copy("inclusive", entry.inclusive ?? entry.is_inclusive);
      copy("taxable", entry.taxable ?? entry.is_taxable);
      copy("auto_apply", entry.auto_apply ?? entry.is_auto_apply);
      break;
    case "inventory":
      copy("sku");
      copy("stock");
      copy("opening_stock");
      copy("low_stock_threshold");
      break;
  }
  return row;
}

function toParsedRow(number: number, values: () => ImportRow): ParsedRow {
  try { return { number, values: values() }; }
  catch (error) {
    if (!(error instanceof RequestError)) throw error;
    return { number, error: error.message };
  }
}

function readJson(file: Buffer, entity: ImportEntity) {
  const document: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(file));
  const bundle = isObject(document);
  const section: unknown = bundle ? document[entity] : document;
  const seed = bundle && document.seed_version === 1;
  const rows = entity === "inventory" && isObject(section) ? section.opening_counts : section;
  if (bundle && !Object.hasOwn(document, entity) && Object.keys(importContracts).some(key => Object.hasOwn(document, key))) {
    return { bundle, absent: true, rows: [] as ParsedRow[], currency: undefined };
  }
  if (!Array.isArray(rows)) throw new RequestError("Use a JSON array of rows or a catalog JSON with a " + entity + " section.");
  if (!rows.length || rows.length > maxRows) throw new RequestError("Include between 1 and 2,000 rows.");
  const profile = seed && isObject(document.business_profile) ? document.business_profile : undefined;
  const currency = profile && typeof profile.currency_code === "string" && Number.isInteger(profile.currency_exponent)
    ? { code: profile.currency_code, exponent: profile.currency_exponent } : undefined;
  return { bundle, absent: false, rows: rows.map((entry, i) => toParsedRow(i + 1, () => jsonValues(entry, entity, seed))), currency };
}

async function readLegacyExcel(file: Buffer): Promise<unknown[][]> {
  const signature = Buffer.from("d0cf11e0a1b11ae1", "hex");
  if (!file.subarray(0, signature.length).equals(signature)) throw new RequestError("Choose a valid Excel .xls workbook.");
  const { read, utils } = await import("xlsx");
  const workbook = read(file, {
    type: "buffer", sheets: 0, sheetRows: maxRows + 2, cellFormula: false, cellHTML: false, cellText: false,
  });
  const name = workbook.SheetNames[0];
  const sheet = name && Object.hasOwn(workbook.Sheets, name) ? workbook.Sheets[name] : undefined;
  if (!sheet) throw new RequestError("The workbook has no worksheet.");
  const range = utils.decode_range(sheet["!fullref"] ?? sheet["!ref"] ?? "A1");
  if (range.e.r > maxRows || range.e.c >= maxColumns) throw new RequestError("Import at most 2,000 rows and 30 columns.");
  return utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null, blankrows: true });
}

export async function readImportFile(file: Buffer, filename: string, entity: ImportEntity) {
  if (!/\.(json|csv|xlsx?)$/i.test(filename)) throw new RequestError("Choose a JSON, CSV, XLS, or XLSX file.");
  let sheet: unknown[][];
  try {
    if (/\.json$/i.test(filename)) return readJson(file, entity);
    if (/\.xlsx$/i.test(filename)) {
      checkZip(file);
      sheet = await readSheet(file, { parseNumber: value => value });
    } else if (/\.xls$/i.test(filename)) {
      sheet = await readLegacyExcel(file);
    } else {
      const csv = new TextDecoder("utf-8", { fatal: true }).decode(file);
      if (csv.includes("\0")) throw new RequestError("Invalid CSV file.");
      sheet = parseCsv(csv, { bom: true, relax_column_count: true, max_record_size: 20000, to: maxRows + 2 }) as unknown[][];
    }
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("The import file could not be read.");
  }
  const headerRow = sheet[0];
  if (!headerRow?.length) throw new RequestError("The file has no header row.");
  if (sheet.length > maxRows + 1 || headerRow.length > maxColumns) throw new RequestError("Import at most 2,000 rows and 30 columns.");
  const headers = headerRow.map(value => cell(value).toLowerCase());
  while (headers.at(-1) === "") headers.pop();
  if (headers.some(header => !header || ["__proto__", "prototype", "constructor"].includes(header)) ||
      new Set(headers).size !== headers.length ||
      !importContracts[entity].every(header => headers.includes(header) ||
        header === "stock" && headers.includes("opening_stock"))) {
    throw new RequestError("Check the required column names: " + importContracts[entity].join(", ") + ".");
  }
  const rows: ParsedRow[] = [];
  for (const [index, raw] of sheet.slice(1).entries()) {
    const row = toParsedRow(index + 2, () => {
      if (raw.slice(headers.length).some(value => value != null && value !== "")) {
        throw new RequestError("The row has data outside the headers.");
      }
      const values: ImportRow = Object.create(null) as ImportRow;
      headers.forEach((header, index) => { values[header] = cell(raw[index]); });
      return values;
    });
    if (row.error || row.values && Object.values(row.values).some(Boolean)) rows.push(row);
  }
  if (!rows.length) throw new RequestError("The file has no data rows.");
  return { rows, bundle: false, absent: false, currency: undefined };
}
