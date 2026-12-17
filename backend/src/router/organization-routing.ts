import { and, eq, gt, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { getTradingDatabase, organizationDatabases, withTradingDatabase } from "../../drizzle/index.ts";
import { userAuthTokens, users } from "../../drizzle/schema.ts";
import { databaseErrorCode, DatabaseSetupError } from "../db/database-address.ts";
import { type AuthedRequest } from "../helper/auth.guard.ts";
import { verifyJwt } from "../helper/jwtTokenGenerater.ts";
import { isObject, isUuid } from "../helper/rest.controller.ts";
import { formatFailResponse, formatSuccessResponse } from "../helper/response-formatter.ts";
import { planIsReadOnly } from "../db/vendor-policy.ts";
import type { TradingDb } from "../db/workflow-connections.ts";
import { setTenantAccount, tenantRouteAllowed } from "./tenant-access.ts";

type Selection = "sign-in" | "refresh" | "revoke" | "protected";

export async function verifyCustomerCode(request: FastifyRequest, reply: FastifyReply) {
  const code = isObject(request.body) && typeof request.body.customer_code === "string"
    ? request.body.customer_code.trim().toLowerCase() : "";
  if (!code) return reply.code(400).send(formatFailResponse({ message: "Customer code is required." }));
  try {
    if (!organizationDatabases) return reply.code(503).send(formatFailResponse({ message: "Customer code verification is unavailable." }));
    const status = await organizationDatabases.organizationSignInStatus(code);
    if (status === "pending") {
      return reply.code(409).send(formatFailResponse({ message: "Customer code is registered. The vendor owner must activate the account before anyone can sign in." }));
    }
    if (status === "active") {
      return reply.send(formatSuccessResponse({ message: "Customer code verified.", data: { customer_code: code } }));
    }
  } catch (error) {
    if (!(error instanceof DatabaseSetupError)) {
      request.log.error({ databaseCode: databaseErrorCode(error) }, "Customer code verification failed");
      return reply.code(503).send(formatFailResponse({ message: "Customer code verification is unavailable." }));
    }
  }
  return reply.code(404).send(formatFailResponse({ message: "Customer code is unavailable." }));
}

export async function routeToOrganization<T>(request: FastifyRequest, reply: FastifyReply, selection: Selection, run: () => T) {
  const body = isObject(request.body) ? request.body : {};
  const claims = selection === "protected" ? (request as AuthedRequest).auth :
    selection === "refresh" && typeof body.refresh_token === "string" ? verifyJwt(body.refresh_token.trim(), "refresh") :
    selection === "revoke" && typeof body.access_token === "string" ? verifyJwt(body.access_token.trim(), "access") : undefined;
  const fail = (code: number, message: string) => reply.code(code).send({ status: "fail", data: [], message });
  const clientId = request.headers["x-client-id"];
  const userId = request.headers["x-user-id"];
  if (selection === "protected" && organizationDatabases) {
    // The signed token supplies identity. Headers must agree before any tenant DB is opened.
    if (!isUuid(claims?.sub) || !isUuid(claims?.vendor_id) || !isUuid(claims.sid) ||
        !isUuid(clientId) || !isUuid(userId) || clientId !== claims.vendor_id || userId !== claims.sub) {
      return fail(401, "Invalid workspace identity.");
    }
  }
  const execute = async (trading: TradingDb, code?: string, staffLimit?: number, locationLimit?: number,
    vendor?: { vendor_id: string; vendor_name: string }) => {
    if (selection === "protected") {
      if (!isUuid(claims?.sub)) return fail(401, "Invalid session.");
      const [account] = await trading.select({
        uuid: users.uuid, role_code: users.role_code, permissions: users.permissions, locations: users.locations,
        revenue_visible: users.revenue_visible, discount_limit_bps: users.discount_limit_bps,
        discount_max_minor: users.discount_max_minor, must_change_password: users.must_change_password,
      }).from(users).where(and(eq(users.uuid, claims.sub), eq(users.status, "active")));
      if (!account || !tenantRouteAllowed(request, account)) return fail(403, "Workspace access denied.");
      if (claims.sid && account.must_change_password &&
          !["/api/v1/auth/me", "/api/v1/auth/change-password"].includes(request.routeOptions.url ?? "")) {
        return fail(403, "Change your password before using this workspace.");
      }
      if (claims.sid !== undefined) {
        if (!isUuid(claims.sid)) return fail(401, "Invalid session.");
        const [session] = await trading.update(userAuthTokens).set({ last_activity_at: sql`now()` }).where(and(
          eq(userAuthTokens.uuid, claims.sid), eq(userAuthTokens.user_id, claims.sub), eq(userAuthTokens.is_revoked, false),
          gt(userAuthTokens.refresh_expires_at, sql`now()`),
          sql`coalesce(${userAuthTokens.last_activity_at}, ${userAuthTokens.updated_time}) > now() - interval '30 minutes'`,
        )).returning({ id: userAuthTokens.id });
        if (!session) return fail(401, "Session revoked or expired.");
      }
      setTenantAccount(request, account);
    }
    return code ? withTradingDatabase(trading, code, run, staffLimit, locationLimit, vendor) : run();
  };
  if (!organizationDatabases && selection === "sign-in" && body.customer_code !== undefined) {
    return fail(503, "Customer sign-in is unavailable.");
  }
  if (!organizationDatabases && !claims?.organization_code && selection !== "protected") return run();
  if (!organizationDatabases) return claims?.organization_code
    ? fail(401, "Sign in again for this API.") : execute(getTradingDatabase());

  const hints = [body.customer_code, body.organization_code, request.headers["x-organization-code"]]
    .filter((value) => value !== undefined)
    .map((value) => typeof value === "string" ? value.trim().toLowerCase() : value);
  const code = selection === "sign-in" ? hints[0] : claims?.organization_code;
  if (typeof code !== "string" || !code) {
    return selection === "sign-in" ? fail(400, "Customer code is required.") : fail(401, "Sign in again for this organization.");
  }
  if (hints.some((hint) => hint !== code)) return fail(403, "Organization access denied.");

  try {
    const registry = organizationDatabases;
    if (selection === "protected" && typeof clientId === "string" && !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
        !["/api/v1/vendor/deletion-requests", "/api/v1/realtime/token", "/api/v1/auth/change-password"].includes(request.routeOptions.url ?? "")) {
      return await registry.withVendorMutation(code, clientId, async ({ expiry, staff, locations, vendor_id, vendor_name }, trading) => {
        if (planIsReadOnly(expiry)) {
          return reply.code(403).send({ ...formatFailResponse({ message: "The subscription expired. This workspace is read-only." }), code: "PLAN_READ_ONLY" });
        }
        return execute(trading, code, staff, locations, { vendor_id, vendor_name });
      });
    }
    const { trading, vendor } = await registry.activeOrganization(code, selection === "protected" || selection === "revoke" ? claims?.vendor_id : undefined);
    return await execute(trading, code, undefined, undefined, vendor);
  } catch (error) {
    if (error instanceof DatabaseSetupError) return fail(403, "Organization is unavailable.");
    request.log.error({ event: "db.organization.unavailable", operation: selection, databaseCode: databaseErrorCode(error) },
      "Organization database connection failed");
    return fail(503, "Organization database is temporarily unavailable.");
  }
}
