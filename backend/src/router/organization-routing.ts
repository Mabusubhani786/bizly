import { and, eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { organizationDatabases, withTradingDatabase } from "../../drizzle/index.ts";
import { users } from "../../drizzle/schema.ts";
import { databaseErrorCode, DatabaseSetupError } from "../db/database-address.ts";
import { type AuthedRequest } from "../helper/auth.guard.ts";
import { verifyJwt } from "../helper/jwtTokenGenerater.ts";
import { isObject, isUuid } from "../helper/rest.controller.ts";

type Selection = "sign-in" | "refresh" | "revoke" | "protected";

export async function routeToOrganization<T>(request: FastifyRequest, reply: FastifyReply, selection: Selection, run: () => T) {
  const body = isObject(request.body) ? request.body : {};
  const claims = selection === "protected" ? (request as AuthedRequest).auth :
    selection === "refresh" && typeof body.refresh_token === "string" ? verifyJwt(body.refresh_token.trim(), "refresh") :
    selection === "revoke" && typeof body.access_token === "string" ? verifyJwt(body.access_token.trim(), "access") : undefined;
  if (!organizationDatabases && !claims?.organization_code) return run();

  const fail = (code: number, message: string) => reply.code(code).send({ status: "fail", data: [], message });
  if (!organizationDatabases) return fail(401, "Sign in again for this API.");

  const hint = request.headers["x-organization-code"] ?? body.organization_code;
  const code = selection === "sign-in" ? hint : claims?.organization_code;
  if (typeof code !== "string" || !code) {
    return selection === "sign-in" ? fail(400, "An organization code is required.") : fail(401, "Sign in again for this organization.");
  }
  if (selection !== "sign-in" && hint !== undefined && hint !== code) return fail(403, "Organization access denied.");

  try {
    const trading = await organizationDatabases.activeDatabase(code);
    if (selection === "protected") {
      if (!isUuid(claims?.sub)) return fail(401, "Invalid session.");
      const [account] = await trading.select({ role: users.role_code }).from(users).where(and(
        eq(users.uuid, claims.sub), eq(users.status, "active"),
      ));
      if (account?.role !== "VENDOR_OWNER" && account?.role !== "VENDOR_STAFF") return fail(403, "Organization access denied.");
    }
    request.log.debug({ event: "db.organization.routed", organizationCode: code, operation: selection }, "Organization database selected");
    return withTradingDatabase(trading, code, run);
  } catch (error) {
    if (error instanceof DatabaseSetupError) return fail(403, "Organization is unavailable.");
    request.log.error({ event: "db.organization.unavailable", operation: selection, databaseCode: databaseErrorCode(error) },
      "Organization database connection failed");
    return fail(503, "Organization database is temporarily unavailable.");
  }
}
