export type RecordRow = Record<string, unknown>
type FieldType = "text" | "textarea" | "number" | "checkbox" | "select" | "password" | "email" | "references" | "menu-schedule"
export type EditorField = {
  key: string; label: string; type?: FieldType; required?: boolean; initial?: string | number | boolean
  choices?: string[]; source?: string; max?: number; createOnly?: boolean
}
export type RecordColumn = { key: string; label: string; className?: string; format?: "badge" | "date" | "money" | "order-total" | "order-type" | "reference" | "count" | "stock" | "sellable-product" | "pricing-value" | "pricing-method" }
export type VendorRecords = {
  endpoint: string; singular: string; columns: RecordColumn[]; fields?: EditorField[]
  searchPlaceholder?: string; unpaginated?: boolean; deletable?: boolean; filters?: Record<string, string>
}
const label = (key: string, title: string, required = true): EditorField => ({ key, label: title, required })
const description: EditorField = { key: "description", label: "Description", type: "textarea", max: 500 }
const active: EditorField = { key: "is_active", label: "Active", type: "checkbox", initial: true }
const name: RecordColumn = { key: "name", label: "Name", className: "min-w-28 sm:w-[28%]" }
const descriptionColumn: RecordColumn = { key: "description", label: "Description", className: "sm:w-2/5" }
const activeColumn: RecordColumn = { key: "is_active", label: "Active", format: "badge", className: "w-px whitespace-nowrap" }
const status: RecordColumn = { key: "status", label: "Status", format: "badge" }
export const staffGrants = ["catalog.edit", "inventory.adjust", "order.edit", "order.cancel", "order.return"]

