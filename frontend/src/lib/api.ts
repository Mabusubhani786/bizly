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
  type PlatformSession,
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

export interface PageInfo {
  count: number
  current_page: number
  total_page_count: number
  total_record_count: number
}

interface SuccessEnvelope<T> {
  status: "success"
  data: T[]
  message: string
  pagination?: PageInfo
  key_value?: Record<string, unknown>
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
  const [resource, search] = path.split("?", 2)
  const query = new URLSearchParams(search)
  if (!/(?:^|\/)(?:auth|jwt_user)(?:\/|$)/.test(resource)) {
    if (!query.has("page") && !query.has("offset")) query.set("page", "1")
    if (!query.has("limit") && !query.has("page_count")) query.set("limit", "25")
  }
  const url = `${API_BASE}${resource}${query.size ? `?${query}` : ""}`
  const send = (session: Session | null) => {
    const headers = new Headers(init.headers)
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json")
    if (session) {
      headers.set("Authorization", `Bearer ${session.access_token}`)
      headers.set("X-User-Id", session.user_uuid)
      if (session.decode_token.vendor_id) headers.set("X-Client-Id", session.decode_token.vendor_id)
    }
    return fetch(url, { ...init, headers })
  }

  const session = authenticated ? readSession() : null
  let response = await send(session)
  if (response.status === 401 && session && sameAccount(session, readSession()) && await ensureSession(session.access_token)) {
    const current = readSession()
    if (sameAccount(session, current) && current.access_token !== session.access_token) {
      response = await send(current)
    }
  }

