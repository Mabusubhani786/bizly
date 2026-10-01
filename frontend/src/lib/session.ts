/**
 * The session store: one localStorage key per field, unprefixed.
 *
 * ## Write order matters
 *
 * Thirteen separate `setItem` calls are not atomic, so a crash or quota error
 * mid-write can leave a torn session. The dangerous direction is "new access
 * token + old refresh token" — rotation means the old refresh token is already
 * revoked server-side, so that pair is dead and the user is silently signed out.
 * The reverse is harmless: a still-valid access token alongside a new refresh
 * token just triggers a refresh on the next request.
 *
 * So `refresh_token` is written first and `access_token` last. A torn write then
 * always leaves a recoverable session rather than a dead one.
 *
 * ## Why the raw token is kept even though the claims are stored
 *
 * `decode_token` holds the access token's payload, but the `Authorization` header
 * needs the signed original. Decoding is one-way, so both are required; the
 * stored claims only save re-parsing.
 *
 * ## There is no `user` field
 *
 * The user record is inside `decode_token.user_data` — the backend stopped
 * sending it separately. Unpack it from there.
 *
 * ## Security
 *
 * ponytail: localStorage. Readable by any script on the page, so one XSS
 * exfiltrates the session and the user record inside it. Moving to an httpOnly
 * cookie (plus CSRF protection) needs a server that can set it — backend work,
 * not more code here.
 *
 * ## Trust
 *
 * Decoding a JWT is NOT verifying it: there is no signature check in the
 * browser, and a user can hand-edit what is stored. Everything read from here is
 * safe for *display and UI affordances only*. Authorisation is the server's call
 * on every request — never treat `decode_token.user_data.role_code` as a
 * permission check.
 */

/** Every stored field has its own namespaced key. */
const KEYS = {
  access_token: "access_token",
  decode_token: "decode_token",
  refresh_token: "refresh_token",
  user_id: "user_id",
  customer_code: "customer_code",
  logged_in_at: "logged_in_at",
  access_expires_in: "access_expires_in",
  access_expires_at: "access_expires_at",
  refresh_at: "refresh_at",
  refresh_expires_in: "refresh_expires_in",
  refresh_expires_at: "refresh_expires_at",
  refresh_when_less_than: "refresh_when_less_than",
  time_zone: "time_zone",
} as const

/**
 * The previous `bizly.`-prefixed layout, removed on every read/write so it cannot
 * linger and be mistaken for live session state. Listed literally rather than
 * generated from `KEYS`: this list is frozen history and must not grow a new
 * entry every time a field is added.
 */
const LEGACY_KEYS = [
  "bizly.session",
  "bizly.access_token",
  "bizly.decode_token",
  "bizly.refresh_token",
  "bizly.customer_code",
  "bizly.logged_in_at",
  "bizly.access_expires_in",
  "bizly.access_expires_at",
  "bizly.refresh_at",
  "bizly.refresh_expires_in",
  "bizly.refresh_expires_at",
  "bizly.refresh_when_less_than",
  "bizly.time_zone",
] as const

/** The decoded payload of an access or refresh token. */
export interface TokenClaims {
  sub?: string
  iat?: number
  exp?: number
  jti?: string
  type?: string
  user_data?: Record<string, unknown>
}

/** Every instant is epoch milliseconds. See the note in `buildSession`. */
export interface Session {
  /** The signed original — this is what goes in the Authorization header. */
  access_token: string
  /** Its decoded payload. Display/UI only — unverified. */
  decode_token: TokenClaims
  refresh_token: string
  /**
   * The signed-in user's `_id`, taken from the access token's `sub` — the same
   * value the server authorises the request against, so the two cannot disagree.
   *
   * Stored on its own so the sidebar can `GET /users/:id` without re-decoding the
   * token. It is display plumbing, not a permission: the server re-reads the user
   * on every request and is what decides access.
   */
  user_id: string | null
  /**
   * The tenant, taken from the URL and nothing else — never from what the sign-in
   * form was posted. The form's identifier is free text the user typed, so
   * trusting it here would let a mistyped code tag the session with the wrong
   * tenant. The API validates the pair; this only records what was navigated to.
   */
  customer_code: string | null
  /** From the access token's `iat`. */
  logged_in_at: number
  /**
   * Token lifetimes in seconds, measured from `logged_in_at`.
   *
   * Derived from the claims rather than copied from the response's
   * `*_expires_in`, so a slow or retried response cannot drift them. These are
   * the *full* lifetime, not a countdown — they never tick down. For time
   * remaining, read `describeInstant(...).remaining_in` at render.
   */
  access_expires_in: number
  /** Access token's `exp`. */
  access_expires_at: number
  /** Refresh proactively once this little life is left: `access_expires_at` − window. */
  refresh_at: number
  /** Refresh token lifetime in seconds from `logged_in_at`. */
  refresh_expires_in: number
  /** Refresh token's `exp`. */
  refresh_expires_at: number
  /** Seconds, straight from the server — the client must not hardcode 300. */
  refresh_when_less_than: number
  /** IANA zone, e.g. `Asia/Kolkata`. For display only; see `buildSession`. */
  time_zone: string
}

