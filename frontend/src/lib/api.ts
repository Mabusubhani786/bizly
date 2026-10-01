/**
 * The only place that talks to the backend.
 *
 * Every response is the formatter envelope from backend/src/helper/response-formatter.ts,
 * so `data` is ALWAYS an array — `formatSuccessResponse` normalises a scalar into
 * `[scalar]`. `unwrap` is the single place that knows that, so no caller has to.
 */

import type { Customer, Me, Tokens, User } from "./types"
import {
  buildSession,
  clearSession,
  isSessionExpired,
  needsRefresh,
  readSession,
  saveSession,
} from "./session"

/**
 * Backend base URL, set in the frontend `.env` as VITE_API_URL.
 *
 * Cross-origin is handled by the backend's CORS allowlist (CORS_ORIGINS in the
 * backend .env), not by a dev proxy here — so this is a real origin and behaves
 * the same in dev and production.
 */
const API_BASE = (import.meta.env.VITE_API_URL ?? "http://localhost:4000/api/v1").replace(/\/$/, "")

interface SuccessEnvelope<T> {
  status: "success"
  data: T[]
  message: string
  pagination?: Record<string, number>
}

interface FailEnvelope {
  status: "fail"
  data: unknown[]
  message: string
}

/** Carries the HTTP status so callers can tell 404 from 400 from 401. */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

const request = async <T>(
  path: string,
  init: RequestInit = {},
  isRetry = false,
): Promise<T> => {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      // Only attach when we have one: sending `Bearer null` trips the guard.
      ...(accessToken() ? { Authorization: `Bearer ${accessToken()}` } : {}),
      ...init.headers,
    },
  })

  // A proxy or gateway can fail without an envelope at all.
  const body = await response.json().catch(() => null)

  if (!response.ok) {
    // One retry, one time. A dead refresh token 401s, and without this bound the
    // refresh call would recurse into itself forever.
    if (response.status === 401 && !isRetry) {
      if (await ensureSession()) return request<T>(path, init, true)
    }
    const fail = body as FailEnvelope | null
    throw new ApiError(response.status, fail?.message ?? `Request failed (${response.status})`)
  }

  return unwrap<T>(body as SuccessEnvelope<T>)
}

/** Pull the first element out of `data: T[]`. */
const unwrap = <T>(envelope: SuccessEnvelope<T>): T => {
  const first = envelope.data[0]
  if (first === undefined) {
    throw new ApiError(200, envelope.message)
  }
  return first
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) })

// ---------------------------------------------------------------------------
// customer_code — must stay identical to CUSTOMER_CODE_PATTERN in
// backend/src/schemas/parent/customer.schema.ts
// ---------------------------------------------------------------------------
export const CUSTOMER_CODE_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&_])[A-Za-z\d@$!%*?&_]{8,20}$/

export const isValidCustomerCode = (value: string): boolean =>
  CUSTOMER_CODE_PATTERN.test(value.trim())

// ---------------------------------------------------------------------------
// Session
//
// Storage itself lives in ./session.ts — one key per field, times derived from
// the token claims. This section is only the thin bridge between it and the
// request layer.
// ---------------------------------------------------------------------------
export const accessToken = (): string | null => readSession()?.access_token ?? null

/**
 * Persist a successful sign-in or refresh.
 *
 * `timeZone` is the tenant's zone when the caller knows it (the
 * `/{customer_code}` route has the customer); omit it and the browser's zone is
 * used. It affects display only — never the expiry arithmetic.
 *
 * Returns false when the tokens cannot be decoded, so the caller can treat it as
 * a failed sign-in instead of navigating into an app with no session.
 */
export const saveTokens = (
  tokens: Tokens,
  options: { timeZone?: string | null; customerCode?: string | null } = {},
): boolean => {
  const session = buildSession(tokens, options)
  if (!session) return false
  saveSession(session)
  return true
}

export const clearTokens = (): void => clearSession()

// ---------------------------------------------------------------------------
// Customer
// ---------------------------------------------------------------------------

/**
 * 200 when the code resolves to a live customer. 404 otherwise.
 *
 * POST with customer_code in the body — no path segment to encode, so a code
 * containing URL-significant characters cannot be mangled in transit.
 */