  const body = await response.json().catch(() => null)
  if (!response.ok) {
    const fail = body as FailEnvelope | null
    throw new ApiError(response.status, fail?.message ?? `Request failed (${response.status})`)
  }
  if (body?.status !== "success" || !Array.isArray(body.data)) {
    throw new ApiError(response.status, "The server returned an unexpected response.")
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

const userInFlight = new Map<string, Promise<User>>()
let recentUser: { key: string; user: User; expiresAt: number } | undefined

/**
 * One user by UUID, with the role label (`role_name`) joined by the backend from
 * `role_id`. `password` is stripped server-side.
 *
 * The UUID comes from `session.user_uuid`, which `buildSession` took from the access
 * token's `sub` — so this asks for exactly the user the token was issued to.
 * Display data only: the server re-checks the token on every request anyway.
 */
export const getUserById = (id: string, { fresh = false } = {}): Promise<User> => {
  const session = readSession()
  const token = session?.access_token
  const key = JSON.stringify([session?.customer_code, token, id])
  if (!fresh && token && recentUser?.key === key && recentUser.expiresAt > Date.now()) {
    return Promise.resolve(recentUser.user)
  }
  const existing = userInFlight.get(key)
  if (existing) return existing

  const pending = request<User>(`/users/${encodeURIComponent(id)}`).then(user => {
    if (token && readSession()?.access_token === token) {
      recentUser = { key, user, expiresAt: Date.now() + 30_000 }
    }
    return user
  }).finally(() => userInFlight.delete(key))

  userInFlight.set(key, pending)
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

let platformRefreshInFlight: { token: string; promise: Promise<PlatformSession | null> } | undefined
function activePlatformSession(): Promise<PlatformSession | null> {
  const session = readPlatformSession()
  if (!session?.refresh_token || session.access_expires_at - Date.now() > 300000) return Promise.resolve(session)
  const token = session.refresh_token
  if (platformRefreshInFlight?.token === token) return platformRefreshInFlight.promise
  const promise = (async () => {
    try {
      const tokens = await postAuth<Pick<Tokens, "access_token" | "refresh_token" | "logged_in_at">>("/platform/auth/refresh", {
        refresh_token: token,
      })
      if (readPlatformSession()?.refresh_token !== token) return null
      const refreshed = buildPlatformSession(tokens.access_token, tokens.logged_in_at, tokens.refresh_token)
      if (!refreshed || refreshed.user_uuid !== session.user_uuid) {
        clearPlatformSession()
        return null
      }
      savePlatformSession(refreshed)
      return refreshed
    } catch (error) {
      if (readPlatformSession()?.refresh_token !== token) return null
      if (!(error instanceof ApiError) || error.status !== 401) throw error
      clearPlatformSession()
      return null
    }
  })()
  platformRefreshInFlight = { token, promise }
  void promise.finally(() => {
    if (platformRefreshInFlight?.promise === promise) platformRefreshInFlight = undefined
  }).catch(() => {})
  return promise
}

export const readPlatformAccount = async (signal?: AbortSignal) => {
  const session = await activePlatformSession()
  if (!session) return null
  try {
    return await platformAccount(session.access_token, signal)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    const current = readPlatformSession()
    if (current?.user_uuid === session.user_uuid && current.access_token !== session.access_token) {
      return platformAccount(current.access_token, signal)
    }
    if (current?.access_token === session.access_token) clearPlatformSession()
    return null
  }
}

export const signInPlatform = async (identifier: string, password: string, setupCode?: string) => {
  type PlatformTokens = Pick<Tokens, "access_token" | "refresh_token" | "logged_in_at">
  type PasskeyRequest = import("@simplewebauthn/browser").PublicKeyCredentialRequestOptionsJSON
  type PasskeyCreation = import("@simplewebauthn/browser").PublicKeyCredentialCreationOptionsJSON
  const input = { ...credentials(identifier, password), ...(setupCode ? { passkey_setup_code: setupCode } : {}) }
  const path = "/platform/auth/sign-in"
  const response = await postAuth<PlatformTokens |
    { passkey_mode: "authenticate"; passkey_options: PasskeyRequest } |
    { passkey_mode: "register"; passkey_options: PasskeyCreation }>(path, input)
  let tokens: PlatformTokens
  if ("passkey_mode" in response) {
    const passkey = await import("@simplewebauthn/browser")
    const passkey_response = response.passkey_mode === "register"
      ? await passkey.startRegistration({ optionsJSON: response.passkey_options })
      : await passkey.startAuthentication({ optionsJSON: response.passkey_options })
    tokens = await postAuth<PlatformTokens>(path, { ...input, passkey_response })
  } else tokens = response
  const session = buildPlatformSession(tokens.access_token, tokens.logged_in_at, tokens.refresh_token)
  if (!session) throw new ApiError(502, "We could not start your session. Please try again.")
  savePlatformSession(session)
}

export async function platformRequest<T>(path: string, init?: { method?: "POST" | "PATCH"; body?: Record<string, unknown>; signal?: AbortSignal }) {
  const session = await activePlatformSession()
  if (!session) throw new ApiError(401, "Sign in to the platform again.")
  const send = (token: string) => request<T>("/platform" + path, {
    headers: { Authorization: `Bearer ${token}` },
    method: init?.method,
    signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15000)]) : undefined,
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
  }, false)
  try {
    return await send(session.access_token)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      const current = readPlatformSession()
      if (current?.user_uuid === session.user_uuid && current.access_token !== session.access_token) return send(current.access_token)
      if (current?.access_token === session.access_token) clearPlatformSession()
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

export const requestVendorPasswordReset = (customer_code: string, email: string) =>
  postAuth<{ success: boolean }>("/auth/password-reset/request", { customer_code, email })
export const saveVendorAccountPassword = (customer_code: string, token: string, password: string, invite: boolean) =>
  postAuth<{ success: boolean }>(invite ? "/auth/activate-staff" : "/auth/password-reset/confirm", { customer_code, token, password })
export const changeAccountPassword = (current_password: string, password: string) =>
  request<{ success: boolean }>("/auth/change-password", { method: "POST", body: JSON.stringify({ current_password, password }) })

export const deviceLifecycleStatus = (grant: string) => request<{
  vendor_uuid: string; device_uuid: string; status: "active" | "pending" | "suspended" | "pending_deletion" | "purged" | "read_only"
}>("/device/lifecycle", { headers: { "X-Device-Grant": grant } }, false)

export const registerCashDevice = (name: string, location_uuid: string) =>
  request<{ uuid: string }>("/devices", { method: "POST", body: JSON.stringify({ name, location_uuid }) })
export const getDeviceSnapshot = (id: string) => request<{
  uuid: string; version: number; payload: Record<string, unknown>; location_id: string; offline_until: string;
  stock_watermark?: number; held_stock_sequences?: number[];
}>(`/devices/${encodeURIComponent(id)}/snapshot`)
export const acknowledgeDeviceSnapshot = (id: string, snapshot_uuid: string) =>
  request<{ ready: boolean }>(`/devices/${encodeURIComponent(id)}/snapshot/acknowledge`, {
    method: "POST", body: JSON.stringify({ snapshot_uuid }),
  })
export const getDeviceGrant = (device_uuid: string) => request<{ vendor_uuid: string; device_grant: string; lifecycle_grant: string }>("/vendor/device-grants", {
  method: "POST", body: JSON.stringify({ device_uuid }),
})
export const uploadDeviceReceipt = (grant: string, event: {
  reference: string; sequence: number; version: number; kind: string; occurredAt: string; payload: Record<string, unknown>;
}) => request<{ status: "received" | "needs_attention" | "applied" }>("/device/receipts", {
  method: "POST", body: JSON.stringify(event), headers: { "X-Device-Grant": grant }, signal: AbortSignal.timeout(10000),
}, false)

export const getReceiptRealtimeAccess = (location?: string, signal?: AbortSignal) =>
  request<{ token: string; expires_at: string; topics: string[]; project_url: string; publishable_key: string }>("/realtime/token", {
    method: "POST", signal, body: JSON.stringify(location ? { location_uuid: location } : {}),
  })

export const requestVendorDeletion = (reason: string) =>
  request<{ uuid: string }>("/vendor/deletion-requests", { method: "POST", body: JSON.stringify({ reason }) })

export const getHeldVendorUploads = (page = 1) => request<{
  receipts: { uuid: string; reference: string; kind: string; failure_reason: string }[]; pagination: PageInfo
}>(collectionPage("/vendor/held-uploads", page, 25))

export const readVendorProfile = () => request<VendorProfile>("/business")
export const updateVendorProfile = (body: Record<string, unknown>) =>
  request<VendorProfile>("/vendor/profile", { method: "PATCH", body: JSON.stringify(body) })
export const readVendorImages = (page = 1) =>
  request<{ images: VendorImage[]; pagination: PageInfo }>(collectionPage("/vendor/images", page, 25))
export const readVendorImageTargets = async (): Promise<VendorImageTargets> => {
  const load = (page: number) => request<VendorImageTargets & { pagination?: PageInfo }>(collectionPage("/vendor/images/targets", page))
  const first = await load(1)
  const staff = [...first.staff]
  const products = [...first.products]
  for (let page = 2; page <= (first.pagination?.total_page_count ?? 1); page++) {
    const next = await load(page)
    staff.push(...next.staff)
    products.push(...next.products)
  }
  return { staff, products }
}
export const uploadVendorImage = (body: Record<string, unknown>) =>
  request<VendorImage>("/vendor/images", { method: "POST", body: JSON.stringify(body) })
export const readVendorImageUrl = (uuid: string) => request<{ url: string }>(`/vendor/images/${encodeURIComponent(uuid)}/url`)

type RecordValues = Record<string, unknown>
type MutationMethod = "POST" | "PATCH" | "DELETE"
const recordPath = (collection: string, id: string | number) => `${collection}/${encodeURIComponent(id)}`

function collectionPage(path: string, page: number, limit = 100) {
  const [resource, search] = path.split("?", 2)
  const params = new URLSearchParams(search)
  params.set("page", String(page))
  params.set("limit", String(limit))
  return `${resource}?${params}`
}

async function collectPages<T>(load: (page: number) => Promise<{ rows: T[]; pagination?: PageInfo }>) {
  const first = await load(1)
  const rows = [...first.rows]
  for (let page = 2; page <= (first.pagination?.total_page_count ?? 1); page++) {
    rows.push(...(await load(page)).rows)
  }
  return rows
}

export function platformOptions<Key extends string, T>(path: string, key: Key, signal?: AbortSignal) {
  return collectPages<T>(async page => {
    const result = await platformRequest<Record<Key, T[]> & { pagination?: PageInfo }>(collectionPage(path, page), { signal })
    return { rows: result[key], pagination: result.pagination }
  })
}

function mutateRecord<T = RecordValues>(path: string, method: MutationMethod, body?: RecordValues) {
  return request<T>(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) })
}

