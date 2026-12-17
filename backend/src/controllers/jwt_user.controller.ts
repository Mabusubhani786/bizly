import { randomUUID } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { and, eq, gt, sql } from "drizzle-orm";
import { currentOrganizationCode, currentVendorIdentity, getTradingDatabase } from "../../drizzle/index.ts";
import { userAuthTokens, users } from "../../drizzle/schema.ts";
import { databaseErrorCode, isUuid } from "@/helper/rest.controller.ts";
import { publicUser } from "./user.controller.ts";
import { loginIdentifier } from "../helper/login-identifier.ts";
import {
  accessTokenExpiresIn,
  generateAccessToken,
  generateRefreshToken,
  REFRESH_THRESHOLD_SECONDS,
  refreshTokenExpiresIn,
  secondsUntilRefresh,
  verifyJwt,
} from "@/helper/jwtTokenGenerater.ts";
import { verifyPassword } from "@/helper/password.helper.ts";
import { hashToken } from "@/helper/token.helper.ts";
import {
  formatFailResponse,
  formatSuccessResponse,
} from "@/helper/response-formatter.ts";

export interface JwtUserTokenRequestBody {
  user_name?: string;
  identifier?: string;
  email?: string;
  password: string;
}

export interface JwtUserRefreshRequestBody {
  refresh_token: string;
}

export interface JwtUserRevokeRequestBody {
  access_token: string;
  /** Revoke just this device's session (default) or every session for the user. */
  all_sessions?: boolean;
  /** Accepted for compatibility with existing clients. */
  refresh_token?: string;
}

const findUser = async (id: string) => {
  if (!isUuid(id)) return undefined;
  const [user] = await getTradingDatabase().select().from(users).where(eq(users.uuid, id)).limit(1);
  return user;
};

const trimmed = (value: unknown) => typeof value === "string" ? value.trim() : "";

const organizationClaim = () => {
  const code = currentOrganizationCode();
  return code ? { organization_code: code } : {};
};

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error && typeof error.message === "string") {
    return error.message;
  }

  return "Unexpected error";
};

/**
 * The body of a successful sign-in or refresh.
 *
 * Deliberately has no `user` field. The user record is already inside the access
 * token's `user_data` claim, so returning it here duplicated roughly 400 bytes
 * of JSON on every token response. The client decodes the claims instead — see
 * `frontend/src/lib/session.ts`.
 *
 * Both call sites (sign-in and refresh) go through here, so the two responses
 * cannot drift apart.
 */
const buildTokenPayload = (
  access: ReturnType<typeof generateAccessToken>,
  refresh: ReturnType<typeof generateRefreshToken>,
  loggedInAt = access.issuedAt,
) => ({
  ...currentVendorIdentity(),
  access_token: access.token,
  logged_in_at: loggedInAt,
  access_expires_at: access.expiresAt,
  access_expires_in: accessTokenExpiresIn(),
  refresh_token: refresh.token,
  refresh_expires_at: refresh.expiresAt,
  refresh_expires_in: refreshTokenExpiresIn(),
  // The client calls refresh once this many seconds remain on the access token.
  refresh_when_less_than: REFRESH_THRESHOLD_SECONDS,
});

