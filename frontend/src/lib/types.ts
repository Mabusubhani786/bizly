/**
 * Response shapes from the backend. Kept in one file because they mirror the
 * Mongoose schemas 1:1 — a field renamed there should be renamed here, and this
 * is the only place that needs to know.
 *
 * These are hand-written rather than generated from an OpenAPI spec: the backend
 * has no spec, and one would be a large unrequested addition for six endpoints.
 */

export interface Customer {
  customer_code: string
  business_name: string
  legal_name: string | null
  /** Absolute http(s) URL. Null when the tenant has not set one. */
  logo_url: string | null
  status: "pending" | "active" | "suspended" | "pending_deletion" | "purged"
  owner_name: string
  owner_email: string
  owner_phone: string | null
  country: string
  timezone: string
  default_currency: string
  currency_exponent: number
  plan_expires_at: string | null
  is_read_only: boolean
  is_deleted: boolean
  /** Derived: the tenant's client database, `bizly_client_<customer_code>`. */
  client_db: string
}

export interface User {
  id: number
  uuid: string
  user_name: string
  email: string
  first_name: string
  last_name?: string
  role_code: string
  /** Pointer to the `role` row. Optional — users predating the field have none. */
  role_id?: string | null
  /**
   * The display label resolved from `role_id` by the backend. Absent when the
   * user has no `role_id` or it points at a role row that no longer exists.
   *
   * Display only. Authorise on `role_code`, which is the authority — see
   * `user.schema.ts`.
   */
  role_name?: string
  customer_id: string | null
  status: string
  permissions: string[]
  /** Never returned. The backend strips it before the record leaves the server. */
  password?: never
}

/**
 * The sign-in / refresh response. No `user` field: the user record travels
 * inside the access token's `user_data` claim, so the client decodes it from
 * there rather than receiving it twice. See `session.ts`.
 */
export interface Tokens {
  access_token: string
  access_expires_at: string
  access_expires_in: number
  refresh_token: string
  refresh_expires_at: string
  refresh_expires_in: number
  refresh_when_less_than: number
}

export interface Me {
  user: User
  access_expires_in: number
  refresh_when_less_than: number
  /** True once inside the 5-minute window — refresh before calling anything. */
  needs_refresh: boolean
}
