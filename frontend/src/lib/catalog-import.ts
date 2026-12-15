import { workspaceApi } from "@/lib/api"

export const importSteps = [
  {
    entity: "categories", label: "Categories", hint: "Create the groups you use to organize your products.",
    columns: ["name", "description"], example: ["Breakfast", "South Indian breakfast dishes"],
  },
  {
    entity: "products", label: "Products", hint: "Add products with a SKU, a price in your shop’s currency, and an existing category name.",
    columns: ["sku", "name", "price", "category", "track_inventory", "variant_name", "stock_unit", "units_per_sale"],
    example: ["IDLI-02", "Idli", "40.00", "Breakfast", "true", "Full plate", "piece", "2"],
  },
  {
    entity: "menus", label: "Menus", hint: "Group products into menus. Separate product SKUs with a vertical bar (|).",
    columns: ["name", "description", "products"], example: ["Breakfast menu", "Available at the breakfast counter", "IDLI-02"],
  },
  {
    entity: "pricing_rules", label: "Pricing rules", hint: "Add a discount, tax, or charge. Enter fixed values in your shop’s currency and rates as percentages.",
    columns: ["name", "kind", "value_type", "value", "order_types", "active", "auto_apply"],
    example: ["Packing charge", "charge", "fixed", "5.00", "take_away", "false", "false"],
  },
  {
    entity: "inventory", label: "Inventory", hint: "Enter the counted quantity in each SKU’s stock unit at the selected location.",
    columns: ["sku", "stock", "low_stock_threshold"], example: ["IDLI-02", "40", "8"],
  },
] as const

type ImportEntity = typeof importSteps[number]["entity"]
export const importFileLimit = 512 * 1024
export const importFileExtensions = ".csv,.xls,.xlsx,.json"

export type ImportRow = { row_number: number; natural_key: string | null; error: string | null }
export type ImportPreview = { total: number; rows: ImportRow[]; absent?: boolean; bundle?: boolean }
export type ImportResult = { uuid: string; total: number; failed: number; rows: ImportRow[] }

export async function prepareCatalogImport(file: File, entity: ImportEntity, location: string) {
  if (!file.size || file.size > importFileLimit || !/\.(csv|xls|xlsx|json)$/i.test(file.name)) {
    throw new Error("Choose a CSV, XLS, XLSX, or JSON file under 512 KB.")
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const chunks: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)))
  }
  return { entity, filename: file.name, content: btoa(chunks.join("")), ...(location ? { location_uuid: location } : {}) }
}

type ImportPayload = Awaited<ReturnType<typeof prepareCatalogImport>>
export const catalogImportApi = {
  preview: (body: ImportPayload) => workspaceApi.create<ImportPreview>("/import_batches/preview", body),
  commit: (body: ImportPayload) => workspaceApi.create<ImportResult>("/import_batches", body),
}

export function downloadImportCsv(filename: string, columns: readonly string[], rows: readonly (readonly unknown[])[]) {
  const quote = (value: unknown) => {
    const text = String(value ?? "")
    return '"' + (/^[=+@\-\s]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"'
  }
  const csv = [columns.join(","), ...rows.map(row => row.map(quote).join(","))].join("\r\n")
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }))
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
