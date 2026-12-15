import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Exported so auth.guard.ts can type the identity it attaches to the request
// without re-declaring the shape and drifting from it.
export interface TokenPayload {
  sub: string;
  email: string;
  user_name?: string;
  aud?: "bizly-platform";
  organization_code?: string;
  vendor_id?: string;
  vendor_name?: string;
  sid?: string;
  user_data?: Record<string, unknown>;
  type: "access" | "refresh";
  iat: number;
  exp: number;
  jti: string;
}

interface GeneratedToken {
  token: string;
  issuedAt: Date;
  expiresAt: Date;
}

const ACCESS_EXPIRES_IN_SECONDS = Number(process.env.JWT_ACCESS_EXPIRES_IN_SECONDS ?? 3600);
const REFRESH_EXPIRES_IN_SECONDS = Number(process.env.JWT_REFRESH_EXPIRES_IN_SECONDS ?? 604800);

/** Client should refresh once the access token has less than this left. */
export const REFRESH_THRESHOLD_SECONDS = Number(
  process.env.JWT_REFRESH_THRESHOLD_SECONDS ?? 300
);

export const accessTokenExpiresIn = (): number => ACCESS_EXPIRES_IN_SECONDS;
export const refreshTokenExpiresIn = (): number => REFRESH_EXPIRES_IN_SECONDS;

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET env var is required");
  }

  return secret;
};

const base64Url = (value: Buffer | string): string =>
  Buffer.from(value)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

const signHs256 = (headerPayload: string, secret: string): string =>
  base64Url(createHmac("sha256", secret).update(headerPayload).digest());

/**
 * Verify signature, expiry and token type. Returns null rather than throwing so
 * callers can turn any failure into one 401 instead of a try/catch per route.
 *
 * ponytail: rejects only `alg: HS256`; no `kid`/`none`-algorithm handling beyond
 * that, which is safe here because the header is covered by the signature. Swap
 * for a JWKS verifier when auth services become multi-issuer.
 */
export const verifyJwt = (
  token: string,
  expectedType: "access" | "refresh",
  expectedAudience?: TokenPayload["aud"],
): TokenPayload | null => {
  try {
    const [encodedHeader, encodedPayload, signature, extra] = token.split(".");
    if (!encodedHeader || !encodedPayload || !signature || extra !== undefined) {
      return null;
    }

    const expected = Buffer.from(
      signHs256(`${encodedHeader}.${encodedPayload}`, getJwtSecret())
    );
    const received = Buffer.from(signature);

    // timingSafeEqual throws on length mismatch, so check length first.
    if (
      expected.length !== received.length ||
      !timingSafeEqual(expected, received)
    ) {
      return null;
    }

    const header = JSON.parse(
      Buffer.from(encodedHeader, "base64").toString("utf8")
    ) as { alg?: string };

    if (header.alg !== "HS256") {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64").toString("utf8")
    ) as TokenPayload;

    if (payload.type !== expectedType || payload.aud !== expectedAudience || !payload.sub || !Number.isFinite(payload.exp)) {
      return null;
    }

    if (payload.exp * 1000 <= Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
};

/**
 * Seconds until the token expires, or 0 once inside the refresh threshold, so
 * the client knows to call the refresh endpoint before it gets a 401.
 */
export const secondsUntilRefresh = (expiresAt: Date | string): number => {
  const remaining = Math.floor(
    (new Date(expiresAt).getTime() - Date.now()) / 1000
  );
  return remaining > REFRESH_THRESHOLD_SECONDS ? remaining : 0;
};

/** True when the access token is expired or within the 5-minute refresh window. */
export const needsRefresh = (expiresAt: Date | string): boolean =>
  secondsUntilRefresh(expiresAt) === 0;

const generateToken = (
  payload: Omit<TokenPayload, "iat" | "exp" | "jti" | "type">,
  type: "access" | "refresh"
): GeneratedToken => {
  const issuedAt = new Date();
  const now = Math.floor(issuedAt.getTime() / 1000);
  const expiresIn = type === "access" ? ACCESS_EXPIRES_IN_SECONDS : REFRESH_EXPIRES_IN_SECONDS;
  const exp = now + expiresIn;

  const tokenPayload: TokenPayload = {
    ...payload,
    type,
    iat: now,
    exp,
    jti: randomBytes(16).toString("hex"),
  };

  const header = { alg: "HS256", typ: "JWT" };
  const encodedHeader = base64Url(JSON.stringify(header));
  const encodedPayload = base64Url(JSON.stringify(tokenPayload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = signHs256(signingInput, getJwtSecret());

  return {
    token: `${signingInput}.${signature}`,
    issuedAt,
    expiresAt: new Date(exp * 1000),
  };
};

type TokenIdentity = Pick<TokenPayload, "sub" | "email" | "user_name" | "organization_code" | "sid">;

export const generateAccessToken = (payload: TokenIdentity & Pick<TokenPayload, "aud" | "user_data" | "vendor_id" | "vendor_name">): GeneratedToken => {
  // JWT holders can read user_data, so remove credentials before signing.
  const { password: _password, one_time_token: _oneTimeToken, ...safeUserData } = payload.user_data ?? {};

  // exactOptionalPropertyTypes is on, so omit the key rather than set undefined.
  const base = { sub: payload.sub, email: payload.email,
    ...(payload.user_name ? { user_name: payload.user_name } : {}),
    ...(payload.aud ? { aud: payload.aud } : {}), ...(payload.sid ? { sid: payload.sid } : {}),
    ...(payload.organization_code ? { organization_code: payload.organization_code } : {}),
    ...(payload.vendor_id && payload.vendor_name ? { vendor_id: payload.vendor_id, vendor_name: payload.vendor_name } : {}) };
  const hasUserData = Object.keys(safeUserData).length > 0;

  return generateToken(
    hasUserData ? { ...base, user_data: safeUserData } : base,
    "access"
  );
};

export const generateRefreshToken = (payload: TokenIdentity & Pick<TokenPayload, "aud">): GeneratedToken => generateToken(payload, "refresh");