export const vendorRecords: Record<string, VendorRecords> = {
  categories: {
    endpoint: "/categories", singular: "category", searchPlaceholder: "Category name or description", deletable: true,
    columns: [name, descriptionColumn, { key: "display_order", label: "Display order", className: "w-px text-right" }, activeColumn],
    fields: [label("name", "Name"), description, { key: "display_order", label: "Display order", type: "number", initial: 0 }, active],
  },
  products: {
    endpoint: "/products", singular: "product", searchPlaceholder: "Product name or SKU", deletable: true,
    columns: [name, { key: "variant_name", label: "Size" }, { key: "sku", label: "SKU" },
      { key: "price_minor", label: "Price", format: "money", className: "text-right" }, { key: "units_per_sale", label: "Units per sale", className: "text-right" },
      { key: "stock_on_hand", label: "On hand", format: "stock", className: "text-right" },
      { key: "is_available", label: "Available", format: "badge", className: "w-px whitespace-nowrap" }],
    fields: [
      label("name", "Name"), label("sku", "SKU", false), { ...description, max: 1000 },
      { key: "variant_name", label: "Size (e.g. Half plate or 500 g)", max: 80 },
      { key: "stock_unit", label: "Stock unit", type: "select", choices: ["unit", "piece", "portion", "gram", "millilitre"], initial: "unit", createOnly: true },
      { key: "units_per_sale", label: "Stock units per sale", type: "number", initial: 1, max: 1000000, createOnly: true },
      { key: "price_minor", label: "Price in minor units", type: "number", required: true },
      { key: "categories", label: "Categories", type: "references", source: "/categories" },
      { key: "is_available", label: "Available", type: "checkbox", initial: true },
      { key: "is_taxable", label: "Taxable", type: "checkbox", initial: true },
      { key: "track_inventory", label: "Track inventory", type: "checkbox" },
      { key: "stock", label: "Opening stock in stock units", type: "number", initial: 0, createOnly: true },
      { key: "low_stock_threshold", label: "Low stock threshold", type: "number", initial: 0 },
    ],
  },
  menus: {
    endpoint: "/menus", singular: "menu", searchPlaceholder: "Menu name or description", deletable: true,
    columns: [name, descriptionColumn,
      { key: "items", label: "Products", format: "count", className: "w-px text-right" }, activeColumn],
    fields: [label("name", "Name"), description, { key: "items", label: "Products", type: "references", source: "/products" },
      { key: "schedule", label: "Checkout schedule", type: "menu-schedule" }, { ...active, initial: false }],
  },
  pricing: {
    endpoint: "/pricing_rules", singular: "pricing rule", searchPlaceholder: "Pricing rule name", deletable: true,
    columns: [name, { key: "kind", label: "Type", format: "badge" }, { key: "value_type", label: "Calculation", format: "pricing-method" },
      { key: "value", label: "Value", format: "pricing-value", className: "w-px text-right" }, activeColumn],
    fields: [
      label("name", "Name"), { key: "kind", label: "Type", type: "select", choices: ["discount", "tax", "charge"], required: true },
      { key: "value_type", label: "Value type", type: "select", choices: ["percent", "fixed"], required: true },
      { key: "value", label: "Value in basis points or minor units", type: "number", required: true }, active,
      { key: "is_auto_apply", label: "Auto apply", type: "checkbox" },
      { key: "is_inclusive", label: "Included in the price", type: "checkbox" },
      { key: "is_taxable", label: "Taxable charge", type: "checkbox" },
    ],
  },
  staff: {
    endpoint: "/users", singular: "staff member", searchPlaceholder: "Name, username, or email", filters: { role_code: "VENDOR_STAFF" },
    columns: [name, { key: "user_name", label: "Username" }, { key: "email", label: "Email" }, status,
      { key: "revenue_visible", label: "Revenue access", format: "badge" }],
    fields: [
      label("name", "Full name"), label("user_name", "Username"), { key: "email", label: "Email", type: "email", required: true },
      { key: "password", label: "Password for active accounts", type: "password", createOnly: true },
      { key: "status", label: "Status", type: "select", choices: ["invited", "active", "deactivated"], initial: "invited" },
      { key: "discount_limit_bps", label: "Discount limit in basis points", type: "number", max: 10000, initial: 0 },
      { key: "revenue_visible", label: "View revenue", type: "checkbox" },
      { key: "locations", label: "Assigned locations", type: "references", source: "/locations" },
    ],
  },
  orders: {
    endpoint: "/orders", singular: "order", searchPlaceholder: "Order number or bill code",
    columns: [{ key: "order_number", label: "Order" }, { key: "customer_name", label: "Customer" },
      { key: "location", label: "Location", format: "reference" }, { key: "order_type", label: "Order type", format: "order-type" },
      { key: "totals", label: "Total", format: "order-total" }, { key: "payment_status", label: "Payment", format: "badge" },
      status, { key: "created_time", label: "Created", format: "date" }],
  },
  inventory: {
    endpoint: "/stock_balances", singular: "stock balance", searchPlaceholder: "Product, SKU, location",
    columns: [{ key: "product_name", label: "Product", format: "sellable-product" }, { key: "sku", label: "SKU" },
      { key: "location_name", label: "Location" }, { key: "quantity", label: "On hand", format: "stock" },
      { key: "updated_time", label: "Updated", format: "date" }],
  },
  inventoryLedger: {
    endpoint: "/stock_ledger", singular: "stock movement", searchPlaceholder: "Stock movement reason",
    columns: [{ key: "product", label: "Product", format: "reference" }, { key: "delta", label: "Change" },
      { key: "after", label: "Balance" }, { key: "reason", label: "Reason" }, { key: "created_time", label: "Recorded", format: "date" }],
  },
  locations: {
    endpoint: "/locations", singular: "location", searchPlaceholder: "Location name, code, or address",
    columns: [name, { key: "code", label: "Code" }, { key: "address", label: "Address" },
      { key: "is_default", label: "Default", format: "badge", className: "w-px" }, activeColumn],
    fields: [
      { key: "name", label: "Name", required: true, max: 200 },
      { key: "code", label: "Code", required: true, max: 32 },
      { key: "address", label: "Address", max: 500 },
      { key: "is_default", label: "Default location", type: "checkbox" },
      { key: "is_active", label: "Active", type: "checkbox", initial: true },
    ],
  },
  analytics: {
    endpoint: "/analytics", singular: "sales summary", unpaginated: true,
    columns: [{ key: "currency_code", label: "Currency" }, { key: "order_count", label: "Orders" },
      { key: "gross_minor", label: "Gross sales", format: "money" },
      { key: "discount_minor", label: "Discounts", format: "money" },
      { key: "tax_minor", label: "Tax", format: "money" }, { key: "charge_minor", label: "Charges", format: "money" },
      { key: "paid_minor", label: "Paid sales", format: "money" }, { key: "refund_minor", label: "Refunds", format: "money" },
      { key: "dine_in_count", label: "Dine-in orders" }, { key: "dine_in_minor", label: "Dine-in value", format: "money" },
      { key: "takeaway_count", label: "Takeaway orders" }, { key: "takeaway_minor", label: "Takeaway value", format: "money" }],
  },
  cash: {
    endpoint: "/cash_sessions", singular: "cash session", searchPlaceholder: "Drawer or reference",
    columns: [{ key: "drawer", label: "Drawer" }, { key: "reference", label: "Reference" },
      { key: "opened_at", label: "Opened", format: "date" }, { key: "closed_at", label: "Closed", format: "date" }],
  },
  devices: {
    endpoint: "/devices", singular: "device", searchPlaceholder: "Device name",
    columns: [name, status, { key: "ready_at", label: "Ready since", format: "date" },
      { key: "last_received_at", label: "Last sync", format: "date" }],
  },
  imports: {
    endpoint: "/import_batches", singular: "import", searchPlaceholder: "File name",
    columns: [{ key: "filename", label: "File" }, { key: "entity", label: "Data type", format: "badge" },
      status, { key: "finished_at", label: "Finished", format: "date" }],
  },
  reconciliation: {
    endpoint: "/reconciliation_exceptions", singular: "exception", searchPlaceholder: "Exception type",
    columns: [{ key: "kind", label: "Exception", format: "badge" },
      { key: "created_time", label: "Reported", format: "date" }, { key: "resolved_at", label: "Resolved", format: "date" },
      { key: "resolution", label: "Resolution" }],
  },
  notifications: {
    endpoint: "/notifications", singular: "notification", searchPlaceholder: "Notification text",
    columns: [{ key: "text", label: "Notification" }, { key: "read_at", label: "Read", format: "date" },
      { key: "created_time", label: "Received", format: "date" }],
  },
  audit: {
    endpoint: "/audit_events", singular: "audit event", searchPlaceholder: "Action or record type",
    columns: [{ key: "action", label: "Action" }, { key: "entity", label: "Record", format: "reference" },
      { key: "actor", label: "User", format: "reference" }, { key: "created_time", label: "Time", format: "date" }],
  },
}

