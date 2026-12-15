export interface AccountUser {
  uuid: string
  user_name: string
  email: string | null
  role_code: string
  role_id?: number
  role_name?: string
}

interface UserRecord {
  id: number
  created_time: string
  updated_time: string
  created_by: string
  updated_by: string
}

export interface User extends AccountUser, UserRecord {
  name: string | null
  first_name?: string
  last_name?: string
  phone: string | null
  status: "invited" | "active" | "deactivated"
  must_change_password: boolean
  discount_limit_bps: number
  discount_max_minor: number | null
  revenue_visible: boolean
  permissions: string[]
  locations: { id: string | number; name: string }[]
  failed_login_count: number
  locked_until: string | null
}

export interface PlatformUser extends AccountUser, Partial<UserRecord> {
  site_id?: number
}

/**
 * The sign-in / refresh response. No `user` field: the user record travels
 * inside the access token's `user_data` claim, so the client decodes it from
 * there rather than receiving it twice. See `session.ts`.
 */
export interface Tokens {
  vendor_id?: string
  vendor_name?: string
  access_token: string
  logged_in_at?: string
  access_expires_at: string
  access_expires_in: number
  refresh_token: string
  refresh_expires_at: string
  refresh_expires_in: number
  refresh_when_less_than: number
}
