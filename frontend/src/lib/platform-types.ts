export interface PlatformPlan {
  id: number
  code: string
  name: string
  staff_limit: number
  location_limit: number
  is_active: boolean
  price_minor: number | null
  price_currency: string | null
  billing_period: "monthly" | "yearly"
}

export type VendorStatus = "pending" | "active" | "suspended" | "pending_deletion" | "purged"

export const businessTypes = ["restaurant", "cafe", "grocery", "retail", "services", "other"] as const
const typeLabels = { restaurant: "Restaurant", cafe: "Café", grocery: "Grocery", retail: "Retail", services: "Services", other: "Other" }
export const businessTypeLabel = (type?: string | null, label?: string | null) =>
  type === "other" && label ? label : typeLabels[type as keyof typeof typeLabels] ?? "—"
export const businessTypeOptions = businessTypes.map(value => ({ value, label: businessTypeLabel(value) }))

export interface VendorProfile {
  name?: string
  setup_required?: boolean
  setup_completed?: boolean
  business_description?: string | null
  business_type?: string | null
  business_type_label?: string | null
  logo_url?: string | null
  owner_image_url?: string | null
  background_image_url?: string | null
}

export type VendorImageKind = "logo" | "owner" | "background" | "staff" | "product"
export interface VendorImage {
  uuid: string
  entity_uuid: string
  kind: VendorImageKind
  url: string
}

export interface VendorImageTargets {
  staff: { uuid: string; name: string | null; user_name: string }[]
  products: { uuid: string; name: string; categories: { id: string | number; name: string }[] }[]
}

export interface PlatformVendor {
  uuid: string
  business_name: string
  customer_code: string
  status: VendorStatus
  database_status: string
  plan_id: number
  plan_name: string
  plan_expires_at: string | null
  purge_after: string | null
  purged_at: string | null
  owner_name: string | null
  owner_email: string | null
  owner_phone: string | null
  organization_details: VendorProfile & { country: string; timezone: string; currency_code: string; currency_exponent: number }
}

export interface VendorDetail extends PlatformVendor {
  database_connection?: { database: string; role: string; host: string | null; port: number | null } | null
  activation: { expires_at: string; consumed_at: string | null } | null
  jobs: { kind: string; status: string; attempts: number; failure: string | null; updated_time?: string }[]
  payments: {
    id: number; reference: string; amount_minor: number; payment_status: string; recorded_at: string; expires_at: string
    currency_code: string | null; currency_exponent: number | null
  }[]
  history: { action: string; created_time: string; detail: { reason?: string } }[]
  deletion_request: { reason: string; created_time: string } | null
}

export interface PlatformOverview {
  vendors: { status: VendorStatus; count: number }[] | null
  plans: { name: string; count: number }[] | null
  jobs: { kind: string; status: string; count: number }[] | null
  worker_available: boolean
  trading: { orderCount: number; heldReceipts: number } | null
  order_activity?: { day: string; count: number }[]
  vendor_types?: { type: string | null; count: number }[]
  uptime_seconds: number
  api_health: { sampled_requests: number; error_rate: number; latency_p95_ms: number } | null
}

export const readableStatus = (value: string) => value.replaceAll("_", " ")
export const platformDate = (value: string | null, timeZone?: string) =>
  value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", ...(timeZone ? { timeZone } : {}) })
    .format(new Date(value)) : "—"
