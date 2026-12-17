import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import type { FastifyReply, FastifyRequest } from "fastify";
import { organizationDatabases } from "../../drizzle/index.ts";
import { platformAdmins, platformAuditEvents, platformSessions } from "../../drizzle/parent/schema.ts";
import { databaseErrorCode } from "../db/database-address.ts";
import { bearerToken } from "../helper/auth.guard.ts";
import { accessTokenExpiresIn, generateAccessToken, generateRefreshToken, verifyJwt } from "../helper/jwtTokenGenerater.ts";
import { loginIdentifier } from "../helper/login-identifier.ts";
import { verifyPassword } from "../helper/password.helper.ts";
import { formatFailResponse, formatSuccessResponse } from "../helper/response-formatter.ts";
import { isObject, isUuid } from "../helper/rest.controller.ts";
import { hashToken } from "../helper/token.helper.ts";

const audience = "bizly-platform";
const LOGIN_FAILURE_LIMIT = 5;
const LOGIN_WINDOW_MS = 15 * 60_000;
const sessionIdleBoundary = sql`now() - interval '30 minutes'`;
const MFA_CHALLENGE_MS = 120_000;
const requirePlatformMfa = () => !!process.env.PLATFORM_WEBAUTHN_ORIGIN;
const identity = {
  id: platformAdmins.id,
  uuid: platformAdmins.uuid,
  user_name: platformAdmins.user_name,
  email: platformAdmins.email,
  role_code: platformAdmins.role_code,
  role_id: platformAdmins.role_id,
  role_name: platformAdmins.role_name,
  site_id: platformAdmins.site_id,
  created_time: platformAdmins.created_time,
  updated_time: platformAdmins.updated_time,
  created_by: platformAdmins.created_by,
  updated_by: platformAdmins.updated_by,
};

const unavailable = (reply: FastifyReply) => reply.code(503).send(formatFailResponse({ message: "Platform sign-in is unavailable" }));
const platformTokens = (user: { uuid: string; user_name: string; email: string }, loggedInAt?: Date) => {
  const claims = { sub: user.uuid, email: user.email, user_name: user.user_name, aud: audience } as const;
  const access = generateAccessToken({ ...claims, user_data: user });
  const refresh = generateRefreshToken(claims);
  return {
    access, refresh, body: { access_token: access.token, logged_in_at: loggedInAt ?? access.issuedAt,
      access_expires_at: access.expiresAt, access_expires_in: accessTokenExpiresIn(),
      refresh_token: refresh.token, refresh_expires_at: refresh.expiresAt },
  };
};

export type PlatformRequest = FastifyRequest & { platformActor: string; platformSessionId: number };

