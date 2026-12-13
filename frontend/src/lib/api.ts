/**
 * The only place that talks to the backend.
 *
 * Every response is the formatter envelope from backend/src/helper/response-formatter.ts,
 * so `data` is ALWAYS an array — `formatSuccessResponse` normalises a scalar into
 * `[scalar]`. `unwrap` is the single place that knows that, so no caller has to.
 */

import type { PlatformUser, Tokens, User } from "./types"
import type { VendorImage, VendorImageTargets, VendorProfile } from "./platform-types"
import {
  buildPlatformSession,
  buildSession,
  clearPlatformSession,
  clearSession,
  isSessionExpired,
  needsRefresh,
  readPlatformSession,
  readSession,
  savePlatformSession,
  saveSession,
  type Session,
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

const requestEnvelope = async <T>(
  path: string,
  init: RequestInit = {},
  authenticated = true,
): Promise<SuccessEnvelope<T>> => {
  const send = (token?: string) => fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  })

  const session = authenticated ? readSession() : null
  let response = await send(session?.access_token)
  if (response.status === 401 && session && sameAccount(session, readSession()) && await ensureSession(session.access_token)) {
    const current = readSession()
    if (sameAccount(session, current) && current.access_token !== session.access_token) {
      response = await send(current.access_token)
    }
  }

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const fail = body as FailEnvelope | null
    throw new ApiError(response.status, fail?.message ?? `Request failed (${response.status})`)
  }
  return body as SuccessEnvelope<T>
}

const request = async <T>(path: string, init: RequestInit = {}, authenticated = true) =>
  unwrap(await requestEnvelope<T>(path, init, authenticated))

/** Pull the first element out of `data: T[]`. */
const unwrap = <T>(envelope: SuccessEnvelope<T>): T => {
  const first = envelope.data[0]
  if (first === undefined) {
    throw new ApiError(200, envelope.message)
  }
  return first
}

const postAuth = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body), signal: AbortSignal.timeout(10000) }, false)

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
 * record for the life of the tab.
 */
const userInFlight = new Map<string, Promise<User>>()