export const analyticsPeriods = {
  today: "Today", last_7_days: "Last 7 days", last_30_days: "Last 30 days", last_2_days: "Last 2 Days", this_week: "This Week", this_month: "This Month",
}

export function recordLabel(value: string) {
  return value.replaceAll("_", " ").replace(/^[a-z]/, char => char.toUpperCase())
}

export function productLabel(product: { name: string; variant_name?: string | null }) {
  return product.variant_name ? `${product.name} (${product.variant_name})` : product.name
}

export function editorValues(form: FormData, fields: EditorField[], staff: boolean) {
  const output: RecordRow = staff ? { permissions: form.getAll("permissions").map(String) } : {}
  for (const field of fields) {
    const raw = form.get(field.key)
    if (field.type === "checkbox") output[field.key] = form.has(field.key)
    else if (field.type === "menu-schedule") {
      const start = String(form.get("schedule_start") ?? "")
      const end = String(form.get("schedule_end") ?? "")
      const days = form.getAll("schedule_day").map(Number)
      output[field.key] = start || end || days.length ? { days, start, end } : null
    }
    else if (field.type === "references" && form.has(field.key + "_loaded")) {
      const refs = form.getAll(field.key).map(value => JSON.parse(String(value)) as { id: string; name: string })
      output[field.key] = field.key === "items" ? refs.map(({ id, name }, display_order) => {
        const price = String(form.get("menu-price-" + id) ?? "").trim()
        return { product_id: id, name, price_minor: price ? Number(price) : null, display_order }
      }) : refs
    } else if (raw !== null && field.type !== "references") {
      const value = String(raw).trim()
      if (value || !field.required && ["description", "sku", "address", "variant_name"].includes(field.key)) {
        output[field.key] = field.type === "number" ? Number(value) : value || null
      }
    }
  }
  return output
}