class JwtUserController {
  public readonly createToken = async (
    request: FastifyRequest<{ Body: JwtUserTokenRequestBody }>,
    reply: FastifyReply
  ) => {
    try {
      const body = request.body;
      const identifier = loginIdentifier(body);
      const password = body?.password;

      if (!identifier.value || typeof password !== "string" || !password) {
        return reply.code(400).send(
          formatFailResponse({
            message: "Username or email and password are required",
          })
        );
      }

      const user = await getTradingDatabase().transaction(async tx => {
        const [account] = await tx.select().from(users)
          .where(and(eq(users.status, "active"), eq(users[identifier.field], identifier.value))).limit(1).for("update");
        const now = new Date();
        if (!account?.email || typeof account.password !== "string" || (account.locked_until && account.locked_until > now)) {
          return undefined;
        }
        if (!await verifyPassword(password, account.password)) {
          const attempts = (account.locked_until ? 0 : account.failed_login_count) + 1;
          await tx.update(users).set({ failed_login_count: attempts,
            locked_until: attempts >= 5 ? new Date(now.getTime() + 15 * 60000) : null,
          }).where(eq(users.uuid, account.uuid));
          return undefined;
        }
        if (account.failed_login_count || account.locked_until) {
          await tx.update(users).set({ failed_login_count: 0, locked_until: null }).where(eq(users.uuid, account.uuid));
        }
        return { ...account, email: account.email, failed_login_count: 0, locked_until: null };
      });
      if (!user) {
        return reply.code(401).send(
          formatFailResponse({
            message: "Invalid credentials",
          })
        );
      }

      const userSnapshot = publicUser(user);
      const userId = String(user.uuid);
      const sessionId = randomUUID();

      const accessToken = generateAccessToken({
        ...organizationClaim(),
        ...currentVendorIdentity(),
        sub: userId,
        sid: sessionId,
        email: user.email,
        user_name: user.user_name,
        user_data: userSnapshot,
      });
      const refreshToken = generateRefreshToken({
        ...organizationClaim(),
        sub: userId,
        email: user.email,
        user_name: user.user_name,
      });

      const deviceInfo = String(request.headers["user-agent"] ?? "");
      const ipAddress = request.ip;

      await getTradingDatabase().insert(userAuthTokens).values({
        uuid: sessionId,
        user_id: user.uuid,
        created_time: accessToken.issuedAt,
        created_by: user.uuid,
        updated_by: user.uuid,
        // Hashed, never the token itself (stack §7.3).
        refresh_token_hash: hashToken(refreshToken.token),
        refresh_expires_at: refreshToken.expiresAt,
        last_activity_at: sql`now()`,
        is_revoked: false,
        device_info: deviceInfo,
        ip_address: ipAddress,
      });

      return reply.send(
        formatSuccessResponse({
          message: "Token generated successfully",
          data: buildTokenPayload(accessToken, refreshToken),
        })
      );
    } catch (error) {
      const errorMessage = getErrorMessage(error);

      if (errorMessage.includes("JWT_SECRET env var is required")) {
        return reply.code(500).send(
          formatFailResponse({
            message: "Server configuration error: JWT_SECRET is missing",
          })
        );
      }

      if (databaseErrorCode(error) === "23505") {
        return reply.code(409).send(
          formatFailResponse({
            message: "Token session already exists. Please retry.",
          })
        );
      }

      return reply.code(500).send(
        formatFailResponse({
          message: "Unable to generate token",
        })
      );
    }
  };

  public readonly refreshToken = async (
    request: FastifyRequest<{ Body: JwtUserRefreshRequestBody }>,
    reply: FastifyReply
  ) => {
    try {
      const refreshTokenValue = trimmed(request.body?.refresh_token);
      if (!refreshTokenValue) {
        return reply.code(400).send(
          formatFailResponse({ message: "refresh_token is required" })
        );
      }

      // Verify the signature and type BEFORE trusting any claim in it.
      const claims = verifyJwt(refreshTokenValue, "refresh");
      if (!claims || !isUuid(claims.sub)) {
        return reply.code(401).send(
          formatFailResponse({ message: "Invalid or expired refresh token" })
        );
      }

      const oldHash = hashToken(refreshTokenValue);
      const [tokenRecord] = await getTradingDatabase().select().from(userAuthTokens).where(and(
        eq(userAuthTokens.refresh_token_hash, oldHash),
        eq(userAuthTokens.user_id, claims.sub),
        eq(userAuthTokens.is_revoked, false),
        gt(userAuthTokens.last_activity_at, sql`now() - interval '30 minutes'`),
      )).limit(1);

      if (!tokenRecord) {
        return reply.code(401).send(
          formatFailResponse({ message: "Refresh token has been revoked" })
        );
      }

      if (new Date(tokenRecord.refresh_expires_at).getTime() <= Date.now()) {
        await getTradingDatabase().update(userAuthTokens).set({ is_revoked: true, revoked_at: new Date(), updated_by: claims.sub })
          .where(and(eq(userAuthTokens.id, tokenRecord.id), eq(userAuthTokens.refresh_token_hash, oldHash)));

        return reply.code(401).send(
          formatFailResponse({ message: "Refresh token expired" })
        );
      }

      const user = await findUser(tokenRecord.user_id);
      if (!user || !user.email || user.status !== "active") {
        return reply.code(404).send(
          formatFailResponse({ message: "User not found" })
        );
      }

      const userSnapshot = publicUser(user);

      const accessToken = generateAccessToken({
        ...organizationClaim(),
        ...currentVendorIdentity(),
        sub: String(user.uuid),
        sid: tokenRecord.uuid,
        email: user.email,
        user_name: user.user_name,
        user_data: userSnapshot,
      });
      const refreshToken = generateRefreshToken({
        ...organizationClaim(),
        sub: String(user.uuid),
        email: user.email,
        user_name: user.user_name,
      });

      // Compare against the previous hash so simultaneous refreshes cannot both rotate it.
      const rotated = await getTradingDatabase().update(userAuthTokens).set({
        refresh_token_hash: hashToken(refreshToken.token),
        refresh_expires_at: refreshToken.expiresAt,
        rotated_at: new Date(),
        last_activity_at: sql`now()`,
        updated_by: claims.sub,
      }).where(and(
        eq(userAuthTokens.id, tokenRecord.id),
        eq(userAuthTokens.is_revoked, false),
        eq(userAuthTokens.refresh_token_hash, oldHash),
        gt(userAuthTokens.last_activity_at, sql`now() - interval '30 minutes'`),
      )).returning({ id: userAuthTokens.id });

      if (!rotated.length) {
        return reply.code(401).send(
          formatFailResponse({ message: "Refresh token has been revoked" })
        );
      }

      return reply.send(
        formatSuccessResponse({
          message: "Token refreshed successfully",
          data: buildTokenPayload(accessToken, refreshToken, tokenRecord.created_time),
        })
      );
    } catch {
      return reply.code(500).send(
        formatFailResponse({ message: "Unable to refresh token" })
      );
    }
  };

