import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { organizationDatabases } from "../../drizzle/index.ts";
import { platformAdmins, platformSessions } from "../../drizzle/parent/schema.ts";
import { databaseErrorCode } from "../db/database-address.ts";
import { bearerToken } from "../helper/auth.guard.ts";
import { accessTokenExpiresIn, generateAccessToken, verifyJwt } from "../helper/jwtTokenGenerater.ts";
import { loginIdentifier } from "../helper/login-identifier.ts";
import { verifyPassword } from "../helper/password.helper.ts";
import { formatFailResponse, formatSuccessResponse } from "../helper/response-formatter.ts";
import { isObject, isUuid } from "../helper/rest.controller.ts";
import { hashToken } from "../helper/token.helper.ts";

const audience = "bizly-platform";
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
    const [admin] = await parent.select({ ...identity, password: platformAdmins.password })
      .from(platformAdmins).where(matchingAdmin).limit(1);
    if (!admin || !await verifyPassword(password, admin.password)) {
      return reply.code(401).send(formatFailResponse({ message: "Invalid credentials" }));
    }
    const { password: _password, ...user } = admin;
    const access = generateAccessToken({
      sub: user.uuid, user_name: user.user_name, email: user.email, aud: audience, user_data: user,
    });
    await parent.insert(platformSessions).values({
      admin_uuid: user.uuid, token_hash: hashToken(access.token), expires_at: access.expiresAt, created_by: user.uuid,
    });
    return reply.send(formatSuccessResponse({ message: "Token generated successfully", data: {
      access_token: access.token, logged_in_at: access.issuedAt,
      access_expires_at: access.expiresAt, access_expires_in: accessTokenExpiresIn(),
    } }));
  } catch (error) {
    request.log.error({ databaseCode: databaseErrorCode(error) }, "Platform sign-in failed");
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
    const [session] = await parent.select({ id: platformSessions.id }).from(platformSessions)
      .innerJoin(platformAdmins, eq(platformSessions.admin_uuid, platformAdmins.uuid))
      .where(and(eq(platformAdmins.uuid, claims.sub), eq(platformSessions.token_hash, hashToken(token)),
        isNull(platformSessions.revoked_at), gt(platformSessions.expires_at, new Date()))).limit(1);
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