/**
 * Decode a JWT payload. Returns null on anything malformed rather than throwing,
 * so one corrupt token cannot take down a render.
 *
 * No signature verification — see the trust note at the top of this file.
 */
const decodeClaims = (token: string): TokenClaims | null => {
  const segment = token.split(".")[1]
  if (!segment) return null

  try {
    // base64url -> base64, then restore the padding `atob` insists on.
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/")
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=")
    return JSON.parse(atob(padded)) as TokenClaims
  } catch {
    return null
  }
}

const browserTimeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  } catch {
    return "UTC"
  }
}

/**
 * Prefer an explicitly supplied zone (the tenant's `Customer.timezone`), else the
 * browser's.
 *
 * A supplied zone is validated because an unrecognised one makes
 * `Intl.DateTimeFormat` throw a RangeError — and a bad value in the database
 * should degrade to the browser zone, not break every date rendered afterwards.
 *
 * Note the browser may report a legacy alias (`Asia/Calcutta` where the tenant
 * record says `Asia/Kolkata`). Same zone, different string, so compare resolved
 * offsets rather than the strings if you ever need to compare them.
 */
const resolveTimeZone = (preferred?: string | null): string => {
  const zone = preferred?.trim()
  if (zone) {
    try {
      new Intl.DateTimeFormat(undefined, { timeZone: zone })
      return zone
    } catch {
      // Unknown zone — fall through to the browser's.
    }
  }
  return browserTimeZone()
}

/**
 * Turn a sign-in or refresh response into a storable session.
 *
 * ## Instants are absolute, and the time zone does not move them
 *
 * `exp` is a Unix timestamp — an absolute point on the timeline. `exp * 1000` is
 * the correct expiry regardless of where the viewer or the tenant happens to be,
 * and a client clock skewed by minutes cannot shift it. Adding or subtracting a
 * zone offset here would be the bug, not the fix: it would make a session expire
 * an hour early for half the planet.
 *
 * `time_zone` is therefore stored purely so the UI can *render* these instants
 * ("session expires at 18:11") on a familiar clock. It never enters the
 * arithmetic.
 *
 * Returns null if either token is unreadable or missing `exp`/`iat` — the caller
 * must treat that as a failed sign-in rather than store a half-built session.
 */
export const buildSession = (
  tokens: {
    access_token: string
    refresh_token: string
    refresh_when_less_than: number
  },
  options: { timeZone?: string | null; customerCode?: string | null } = {},
): Session | null => {
  const access = decodeClaims(tokens.access_token)
  const refresh = decodeClaims(tokens.refresh_token)

  if (!access?.exp || !access.iat || !refresh?.exp) {
    return null
  }

  const loggedInAt = access.iat * 1000
  const accessExpiresAt = access.exp * 1000
  const refreshExpiresAt = refresh.exp * 1000

  return {
    access_token: tokens.access_token,
    decode_token: access,
    refresh_token: tokens.refresh_token,
    // `sub`, not `user_data._id`: `sub` is what the server authorises against.
    user_id: access.sub?.trim() || null,
    customer_code: options.customerCode?.trim() || null,
    logged_in_at: loggedInAt,
    // Lifetimes, both measured from the same origin, so they stay consistent
    // with the absolute instants beside them.
    access_expires_in: (accessExpiresAt - loggedInAt) / 1000,
    access_expires_at: accessExpiresAt,
    // The one place that mixes units, so it lives here and nowhere else.
    refresh_at: accessExpiresAt - tokens.refresh_when_less_than * 1000,
    refresh_expires_in: (refreshExpiresAt - loggedInAt) / 1000,
    refresh_expires_at: refreshExpiresAt,
    refresh_when_less_than: tokens.refresh_when_less_than,
    time_zone: resolveTimeZone(options.timeZone),
  }
}

const purgeLegacy = (): void => {
  for (const key of LEGACY_KEYS) localStorage.removeItem(key)
}

const readNumber = (key: string): number => Number(localStorage.getItem(key))