  /** GET /api/v1/auth/me - validate the access token and report refresh state. */
  public readonly me = async (request: FastifyRequest, reply: FastifyReply) => {
    const header = String(request.headers.authorization ?? "");
    const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";

    if (!bearer) {
      return reply.code(401).send(
        formatFailResponse({ message: "Access token is required" })
      );
    }

    const claims = verifyJwt(bearer, "access");
    if (!claims || !isUuid(claims.sub) || !isUuid(claims.sid)) {
      return reply.code(401).send(
        formatFailResponse({ message: "Invalid or expired access token" })
      );
    }

    // A signature can be valid while the session has been revoked, so the
    // store still has to be consulted.
    const [active] = await getTradingDatabase().select({ id: userAuthTokens.id }).from(userAuthTokens).where(and(
      eq(userAuthTokens.user_id, claims.sub),
      eq(userAuthTokens.uuid, claims.sid),
      eq(userAuthTokens.is_revoked, false),
      gt(userAuthTokens.refresh_expires_at, new Date()),
    )).limit(1);

    if (!active) {
      return reply.code(401).send(
        formatFailResponse({ message: "Session has been revoked" })
      );
    }

    const user = await findUser(claims.sub);
    if (!user || !user.email || user.status !== "active") {
      return reply.code(401).send(
        formatFailResponse({ message: "User not found or inactive" })
      );
    }

    // Seconds left on the access token; 0 means "inside the refresh window".
    const expiresIn = secondsUntilRefresh(new Date(claims.exp * 1000));

    return reply.send(
      formatSuccessResponse({
        message: "Token is valid",
        data: {
          user: publicUser(user),
          ...currentVendorIdentity(),
          access_expires_in: Math.max(
            0,
            Math.floor(claims.exp - Date.now() / 1000)
          ),
          refresh_when_less_than: REFRESH_THRESHOLD_SECONDS,
          // Client refreshes on true, before the token actually expires.
          needs_refresh: expiresIn === 0,
        },
      })
    );
  };

  public readonly revokeToken = async (
    request: FastifyRequest<{ Body: JwtUserRevokeRequestBody }>,
    reply: FastifyReply
  ) => {
    try {
      const accessTokenValue = trimmed(request.body?.access_token);
      if (!accessTokenValue) {
        return reply.code(400).send(
          formatFailResponse({ message: "access_token is required" })
        );
      }

      // The user id comes from the signed token, never from the request body.
      const claims = verifyJwt(accessTokenValue, "access");
      if (!claims || !isUuid(claims.sub) || !isUuid(claims.sid)) {
        return reply.code(401).send(
          formatFailResponse({ message: "Invalid or expired access token" })
        );
      }

      const db = getTradingDatabase();
      const allSessions = request.body?.all_sessions === true;
      const sid = claims.sid;
      const actor = claims.sub;
      const result = await db.transaction(async tx => {
        await tx.select({ uuid: users.uuid }).from(users).where(eq(users.uuid, actor)).for("update");
        const [current] = await tx.select({ id: userAuthTokens.id }).from(userAuthTokens).where(and(
          eq(userAuthTokens.uuid, sid), eq(userAuthTokens.user_id, actor), eq(userAuthTokens.is_revoked, false),
          gt(userAuthTokens.refresh_expires_at, sql`now()`),
          gt(userAuthTokens.last_activity_at, sql`now() - interval '30 minutes'`),
        )).for("update");
        if (!current) return [];
        return tx.update(userAuthTokens).set({
          is_revoked: true,
          revoked_at: new Date(),
          updated_by: actor,
        }).where(and(
          eq(userAuthTokens.user_id, actor), eq(userAuthTokens.is_revoked, false),
          allSessions ? undefined : eq(userAuthTokens.id, current.id),
        )).returning({ id: userAuthTokens.id });
      });

      if (!result.length) {
        return reply.code(401).send(
          formatFailResponse({ message: "Active token not found" })
        );
      }

      return reply.send(
        formatSuccessResponse({
          message: "Token revoked successfully",
          data: {
            user_id: claims.sub,
            revoked_sessions: result.length,
            is_revoked: true,
            all_sessions: allSessions,
          },
        })
      );
    } catch {
      return reply.code(500).send(
        formatFailResponse({ message: "Unable to revoke token" })
      );
    }
  };
}

export default new JwtUserController();
