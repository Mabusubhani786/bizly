import type { AccountUser, PlatformUser, User } from "./types"

const legacyVendorSessionKey = "bizly.vendor_session"
const legacyPlatformSessionKey = "bizly.platform_session"
const legacyPlatformTokenKey = "bizly.platform_access_token"
const legacyPlatformPrefix = "bizly.platform."
const legacyUserId = "user_id"
const platformAudience = "bizly-platform"

const platformFields = [
  "refresh_token", "refresh_expires_at", "decode_token", "user_data", "user_uuid", "logged_in_at",
  "access_expires_in", "access_expires_at", "access_token",
] as const

const vendorFields = [
  "refresh_token", "refresh_when_less_than", "customer_code", "refresh_at",
  "refresh_expires_in", "refresh_expires_at", "time_zone", ...platformFields,
] as const

type SessionScope = "platform" | "vendor"
const fieldKey = (scope: SessionScope, field: string) => scope === "platform" ? field : `bizly.vendor.${field}`

const readField = (scope: SessionScope, field: string) => sessionStorage.getItem(fieldKey(scope, field))

function saveFields<T extends object>(scope: SessionScope, session: T, fields: readonly (keyof T & string)[]) {
  for (const field of fields) {
    const key = fieldKey(scope, field)
    const value = session[field]
    if (value == null) {
      sessionStorage.removeItem(key)
    } else if (typeof value === "number" && (field === "logged_in_at" || field === "access_expires_at")) {
      sessionStorage.setItem(key, new Date(value).toISOString())
    } else {
      sessionStorage.setItem(key, typeof value === "object" ? JSON.stringify(value) : String(value))
    }
  }
}

function clearFields(scope: SessionScope, fields: readonly string[]) {
  for (const field of fields) sessionStorage.removeItem(fieldKey(scope, field))
}

interface AccessClaims<T extends AccountUser> {
  sub: string
  iat: number
  exp: number
  type: "access"
  aud?: string
  organization_code?: string
  vendor_id?: string
  vendor_name?: string
  user_data: T
}

interface AccessSession<T extends AccountUser> {
  access_token: string
  decode_token: AccessClaims<T>
  user_data: T
  user_uuid: string
  logged_in_at: number
  access_expires_in: number
  access_expires_at: number
}

export interface Session extends AccessSession<User> {
  refresh_token: string
  customer_code: string | null
  refresh_at: number
  refresh_expires_in: number
  refresh_expires_at: number
  refresh_when_less_than: number
  time_zone: string
}

export type PlatformSession = AccessSession<PlatformUser> & { refresh_token?: string; refresh_expires_at?: number }

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null

const parseRecord = (value: string | null) => {
  try {
    return value ? record(JSON.parse(value)) : null
  } catch {
    return null
  }
}

