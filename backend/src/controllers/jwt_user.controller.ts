import type { FastifyReply, FastifyRequest } from "fastify";
import mongoose from "mongoose";
import UserAuthToken from "@/schemas/parent/user-auth-token.schema.ts";
import User, { type IUser } from "@/schemas/parent/user.schema.ts";
import Role from "@/schemas/parent/role.schema.ts";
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
  /** Either user_name or email - whichever the caller prefers to sign in with. */
  identifier?: string;
  /** Back-compat aliases; `identifier` wins when both are sent. */
  email?: string;
  user_name?: string;
  password: string;
}

export interface JwtUserRefreshRequestBody {
  refresh_token: string;
}

export interface JwtUserRevokeRequestBody {
  access_token: string;
  /** Revoke just this device's session (default) or every session for the user. */
  all_sessions?: boolean;
  /** Required for a single-session revoke: picks the exact session to kill. */
  refresh_token?: string;
}

type UserRecord = IUser & { _id: mongoose.Types.ObjectId };
type DuplicateKeyError = {
  code?: number;
  keyPattern?: Record<string, number>;
};

/**
 * Strips `password` and joins the role label, so one object can be used as the
 * JWT `user_data` claim, the refresh claim, and the `/me` body without the three
 * call sites drifting apart.
 *
 * `role_name` (and the role's own `role_code`) come from the `role` collection via
 * `role_id`, so the client renders labels without hardcoding them. The user's own
 * `role_code` is deliberately left as the authority — see user.schema.ts.
 *
 * A user with no `role_id` (predates the field) or a dangling one comes back
 * without a name rather than failing sign-in.
 */
const sanitizeUserRecord = async (user: Record<string, unknown>) => {
  const { password, ...safeUser } = user;
  const roleId = user.role_id;

  if (!roleId) {
    return safeUser;
  }

  const role = await Role.findById(roleId)
    .select({ role_name: 1, role_code: 1 })
    .lean()
    .exec();

  return role
    ? { ...safeUser, role_name: role.role_name, role_code: role.role_code }
    : safeUser;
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
  access: { token: string; expiresAt: Date },
  refresh: { token: string; expiresAt: Date }
) => ({
  access_token: access.token,
  access_expires_at: access.expiresAt,
  access_expires_in: accessTokenExpiresIn(),
  refresh_token: refresh.token,
  refresh_expires_at: refresh.expiresAt,
  refresh_expires_in: refreshTokenExpiresIn(),
  // The client calls refresh once this many seconds remain on the access token.
  refresh_when_less_than: REFRESH_THRESHOLD_SECONDS,
});

const isDuplicateKeyError = (error: unknown): boolean => {
  const candidate = error as DuplicateKeyError | undefined;
  return candidate?.code === 11000;
};

