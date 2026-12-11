import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Exported so auth.guard.ts can type the identity it attaches to the request
// without re-declaring the shape and drifting from it.
export interface TokenPayload {
  sub: string;
  email: string;
  organization_code?: string;
  user_data?: Record<string, unknown>;
  type: "access" | "refresh";
  iat: number;
  exp: number;
  jti: string;
}

interface GeneratedToken {
  token: string;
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
  expectedType: "access" | "refresh"
): TokenPayload | null => {
  try {
    const [encodedHeader, encodedPayload, signature] = token.split(".");
    if (!encodedHeader || !encodedPayload || !signature) {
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

    if (payload.type !== expectedType || !payload.sub || !payload.exp) {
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
  const now = Math.floor(Date.now() / 1000);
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
    expiresAt: new Date(exp * 1000),
  };
};

export const generateAccessToken = (payload: {
  sub: string;
  email: string;
  organization_code?: string;
  user_data?: Record<string, unknown>;
}): GeneratedToken => {
  // Strip here rather than trusting every caller to remember. A token is
  // base64, not encrypted - anything left in user_data is readable by anyone
  // holding the token, and the JWT never leaves the server.
  const { password: _password, ...safeUserData } = payload.user_data ?? {};

  // exactOptionalPropertyTypes is on, so omit the key rather than set undefined.
  const base = { sub: payload.sub, email: payload.email,
    ...(payload.organization_code ? { organization_code: payload.organization_code } : {}) };
  const hasUserData = Object.keys(safeUserData).length > 0;

  return generateToken(
    hasUserData ? { ...base, user_data: safeUserData } : base,
    "access"
  );
};

export const generateRefreshToken = (payload: {
  sub: string;
  email: string;
  organization_code?: string;
}): GeneratedToken => generateToken(payload, "refresh");
