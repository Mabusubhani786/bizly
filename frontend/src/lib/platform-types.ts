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
  organization_details: { country: string; timezone: string; currency_code: string; currency_exponent: number }
}

export interface VendorDetail extends PlatformVendor {
  activation: { expires_at: string; consumed_at: string | null } | null
  jobs: { kind: string; status: string; attempts: number; failure: string | null }[]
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
  uptime_seconds: number
  api_health: { sampled_requests: number; error_rate: number; latency_p95_ms: number } | null
}

export const readableStatus = (value: string) => value.replaceAll("_", " ")
export const platformDate = (value: string | null, timeZone?: string) =>
  value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", ...(timeZone ? { timeZone } : {}) })
    .format(new Date(value)) : "—"