/**
 * One user by UUID, with the role label (`role_name`) joined by the backend from
 * `role_id`. `password` is stripped server-side.
 *
 * The UUID comes from `session.user_uuid`, which `buildSession` took from the access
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

const credentials = (identifier: string, password: string) => {
  const handle = identifier.trim()
  return { ...(handle.includes("@") ? { email: handle } : { user_name: handle }), password }
}

export const verifyCustomerCode = (customerCode: string) =>
  postAuth<{ customer_code: string }>("/auth/verify-customer-code", { customer_code: customerCode })

export const signIn = async (identifier: string, password: string, customerCode: string) => {
  const tokens = await postAuth<Tokens>("/auth/sign-in", {
    ...credentials(identifier, password),
    customer_code: customerCode,
  })
  const session = buildSession(tokens, { customerCode })
  if (session?.decode_token.organization_code !== customerCode) {
    throw new ApiError(502, "We could not start your session. Please try again.")
  }
  saveSession(session)
}

const platformAccount = async (token: string, signal?: AbortSignal) => {
  const { user } = await request<{ user: PlatformUser }>("/platform/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
  }, false)
  return user
}

export const readPlatformAccount = async (signal?: AbortSignal) => {
  const session = readPlatformSession()
  if (!session) return null
  try {
    return await platformAccount(session.access_token, signal)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    if (readPlatformSession()?.access_token === session.access_token) clearPlatformSession()
    return null
  }
}

export const signInPlatform = async (identifier: string, password: string) => {
  const tokens = await postAuth<Pick<Tokens, "access_token" | "logged_in_at">>("/platform/auth/sign-in", credentials(identifier, password))
  const session = buildPlatformSession(tokens.access_token, tokens.logged_in_at)
  if (!session) throw new ApiError(502, "We could not start your session. Please try again.")
  savePlatformSession(session)
}

export async function platformRequest<T>(path: string, init?: { method?: "POST" | "PATCH"; body?: Record<string, unknown>; signal?: AbortSignal }) {
  const session = readPlatformSession()
  if (!session) throw new ApiError(401, "Sign in to the platform again.")
  try {
    return await request<T>("/platform" + path, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      method: init?.method,
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15000)]) : undefined,
      ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
    }, false)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401 && readPlatformSession()?.access_token === session.access_token) {
      clearPlatformSession()
    }
    throw error
  }
}

export async function signOutPlatform() {
  try {
    if (readPlatformSession()) await platformRequest("/auth/sign-out", { method: "POST" })
  } finally {
    clearPlatformSession()
  }
}

export const activateOwner = (token: string, password: string) =>
  postAuth<{ customer_code: string }>("/auth/activate-owner", { token, password })

export const deviceLifecycleStatus = (grant: string) => request<{
  vendor_uuid: string; device_uuid: string; status: "active" | "pending" | "suspended" | "pending_deletion" | "purged" | "read_only"
}>("/device/lifecycle", { headers: { "X-Device-Grant": grant } }, false)

export const getReceiptRealtimeAccess = (location?: string, signal?: AbortSignal) =>
  request<{ token: string; expires_at: string; topics: string[]; project_url: string; publishable_key: string }>("/realtime/token", {
    method: "POST", signal, body: JSON.stringify(location ? { location_uuid: location } : {}),
  })

export const requestVendorDeletion = (reason: string) =>
  request<{ uuid: string }>("/vendor/deletion-requests", { method: "POST", body: JSON.stringify({ reason }) })

export const getHeldVendorUploads = () => request<{ receipts: { uuid: string; reference: string; kind: string; failure_reason: string }[] }>("/vendor/held-uploads")

export const readVendorProfile = () => request<VendorProfile>("/business")
export const updateVendorProfile = (body: Record<string, unknown>) =>
  request<VendorProfile>("/vendor/profile", { method: "PATCH", body: JSON.stringify(body) })
export const readVendorImages = () => request<{ images: VendorImage[] }>("/vendor/images")
export const readVendorImageTargets = () => request<VendorImageTargets>("/vendor/images/targets")
export const uploadVendorImage = (body: Record<string, unknown>) =>
  request<VendorImage>("/vendor/images", { method: "POST", body: JSON.stringify(body) })
export const readVendorImageUrl = (uuid: string) => request<{ url: string }>(`/vendor/images/${encodeURIComponent(uuid)}/url`)

export const listWorkspaceRecords = <T>(path: string, signal?: AbortSignal) =>
  requestEnvelope<T>(path, { signal })
export const saveWorkspaceRecord = (path: string, method: "POST" | "PATCH" | "DELETE", values?: Record<string, unknown>) =>
  request<Record<string, unknown>>(path, { method, ...(values ? { body: JSON.stringify(values) } : {}) })

export const retryVendorUpload = (id: string) =>
  request<{ reference: string; status: string }>(`/vendor/held-uploads/${encodeURIComponent(id)}/retry`, { method: "POST" })

let pendingRefresh: { token: string; promise: Promise<boolean> } | undefined
let pendingLogout: Promise<void> | undefined

const hasUsableAccess = (session: Session): boolean =>
  session.access_expires_at > Date.now() && !isSessionExpired(session)

const sameAccount = (session: Session, current: Session | null): current is Session =>
  current !== null && current.user_uuid === session.user_uuid && current.customer_code === session.customer_code

const withSessionLock = <T,>(work: () => Promise<T>): Promise<T> =>
  navigator.locks ? navigator.locks.request("bizly-vendor-session", work) : work()

const refreshSession = async (session: Session): Promise<boolean> => {
  const current = readSession()
  if (current?.refresh_token !== session.refresh_token) {
    return sameAccount(session, current) && hasUsableAccess(current)
  }
  if (session.refresh_expires_at <= Date.now()) {
    clearSession()
    return false
  }

  try {
    const tokens = await postAuth<Tokens>("/auth/refresh", { refresh_token: session.refresh_token })
    const next = buildSession(tokens, {
      timeZone: session.time_zone, customerCode: session.customer_code, loggedInAt: session.logged_in_at,
    })
    if (!sameAccount(session, next)) {
      throw new ApiError(502, "Invalid refreshed session")
    }
    if (readSession()?.refresh_token !== session.refresh_token) return false
    saveSession(next)
    return hasUsableAccess(next)
  } catch (error) {
    if (readSession()?.refresh_token !== session.refresh_token) return false
    if (error instanceof ApiError && [400, 401, 403, 404].includes(error.status)) {
      clearSession()
      return false
    }
    return hasUsableAccess(session)
  }
}

export const ensureSession = async (rejectedAccessToken?: string): Promise<boolean> => {
  if (pendingLogout) return false
  const session = readSession()
  if (!session) return false
  if (hasUsableAccess(session) && !needsRefresh(session) && session.access_token !== rejectedAccessToken) return true

  if (pendingRefresh?.token === session.refresh_token) return pendingRefresh.promise
  const promise = withSessionLock(() => refreshSession(session))
  pendingRefresh = { token: session.refresh_token, promise }
  try {
    return await promise
  } finally {
    if (pendingRefresh?.promise === promise) pendingRefresh = undefined
  }
}

export const logout = (): Promise<void> => {
  if (pendingLogout) return pendingLogout
  const target = readSession()
  const refresh = pendingRefresh?.promise
  pendingLogout = Promise.resolve(refresh).catch(() => false).then(() => withSessionLock(async () => {
    let session = readSession()
    if (!target || !sameAccount(target, session)) return
    if (session.access_expires_at <= Date.now()) {
      await refreshSession(session)
      session = readSession()
    }
    if (!sameAccount(target, session)) return

    clearSession()
    if (session.access_expires_at <= Date.now()) return
    try {
      await postAuth("/auth/revoke", {
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      })
    } catch {
      // Local sign-out is complete even when the API cannot be reached.
    }
  })).finally(() => { pendingLogout = undefined })
  return pendingLogout
}