export async function platformSignIn(request: FastifyRequest, reply: FastifyReply) {
  const body = isObject(request.body) ? request.body : {};
  if ("customer_code" in body || "organization_code" in body || request.headers["x-organization-code"] !== undefined) {
    return reply.code(400).send(formatFailResponse({ message: "Platform sign-in accepts no customer code." }));
  }
  const identifier = loginIdentifier(body);
  const password = body.password;
  if (!identifier.value || typeof password !== "string" || !password) {
    return reply.code(400).send(formatFailResponse({ message: "Username or email and password are required" }));
  }
  const parent = organizationDatabases?.parent;
  if (!parent) return unavailable(reply);

  try {
    const matchingAdmin = identifier.field === "user_name"
      ? eq(sql`lower(${platformAdmins.user_name})`, identifier.value)
      : eq(platformAdmins.email, identifier.value);
    const tokens = await parent.transaction(async tx => {
      const [admin] = await tx.select({ user: identity, password: platformAdmins.password,
        failed: platformAdmins.failed_login_count, firstFailure: platformAdmins.first_login_failure_at,
        lockedUntil: platformAdmins.locked_until,
        passkey: platformAdmins.passkey, pending: platformAdmins.passkey_challenge,
        bootstrapDigest: platformAdmins.passkey_bootstrap_digest,
      }).from(platformAdmins).where(matchingAdmin).limit(1).for("update");
      const now = new Date();
      if (!admin || (admin.lockedUntil && admin.lockedUntil > now)) return;
      const match = eq(platformAdmins.uuid, admin.user.uuid);
      async function failure() {
        if (!admin) return;
        const inWindow = !admin.lockedUntil && admin.firstFailure &&
          now.getTime() - admin.firstFailure.getTime() < LOGIN_WINDOW_MS;
        const failures = inWindow ? admin.failed + 1 : 1;
        const lockedUntil = failures >= LOGIN_FAILURE_LIMIT ? new Date(now.getTime() + LOGIN_WINDOW_MS) : null;
        await tx.update(platformAdmins).set({ failed_login_count: failures,
          first_login_failure_at: inWindow ? admin.firstFailure : now, locked_until: lockedUntil,
          passkey_challenge: null }).where(match);
        if (lockedUntil) request.log.warn({ adminId: admin.user.uuid }, "Platform sign-in temporarily locked");
      }
      if (!await verifyPassword(password, admin.password)) return failure();
      let mfaVerified = false;
      if (requirePlatformMfa() || admin.passkey) {
        const configuredOrigin = process.env.PLATFORM_WEBAUTHN_ORIGIN;
        if (!configuredOrigin) throw new Error("Platform passkey origin is required");
        const origin = new URL(configuredOrigin);
        if (configuredOrigin !== origin.origin ||
            (origin.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(origin.hostname))) {
          throw new Error("Invalid platform passkey origin");
        }
        const rpID = origin.hostname;
        const bootstrapHash = process.env.PLATFORM_PASSKEY_BOOTSTRAP_HASH;
        const bootstrapDigest = bootstrapHash ? hashToken(bootstrapHash) : null;
        const bootstrap = typeof body.passkey_setup_code === "string" && body.passkey_setup_code.length >= 32 &&
          Buffer.byteLength(body.passkey_setup_code) <= 72 &&
          !!bootstrapHash && bootstrapDigest !== admin.bootstrapDigest &&
          admin.user.email === process.env.PLATFORM_PASSKEY_BOOTSTRAP_EMAIL &&
          await verifyPassword(body.passkey_setup_code, bootstrapHash);
        const mode = bootstrap ? "register" : "authenticate";
        if ((body.passkey_setup_code && !bootstrap) || (!admin.passkey && !bootstrap)) {
          await failure();
          return;
        }
        if (!body.passkey_response) {
          const options = mode === "register" ? await generateRegistrationOptions({
            rpName: "Bizly Platform", rpID, userName: admin.user.email, userID: new TextEncoder().encode(admin.user.uuid),
            timeout: MFA_CHALLENGE_MS, attestationType: "none", authenticatorSelection: { userVerification: "required" },
          }) : await generateAuthenticationOptions({
            rpID, timeout: MFA_CHALLENGE_MS, userVerification: "required",
            allowCredentials: [{ id: admin.passkey!.id }],
          });
          await tx.update(platformAdmins).set({ passkey_challenge: { mode, challenge: options.challenge,
            expiresAt: now.getTime() + MFA_CHALLENGE_MS } }).where(match);
          return { passkey_mode: mode, passkey_options: options };
        }
        const pending = admin.pending;
        if (!pending || pending.mode !== mode || pending.expiresAt <= now.getTime() || !isObject(body.passkey_response)) return failure();
        const verificationOptions = { expectedChallenge: pending.challenge, expectedOrigin: origin.origin,
          expectedRPID: rpID, requireUserVerification: true };
        if (mode === "register") {
          const verified = await verifyRegistrationResponse({ ...verificationOptions,
            response: body.passkey_response as unknown as RegistrationResponseJSON }).catch(() => undefined);
          if (!verified?.verified || !verified.registrationInfo) return failure();
          const { credential } = verified.registrationInfo;
          await tx.update(platformAdmins).set({
            passkey_challenge: null, passkey_bootstrap_digest: bootstrapDigest,
            passkey: { id: credential.id, publicKey: Buffer.from(credential.publicKey).toString("base64url"), counter: credential.counter },
          }).where(match);
          await tx.update(platformSessions).set({ revoked_at: now, updated_by: admin.user.uuid })
            .where(and(eq(platformSessions.admin_uuid, admin.user.uuid), isNull(platformSessions.revoked_at)));
          await tx.insert(platformAuditEvents).values({
            actor_uuid: admin.user.uuid, action: admin.passkey ? "platform.passkey.recovered" : "platform.passkey.enrolled",
            detail: {}, created_by: admin.user.uuid,
          });
          request.log.info({ adminId: admin.user.uuid, replaced: !!admin.passkey }, "Platform passkey enrolled");
        } else {
          const passkey = admin.passkey!;
          const verified = await verifyAuthenticationResponse({ ...verificationOptions,
            response: body.passkey_response as unknown as AuthenticationResponseJSON,
            credential: { ...passkey, publicKey: Buffer.from(passkey.publicKey, "base64url") },
          }).catch(() => undefined);
          if (!verified?.verified) return failure();
          await tx.update(platformAdmins).set({ passkey_challenge: null,
            passkey: { ...passkey, counter: verified.authenticationInfo.newCounter } }).where(match);
        }
        mfaVerified = true;
      }
      if (admin.failed || admin.lockedUntil) {
        await tx.update(platformAdmins).set({
          failed_login_count: 0, first_login_failure_at: null, locked_until: null,
        }).where(match);
      }
      const { access, refresh, body: sessionBody } = platformTokens(admin.user);
      await tx.insert(platformSessions).values({
        admin_uuid: admin.user.uuid, token_hash: hashToken(access.token), expires_at: access.expiresAt, created_by: admin.user.uuid,
        created_time: access.issuedAt,
        refresh_token_hash: hashToken(refresh.token), refresh_expires_at: refresh.expiresAt,
        mfa_verified_at: mfaVerified ? now : null,
      });
      return sessionBody;
    });
    if (!tokens) return reply.code(401).send(formatFailResponse({ message: "Invalid credentials" }));
    return reply.header("Cache-Control", "no-store").send(formatSuccessResponse({ message: "Token generated successfully", data: tokens }));
  } catch (error) {
    request.log.error({ databaseCode: databaseErrorCode(error) }, "Platform sign-in failed");
    return unavailable(reply);
  }
}