export const validateCustomerCode = (code: string) =>
  post<Pick<Customer, "customer_code" | "status" | "client_db" | "is_deleted">>(
    "/customers/validate",
    { customer_code: code },
  )

/**
 * The full customer record. 404s for an unknown code, so this alone answers
 * "does this code exist?" — the sign-in screen calls only this.
 */
export const getCustomer = (code: string) => request<Customer>(`/customers/${encodeURIComponent(code)}`)

/**
 * In-flight `getUserById` calls, keyed by id.
 *
 * React 19 StrictMode (main.tsx) mounts, unmounts and remounts every component in
 * development, so the sidebar's effect fires twice and issued two identical
 * requests. The cleanup only stops the first *result* being applied — it does not
 * abort the request already on the wire. Keying the promise collapses both callers
 * onto one.
 *
 * Deleted as soon as it settles, so this dedupes only genuinely concurrent calls:
 * a later mount refetches and picks up an edited user rather than serving a stale
 * record for the life of the tab. Same approach as `use-customer.ts`.
 */
const userInFlight = new Map<string, Promise<User>>()

/**
 * One user by `_id`, with the role label (`role_name`) joined by the backend from
 * `role_id`. `password` is stripped server-side.
 *
 * The id comes from `session.user_id`, which `buildSession` took from the access
 * token's `sub` — so this asks for exactly the user the token was issued to.
 * Display data only: the server re-checks the token on every request anyway.
 */
export const getUserById = (id: string): Promise<User> => {
  const existing = userInFlight.get(id)
  if (existing) return existing

  const pending = request<User>(`/users/${encodeURIComponent(id)}`).finally(() =>
    userInFlight.delete(id),
  )

  userInFlight.set(id, pending)
  return pending
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/**
 * Sign-in itself is NOT tenant-scoped in the backend: `user_name` and `email` are
 * unique platform-wide, so the identifier alone resolves the user.
 *
 * `customer_code` is a frontend route segment — `/{customer_code}/sign-in` — used
 * to validate the tenant before this call. It gates the screen; it is not part of
 * the request.
 */
export const signIn = (identifier: string, password: string) =>
  post<Tokens>("/auth/sign-in", { identifier, password })

export const refreshTokens = () =>
  post<Tokens>("/auth/refresh", { refresh_token: readSession()?.refresh_token ?? null })

export const revokeTokens = () =>
  post<{ user_id: string; revoked_sessions: number }>("/auth/revoke", {
    access_token: accessToken(),
    refresh_token: readSession()?.refresh_token ?? null,
  })

/**
 * Make the stored session usable, refreshing it if the access token has aged out.
 * Returns whether a live session exists afterwards.
 *
 * An expired *access* token is not signed-out — that is the normal state after an
 * hour of idling, and the refresh token lives a week. Only a dead refresh token
 * ends the session, and that is when the storage is wiped.
 *
 * `customer_code` and `time_zone` are carried across from the old session. They
 * are not in the refresh response, so rebuilding from tokens alone would silently
 * drop the tenant and fall back to the browser's zone mid-session.
 */
export const ensureSession = async (): Promise<boolean> => {
  const session = readSession()
  if (!session) return false
  if (!isSessionExpired(session) && !needsRefresh(session)) return true

  try {
    const tokens = await post<Tokens>("/auth/refresh", { refresh_token: session.refresh_token })
    return saveTokens(tokens, {
      timeZone: session.time_zone,
      customerCode: session.customer_code,
    })
  } catch {
    clearSession()
    return false
  }
}

/**
 * Sign out: revoke server-side, then wipe the browser.
 *
 * The tenant is read *before* clearing, because the caller needs it to build the
 * sign-in URL afterwards. Revoke is best-effort — a network failure must not
 * strand the user in a signed-in-looking app, so the local wipe happens either
 * way and the error is swallowed.
 *
 * ponytail: no "are you sure?" dialog and no redirect to a separate /logout
 * route. Add a confirmation only if sign-out is ever destructive enough to
 * warrant one.
 */
export const logout = async (): Promise<string> => {
  try {
    const result = await revokeTokens()
    clearSession()
    return `Signed out. Revoked ${result.revoked_sessions} session(s).`
  } catch {
    clearSession()
    return "Signed out on this device."
  }
}

/** Validates the access token and reports whether it is inside the refresh window. */
export const me = () => request<Me>("/auth/me")