/** Parse a stored JSON value, falling back rather than throwing. */
const readJson = <T>(key: string): T | null => {
  const raw = localStorage.getItem(key)
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/**
 * The current session, or null.
 *
 * A missing token or an unparseable instant means signed-out, not a partial
 * session — the whole point of splitting the fields is that any one of them can
 * be absent, so this is the normal path after a torn write or a manual clear.
 */
export const readSession = (): Session | null => {
  const accessToken = localStorage.getItem(KEYS.access_token)
  const refreshToken = localStorage.getItem(KEYS.refresh_token)
  purgeLegacy()

  if (!accessToken || !refreshToken) return null

  const accessExpiresAt = readNumber(KEYS.access_expires_at)
  const refreshExpiresAt = readNumber(KEYS.refresh_expires_at)

  if (!Number.isFinite(accessExpiresAt) || !Number.isFinite(refreshExpiresAt)) {
    return null
  }

  // Prefer the stored claims, but re-decode from the token if that key is missing
  // or corrupt — the token is right there, so there is no reason to lose the user
  // record or the `sub` over a bad JSON blob.
  const claims = readJson<TokenClaims>(KEYS.decode_token) ?? decodeClaims(accessToken) ?? {}

  return {
    access_token: accessToken,
    decode_token: claims,
    refresh_token: refreshToken,
    // Same fallback idea: `sub` survives a lost or stale `user_id` key, so the
    // sidebar can always recover the id from the token it already has.
    user_id: localStorage.getItem(KEYS.user_id) || claims.sub || null,
    customer_code: localStorage.getItem(KEYS.customer_code),
    logged_in_at: readNumber(KEYS.logged_in_at),
    access_expires_in: readNumber(KEYS.access_expires_in),
    access_expires_at: accessExpiresAt,
    refresh_at: readNumber(KEYS.refresh_at),
    refresh_expires_in: readNumber(KEYS.refresh_expires_in),
    refresh_expires_at: refreshExpiresAt,
    refresh_when_less_than: readNumber(KEYS.refresh_when_less_than),
    time_zone: localStorage.getItem(KEYS.time_zone) || "UTC",
  }
}

/**
 * Write every field. See the write-order note at the top of this file: the
 * refresh token goes down first and the access token last, so an interrupted
 * write leaves a recoverable session rather than a dead one.
 */
export const saveSession = (session: Session): void => {
  localStorage.setItem(KEYS.refresh_token, session.refresh_token)
  localStorage.setItem(KEYS.refresh_when_less_than, String(session.refresh_when_less_than))
  localStorage.setItem(KEYS.refresh_expires_in, String(session.refresh_expires_in))
  localStorage.setItem(KEYS.refresh_expires_at, String(session.refresh_expires_at))
  localStorage.setItem(KEYS.logged_in_at, String(session.logged_in_at))
  localStorage.setItem(KEYS.access_expires_in, String(session.access_expires_in))
  localStorage.setItem(KEYS.access_expires_at, String(session.access_expires_at))
  localStorage.setItem(KEYS.refresh_at, String(session.refresh_at))
  localStorage.setItem(KEYS.time_zone, session.time_zone)
  localStorage.setItem(KEYS.decode_token, JSON.stringify(session.decode_token))
  // Absent only if the token carried no `sub`, which would be a server bug. Same
  // reason as customer_code below: setItem would store "null" and read back truthy.
  if (session.user_id) {
    localStorage.setItem(KEYS.user_id, session.user_id)
  } else {
    localStorage.removeItem(KEYS.user_id)
  }
  // Absent on the plain sign-in, which has no tenant in the URL. setItem would
  // store the literal string "null" and read back as truthy.
  if (session.customer_code) {
    localStorage.setItem(KEYS.customer_code, session.customer_code)
  } else {
    localStorage.removeItem(KEYS.customer_code)
  }
  // Last: the access token is the one field whose staleness is unrecoverable.
  localStorage.setItem(KEYS.access_token, session.access_token)
  purgeLegacy()
}

export const clearSession = (): void => {
  for (const key of Object.values(KEYS)) localStorage.removeItem(key)
  purgeLegacy()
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
    timeStyle: "short",
  }).format(new Date(instant))

/** A stored instant, broken out for display. */
export interface DescribedInstant {
  /** The absolute value that is stored. Do arithmetic on this one. */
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
 * Built on read rather than stored, which is the point. A pre-rendered string
 * would be a lie twice over: it goes stale the moment the device changes zone or
 * the person travels, and it would sit next to `epoch_ms` as a second source of
 * truth that can silently disagree with it. `epoch_ms` is what gets stored; the
 * zone-aware forms are derived from it and the session's `time_zone` every time.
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
  return code ? `/${code}/sign-in` : "/sign-in"
}

/**
 * The single decision every route guard asks: is this session good enough to
 * render an authenticated screen?
 *
 * Expired access token is NOT a failure here. The access token is short-lived by
 * design — one hour — and a refresh token lives for a week, so treating an expired
 * access token as signed-out would throw people out every hour on a working
 * session. `beforeLoad` refreshes first, and only a dead refresh token counts as
 * signed out. See `ensureSession` in `api.ts` for that refresh.
 *
 * ponytail: this only inspects the *stored* claims, so it never notices a token
 * the server has already revoked. Every request still gets a 401 and the guard
 * re-runs on the next navigation. A server-pushed check would need the round trip
 * on every render — add it if revoked-token redirects turn out to be a real path.
 */
export const isSessionLive = (): boolean => {
  const session = readSession()
  return session !== null && !isSessionExpired(session)
}