// Decoded claims serve the UI. API requests use the original signed token.
function decodeClaims(token: unknown) {
  if (typeof token !== "string") return null
  const parts = token.split(".")
  if (parts.length !== 3 || parts.some((part) => !part)) return null

  try {
    const segment = parts[1].replace(/-/g, "+").replace(/_/g, "/")
    const padded = segment.padEnd(Math.ceil(segment.length / 4) * 4, "=")
    const bytes = Uint8Array.from(atob(padded), (value) => value.charCodeAt(0))
    return parseRecord(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
}

const validTimestamp = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 8_640_000_000_000

const loginInstant = (value: unknown, issuedAt: number): number => {
  const instant = typeof value === "string" ? (/^\d+$/.test(value) ? Number(value) : Date.parse(value)) : value
  return typeof instant === "number" && Number.isSafeInteger(instant) && instant > 0 && instant < issuedAt + 1000
    ? instant : issuedAt
}

function buildAccessSession<T extends AccountUser>(token: unknown, audience?: string, loggedInAt?: unknown): AccessSession<T> | null {
  if (typeof token !== "string") return null
  const claims = decodeClaims(token)
  if (!claims || claims.type !== "access" || claims.aud !== audience ||
      typeof claims.sub !== "string" || !claims.sub || !validTimestamp(claims.iat) ||
      !validTimestamp(claims.exp) || claims.exp <= claims.iat) return null

  const user = record(claims.user_data)
  if (!user || user.uuid !== claims.sub || typeof user.user_name !== "string" ||
      typeof user.role_code !== "string" || (user.email !== null && typeof user.email !== "string")) return null

  const decode_token = claims as unknown as AccessClaims<T>
  return {
    access_token: token,
    decode_token,
    user_data: decode_token.user_data,
    user_uuid: claims.sub,
    logged_in_at: loginInstant(loggedInAt, claims.iat * 1000),
    access_expires_in: claims.exp - claims.iat,
    access_expires_at: claims.exp * 1000,
  }
}

const resolveTimeZone = (preferred: unknown): string => {
  const zone = typeof preferred === "string" ? preferred.trim() : ""
  if (zone) {
    try {
      new Intl.DateTimeFormat(undefined, { timeZone: zone })
      return zone
    } catch {
      // Use the browser zone if the stored zone is invalid.
    }
  }
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
}

export function buildSession(
  tokens: { access_token?: unknown; logged_in_at?: unknown; refresh_token?: unknown; refresh_when_less_than?: unknown },
  options: { timeZone?: unknown; customerCode?: unknown; loggedInAt?: number } = {},
): Session | null {
  const access = buildAccessSession<User>(tokens.access_token, undefined, tokens.logged_in_at ?? options.loggedInAt)
  const refreshToken = tokens.refresh_token
  const refreshWindow = tokens.refresh_when_less_than
  const refresh = decodeClaims(refreshToken)
  if (!access || typeof refreshToken !== "string" || refresh?.type !== "refresh" ||
      refresh.aud !== undefined || refresh.sub !== access.user_uuid || !validTimestamp(refresh.iat) ||
      !validTimestamp(refresh.exp) || refresh.exp <= refresh.iat ||
      typeof refreshWindow !== "number" || !Number.isSafeInteger(refreshWindow) || refreshWindow < 0) return null

  const organization = access.decode_token.organization_code
  if ((organization !== undefined && typeof organization !== "string") ||
      organization !== refresh.organization_code ||
      (organization && options.customerCode && organization !== options.customerCode)) return null

  const refreshExpiresAt = refresh.exp * 1000
  return {
    ...access,
    refresh_token: refreshToken,
    customer_code: organization || (typeof options.customerCode === "string" ? options.customerCode.trim() : "") || null,
    refresh_at: access.access_expires_at - refreshWindow * 1000,
    refresh_expires_in: refresh.exp - refresh.iat,
    refresh_expires_at: refreshExpiresAt,
    refresh_when_less_than: refreshWindow,
    time_zone: resolveTimeZone(options.timeZone),
  }
}

const clearLegacyVendorStorage = () => {
  for (const field of [...vendorFields, legacyUserId]) {
    localStorage.removeItem(field)
    localStorage.removeItem("bizly." + field)
  }
  localStorage.removeItem("bizly.session")
  sessionStorage.removeItem(fieldKey("vendor", legacyUserId))
}

function syncAccessMetadata<T extends AccessSession<AccountUser>>(scope: SessionScope, session: T | null): T | null {
  if (session) {
    const fields = {
      user_uuid: session.user_uuid,
      logged_in_at: new Date(session.logged_in_at).toISOString(),
      access_expires_at: new Date(session.access_expires_at).toISOString(),
    }
    for (const [field, value] of Object.entries(fields)) {
      if (readField(scope, field) !== value) sessionStorage.setItem(fieldKey(scope, field), value)
    }
  }
  sessionStorage.removeItem(fieldKey(scope, legacyUserId))
  return session
}

export const saveSession = (session: Session): void => {
  // Write the rotating refresh token first and publish the access token last.
  saveFields("vendor", session, vendorFields)
  sessionStorage.removeItem(legacyVendorSessionKey)
  clearLegacyVendorStorage()
}

export const readSession = (): Session | null => {
  const accessToken = readField("vendor", "access_token")
  if (accessToken) {
    const session = buildSession({
      access_token: accessToken,
      logged_in_at: readField("vendor", "logged_in_at"),
      refresh_token: readField("vendor", "refresh_token"),
      refresh_when_less_than: Number(readField("vendor", "refresh_when_less_than") ?? 0),
    }, { timeZone: readField("vendor", "time_zone"), customerCode: readField("vendor", "customer_code") })
    return syncAccessMetadata("vendor", session)
  }

  const stored = parseRecord(sessionStorage.getItem(legacyVendorSessionKey))
  if (stored) {
    const session = buildSession(stored, { timeZone: stored.time_zone, customerCode: stored.customer_code })
    if (session) {
      saveSession(session)
      return session
    }
  }
  sessionStorage.removeItem(legacyVendorSessionKey)

  const legacy = (key: typeof vendorFields[number]) =>
    localStorage.getItem(key) ?? localStorage.getItem("bizly." + key)
  const legacyAccessToken = legacy("access_token")
  if (!legacyAccessToken) return null
  const migrated = buildSession({
    access_token: legacyAccessToken,
    logged_in_at: legacy("logged_in_at"),
    refresh_token: legacy("refresh_token"),
    refresh_when_less_than: Number(legacy("refresh_when_less_than") ?? 0),
  }, { customerCode: legacy("customer_code"), timeZone: legacy("time_zone") })
  if (migrated) saveSession(migrated)
  return migrated
}

export const clearSession = (): void => {
  clearFields("vendor", vendorFields)
  sessionStorage.removeItem(legacyVendorSessionKey)
  clearLegacyVendorStorage()
}

export const buildPlatformSession = (token: unknown, loggedInAt?: unknown, refreshToken?: unknown): PlatformSession | null => {
  const session = buildAccessSession<PlatformUser>(token, platformAudience, loggedInAt)
  if (!session || session.decode_token.organization_code !== undefined || session.user_data.role_code !== "SUPER_ADMIN") return null
  const refresh = typeof refreshToken === "string" ? decodeClaims(refreshToken) : null
  if (refresh && refresh.type === "refresh" && refresh.aud === platformAudience && refresh.sub === session.user_uuid &&
      validTimestamp(refresh.exp) && refresh.exp * 1000 > Date.now()) {
    return { ...session, refresh_token: String(refreshToken), refresh_expires_at: refresh.exp * 1000 }
  }
  return session.access_expires_at > Date.now() ? session : null
}

const clearLegacyPlatformStorage = () => {
  for (const field of [...platformFields, legacyUserId]) sessionStorage.removeItem(legacyPlatformPrefix + field)
  sessionStorage.removeItem(legacyUserId)
  sessionStorage.removeItem(legacyPlatformSessionKey)
  sessionStorage.removeItem(legacyPlatformTokenKey)
}

export const savePlatformSession = (session: PlatformSession): void => {
  saveFields("platform", session, platformFields)
  clearLegacyPlatformStorage()
}

export const clearPlatformSession = (): void => {
  clearFields("platform", platformFields)
  clearLegacyPlatformStorage()
}

export const readPlatformSession = (): PlatformSession | null => {
  const accessToken = readField("platform", "access_token")
  const legacy = accessToken ? null : parseRecord(sessionStorage.getItem(legacyPlatformSessionKey))
  const token = accessToken ?? sessionStorage.getItem(legacyPlatformPrefix + "access_token") ??
    legacy?.access_token ??
    sessionStorage.getItem(legacyPlatformTokenKey)
  const loggedInAt = readField("platform", "logged_in_at") ??
    sessionStorage.getItem(legacyPlatformPrefix + "logged_in_at") ?? legacy?.logged_in_at
  const session = buildPlatformSession(token, loggedInAt, readField("platform", "refresh_token"))
  if (!session) clearPlatformSession()
  else if (!accessToken) savePlatformSession(session)
  return syncAccessMetadata("platform", session)
}

/** True once inside the server's refresh window. Owns the seconds→ms conversion. */
export const needsRefresh = (session: Session): boolean =>
  session.access_expires_at - Date.now() <= session.refresh_when_less_than * 1000

/** True once the refresh token itself is dead — the session cannot be revived. */
export const isSessionExpired = (session: Session): boolean =>
  session.refresh_expires_at <= Date.now()

/** Render any stored instant on the session's clock. For display only. */
export const formatInSessionZone = (instant: number, session: Session): string =>
  new Intl.DateTimeFormat(undefined, {
    timeZone: session.time_zone,
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(instant))

/** A stored instant, broken out for display. */
export interface DescribedInstant {
  /** The absolute value used for calculations. */
  epoch_ms: number
  /** `toISOString` is always UTC, which is why it carries a trailing `Z`. */
  iso_utc: string
  /** The zone `local` is rendered in. */
  time_zone: string
  /** Human-readable on the session's clock, e.g. "1 Oct 2026, 18:31". */
  local: string
  /** Seconds from `now`; negative once the instant has passed. */
  remaining_in: number
}

/**
 * The whole timestamp in the user's zone, in one object.
 *
 * Derived from the UTC instant whenever it is displayed.
 */
export const describeInstant = (
  instant: number,
  session: Session,
  now: number = Date.now(),
): DescribedInstant => ({
  epoch_ms: instant,
  iso_utc: new Date(instant).toISOString(),
  time_zone: session.time_zone,
  local: formatInSessionZone(instant, session),
  remaining_in: Math.round((instant - now) / 1000),
})

/**
 * Where an unauthenticated visitor belongs. The tenant comes from the URL when we
 * have one, so signing out returns them to the same business rather than a bare
 * `/sign-in` with no context.
 */
export const signInPath = (): string => {
  const code = readSession()?.customer_code
  return code ? `/${encodeURIComponent(code)}/sign-in` : "/sign-in"
}

/** Checks whether the auth screens should redirect without a network request. */
export const isSessionLive = (): boolean => {
  const session = readSession()
  return session !== null && session.access_expires_at > Date.now() && !isSessionExpired(session)
}