class JwtUserController {
  public readonly createToken = async (
    request: FastifyRequest<{ Body: JwtUserTokenRequestBody }>,
    reply: FastifyReply
  ) => {
    try {
      const body = request.body;
      // One field accepts both handles: user_name OR email.
      const identifier = (
        body?.identifier ?? body?.user_name ?? body?.email
      )?.trim().toLowerCase();
      const password = body?.password;

      if (!identifier || !password) {
        return reply.code(400).send(
          formatFailResponse({
            message: "user_name or email, and password, are required",
          })
        );
      }

      // select("+password") because the field is select:false by default.
      const user = await User.findOne({
        status: "active",
        $or: [{ user_name: identifier }, { email: identifier }],
      })
        .select("+password")
        .lean<UserRecord>()
        .exec();

      if (!user || typeof user.password !== "string") {
        return reply.code(401).send(
          formatFailResponse({
            message: "Invalid credentials",
          })
        );
      }

      const isPasswordValid = await verifyPassword(password, user.password);
      if (!isPasswordValid) {
        return reply.code(401).send(
          formatFailResponse({
            message: "Invalid credentials",
          })
        );
      }

      const userSnapshot = await sanitizeUserRecord(
        user as unknown as Record<string, unknown>
      );
      const userId = String(user._id);

      const accessToken = generateAccessToken({
        sub: userId,
        email: user.email,
        user_data: userSnapshot,
      });
      const refreshToken = generateRefreshToken({
        sub: userId,
        email: user.email,
      });

      const deviceInfo = String(request.headers["user-agent"] ?? "");
      const ipAddress = request.ip;

      await UserAuthToken.create({
        customer_id: user.customer_id,
        user_id: user._id,
        // Hashed, never the token itself (stack §7.3).
        refresh_token_hash: hashToken(refreshToken.token),
        access_expires_at: accessToken.expiresAt,
        refresh_expires_at: refreshToken.expiresAt,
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

      if (isDuplicateKeyError(error)) {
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
      const refreshTokenValue = request.body?.refresh_token?.trim();
      if (!refreshTokenValue) {
        return reply.code(400).send(
          formatFailResponse({ message: "refresh_token is required" })
        );
      }

      // Verify the signature and type BEFORE trusting any claim in it.
      const claims = verifyJwt(refreshTokenValue, "refresh");
      if (!claims) {
        return reply.code(401).send(
          formatFailResponse({ message: "Invalid or expired refresh token" })
        );
      }

      const tokenRecord = await UserAuthToken.findOne({
        refresh_token_hash: hashToken(refreshTokenValue),
        user_id: claims.sub,
        is_revoked: false,
      })
        .lean()
        .exec();

      if (!tokenRecord) {
        return reply.code(401).send(
          formatFailResponse({ message: "Refresh token has been revoked" })
        );
      }

      if (new Date(tokenRecord.refresh_expires_at).getTime() <= Date.now()) {
        await UserAuthToken.updateOne(
          { _id: tokenRecord._id },
          { is_revoked: true, revoked_at: new Date() }
        ).exec();

        return reply.code(401).send(
          formatFailResponse({ message: "Refresh token expired" })
        );
      }

      const user = await User.findById(tokenRecord.user_id).lean<UserRecord>().exec();
      if (!user || user.status !== "active") {
        return reply.code(404).send(
          formatFailResponse({ message: "User not found" })
        );
      }

      const userSnapshot = await sanitizeUserRecord(user as unknown as Record<string, unknown>);

      const accessToken = generateAccessToken({
        sub: String(user._id),
        email: user.email,
        user_data: userSnapshot,
      });
      const refreshToken = generateRefreshToken({
        sub: String(user._id),
        email: user.email,
      });

      // Rotation: the new hash replaces the old, so the previous refresh token
      // can never be replayed. Guarded on is_revoked:false so two concurrent
      // refreshes cannot both succeed (the loser finds nothing to update).
      const rotated = await UserAuthToken.updateOne(
        { _id: tokenRecord._id, is_revoked: false },
        {
          refresh_token_hash: hashToken(refreshToken.token),
          access_expires_at: accessToken.expiresAt,
          refresh_expires_at: refreshToken.expiresAt,
          rotated_at: new Date(),
        }
      ).exec();

      if (rotated.modifiedCount === 0) {
        return reply.code(401).send(
          formatFailResponse({ message: "Refresh token has been revoked" })
        );
      }

      return reply.send(
        formatSuccessResponse({
          message: "Token refreshed successfully",
          data: buildTokenPayload(accessToken, refreshToken),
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
    if (!claims) {
      return reply.code(401).send(
        formatFailResponse({ message: "Invalid or expired access token" })
      );
    }

    // A signature can be valid while the session has been revoked, so the
    // store still has to be consulted.
    const active = await UserAuthToken.exists({
      user_id: claims.sub,
      is_revoked: false,
      refresh_expires_at: { $gt: new Date() },
    });

    if (!active) {
      return reply.code(401).send(
        formatFailResponse({ message: "Session has been revoked" })
      );
    }

    const user = await User.findById(claims.sub).lean<UserRecord>().exec();
    if (!user || user.status !== "active") {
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
          user: await sanitizeUserRecord(user as unknown as Record<string, unknown>),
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
      const accessTokenValue = request.body?.access_token?.trim();
      if (!accessTokenValue) {
        return reply.code(400).send(
          formatFailResponse({ message: "access_token is required" })
        );
      }

      // The user id comes from the signed token, never from the request body.
      const claims = verifyJwt(accessTokenValue, "access");
      if (!claims) {
        return reply.code(401).send(
          formatFailResponse({ message: "Invalid or expired access token" })
        );
      }

      const filter: Record<string, unknown> = {
        user_id: claims.sub,
        is_revoked: false,
      };

      // An access token can't identify one session: only the refresh token's
      // hash can. Without it, revoke every active session for the user.
      const refreshTokenValue = request.body?.refresh_token?.trim();
      if (!request.body?.all_sessions && refreshTokenValue) {
        filter.refresh_token_hash = hashToken(refreshTokenValue);
      }

      const result = await UserAuthToken.updateMany(filter, {
        is_revoked: true,
        revoked_at: new Date(),
      }).exec();

      if (result.matchedCount === 0) {
        return reply.code(404).send(
          formatFailResponse({ message: "Active token not found" })
        );
      }

      return reply.send(
        formatSuccessResponse({
          message: "Token revoked successfully",
          data: {
            user_id: claims.sub,
            revoked_sessions: result.modifiedCount,
            is_revoked: true,
            all_sessions: Boolean(request.body?.all_sessions),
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