export const workspaceApi = {
  list: <T>(path: string, signal?: AbortSignal) => requestEnvelope<T>(path, { signal }),
  all: <T>(path: string, signal?: AbortSignal) => collectPages<T>(async page => {
    const response = await requestEnvelope<T>(collectionPage(path, page), { signal })
    return { rows: response.data, pagination: response.pagination }
  }),
  get: <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal }),
  create: <T = RecordValues>(collection: string, values: RecordValues) => mutateRecord<T>(collection, "POST", values),
  update: <T = RecordValues>(collection: string, id: string | number, values: RecordValues) =>
    mutateRecord<T>(recordPath(collection, id), "PATCH", values),
  remove: <T = RecordValues>(collection: string, id: string | number) => mutateRecord<T>(recordPath(collection, id), "DELETE"),
  action: mutateRecord,
  previewOrder: <T>(body: string, signal: AbortSignal) =>
    request<T>("/orders/preview", { method: "POST", body, signal }),
}

type PublicMenuItem = { name: string; description: string | null; price_minor: number; image_url: string | null; categories?: string[] }
export async function getPublicMenu(token: string, page: number, signal?: AbortSignal, q = "", category = "") {
  const search = new URLSearchParams()
  if (q) search.set("q", q)
  if (category) search.set("category", category)
  const { data, key_value, pagination } = await requestEnvelope<PublicMenuItem>(
    collectionPage("/public/menus/" + encodeURIComponent(token) + "?" + search, page, 25), { signal }, false)
  return { items: data, name: String(key_value?.name ?? "Menu"), description: key_value?.description as string | null,
    categories: Array.isArray(key_value?.categories) ? key_value.categories.filter((value): value is string => typeof value === "string") : [],
    currency: String(key_value?.currency_code ?? ""), exponent: Number(key_value?.currency_exponent ?? 0), pagination }
}