export async function platformRefresh(request: FastifyRequest, reply: FastifyReply) {
  const parent = organizationDatabases?.parent;
  if (!parent) return unavailable(reply);
  const body = isObject(request.body) ? request.body : {};
  const token = body.refresh_token;
  const claims = typeof token === "string" && token.length <= 4096 ? verifyJwt(token, "refresh", audience) : null;
  const fail = () => reply.code(401).send(formatFailResponse({ message: "Platform refresh token is invalid or revoked." }));
  if (!claims || !isUuid(claims.sub) || typeof token !== "string") return fail();
  try {
    const result = await parent.transaction(async tx => {
      const [session] = await tx.select({ session: platformSessions.id, loggedInAt: platformSessions.created_time, user: identity })
        .from(platformSessions).innerJoin(platformAdmins, eq(platformAdmins.uuid, platformSessions.admin_uuid))
        .where(and(eq(platformSessions.admin_uuid, claims.sub), eq(platformSessions.refresh_token_hash, hashToken(token)),
          isNull(platformSessions.revoked_at), gt(platformSessions.refresh_expires_at, sql`now()`),
          gt(platformSessions.updated_time, sessionIdleBoundary),
          requirePlatformMfa() ? isNotNull(platformSessions.mfa_verified_at) : undefined))
        .for("update", { of: platformSessions });
      if (!session) return undefined;
      const { access, refresh, body } = platformTokens(session.user, session.loggedInAt);
      await tx.update(platformSessions).set({ token_hash: hashToken(access.token), expires_at: access.expiresAt,
        refresh_token_hash: hashToken(refresh.token), refresh_expires_at: refresh.expiresAt, updated_time: new Date(), updated_by: claims.sub })
        .where(eq(platformSessions.id, session.session));
      return body;
    });
    return result ? reply.header("Cache-Control", "no-store").send(formatSuccessResponse({ message: "Token refreshed.", data: result })) : fail();
  } catch (error) {
    request.log.error({ databaseCode: databaseErrorCode(error) }, "Platform refresh failed");
    return unavailable(reply);
  }
}

export async function requirePlatformAdmin(request: FastifyRequest, reply: FastifyReply) {
  const parent = organizationDatabases?.parent;
  if (!parent) return unavailable(reply);
  const token = bearerToken(request);
  const claims = token && verifyJwt(token, "access", audience);
  const unauthorized = () => reply.code(401).send(formatFailResponse({ message: "Invalid or expired access token" }));
  if (!token || !claims || !isUuid(claims.sub)) return unauthorized();

  try {
    const [session] = await parent.update(platformSessions).set({ updated_time: sql`now()` })
      .where(and(eq(platformSessions.admin_uuid, claims.sub), eq(platformSessions.token_hash, hashToken(token)),
        isNull(platformSessions.revoked_at), gt(platformSessions.expires_at, sql`now()`),
        gt(platformSessions.updated_time, sessionIdleBoundary),
        requirePlatformMfa() ? isNotNull(platformSessions.mfa_verified_at) : undefined)).returning({ id: platformSessions.id });
    if (!session) return unauthorized();
    const authenticated = request as PlatformRequest;
    authenticated.platformActor = claims.sub;
    authenticated.platformSessionId = session.id;
  } catch (error) {
    request.log.error({ databaseCode: databaseErrorCode(error) }, "Platform account lookup failed");
    return unavailable(reply);
  }
}

export async function platformMe(request: FastifyRequest, reply: FastifyReply) {
  const parent = organizationDatabases?.parent;
  if (!parent) return unavailable(reply);
  const [user] = await parent.select(identity).from(platformAdmins)
    .where(eq(platformAdmins.uuid, (request as PlatformRequest).platformActor)).limit(1);
  if (!user) return reply.code(401).send(formatFailResponse({ message: "Platform account is unavailable" }));
  return reply.send(formatSuccessResponse({ message: "Token is valid", data: { user } }));
}

export async function platformSignOut(request: FastifyRequest, reply: FastifyReply) {
  const parent = organizationDatabases?.parent;
  if (!parent) return unavailable(reply);
  await parent.update(platformSessions).set({ revoked_at: new Date() })
    .where(eq(platformSessions.id, (request as PlatformRequest).platformSessionId));
  return reply.send(formatSuccessResponse({ message: "Signed out", data: { success: true } }));
}