export type VendorReceipt = {
  number: string; confirmedAt: string; orderType: string; status: string; settlementStatus: string
  currencyCode: string; currencyExponent: number; location: { name: string }
  items: { id: string; name: string; qty: number; unit_price_minor?: number; total_minor: number }[]
  totals: { grand_minor: number; subtotal_minor: number; discount_minor: number; tax_minor: number; charge_minor: number } | null
  paymentMethods: string[]
}

export const getVendorReceipt = (code: string, signal?: AbortSignal) => request<VendorReceipt>("/receipts/" + encodeURIComponent(code), { signal })

export const retryVendorUpload = (id: string, note: string) =>
  request<{ reference: string; status: string }>(`/vendor/held-uploads/${encodeURIComponent(id)}/retry`,
    { method: "POST", body: JSON.stringify({ note }) })

export const deviceReceiptStatus = (grant: string, reference: string) =>
  request<{ status: "received" | "needs_attention" | "applied"; failure_reason: string | null }>(
    `/device/receipts/${encodeURIComponent(reference)}`, { headers: { "X-Device-Grant": grant } }, false)

let pendingRefresh: { token: string; promise: Promise<boolean> } | undefined
let pendingLogout: Promise<void> | undefined

const hasUsableAccess = (session: Session): boolean =>
  session.access_expires_at > Date.now() && !isSessionExpired(session)

const sameAccount = (session: Session, current: Session | null): current is Session =>
  current !== null && current.user_uuid === session.user_uuid && current.customer_code === session.customer_code &&
  (!session.decode_token.vendor_id || session.decode_token.vendor_id === current.decode_token.vendor_id)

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
  const needsVendorIdentity = session.customer_code && !session.decode_token.vendor_id
  if (hasUsableAccess(session) && !needsRefresh(session) && !needsVendorIdentity &&
      session.access_token !== rejectedAccessToken) return true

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
