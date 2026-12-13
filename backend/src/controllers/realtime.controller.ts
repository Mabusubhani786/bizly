import { createPrivateKey, sign, type JsonWebKeyInput } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { currentOrganizationCode, getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { vendors } from "../../drizzle/parent/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { formatSuccessResponse } from "../helper/response-formatter.ts";
import { isObject, isUuid, RequestError, respondToError } from "../helper/rest.controller.ts";
import { tenantAccount } from "../router/tenant-access.ts";

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

export async function issueRealtimeToken(request: FastifyRequest, reply: FastifyReply) {
  try {
    const projectUrl = process.env.SUPABASE_REALTIME_URL;
    const publishableKey = process.env.SUPABASE_REALTIME_PUBLISHABLE_KEY;
    const signingKey = process.env.SUPABASE_REALTIME_SIGNING_JWK;
    const parent = organizationDatabases?.parentForRequest();
    const code = currentOrganizationCode();
    const actor = tenantAccount(request);
    const locationUuid = isObject(request.body) ? request.body.location_uuid : undefined;
    if (!projectUrl || !publishableKey?.startsWith("sb_publishable_") || !signingKey || !parent || !code) {
      throw new RequestError("Realtime is unavailable.", 503);
    }
    if (locationUuid !== undefined && !isUuid(locationUuid)) throw new RequestError("Invalid location UUID.");
    if (!actor) throw new RequestError("Workspace access denied.", 403);
    const assigned = actor.role_code === "VENDOR_STAFF" ? actor.locations.map(({ id }) => String(id)) : null;
    const allowed = await getTradingDatabase().select({ uuid: locations.uuid }).from(locations).where(and(
      locationUuid ? eq(locations.uuid, locationUuid) : undefined, eq(locations.is_active, true),
      assigned ? inArray(sql`${locations.uuid}::text`, assigned) : undefined,
    ));
    const [vendor] = await parent.select({ uuid: vendors.uuid }).from(vendors).where(eq(vendors.organization_code, code));
    if (!allowed.length || !vendor) throw new RequestError("Location not found.", 404);
    const jwk = JSON.parse(signingKey) as JsonWebKeyInput["key"] & { kid?: string };
    const url = new URL(projectUrl);
    if (url.protocol !== "https:" || !jwk.kid || jwk.kty !== "EC" || jwk.crv !== "P-256") {
      throw new RequestError("Realtime is unavailable.", 503);
    }
    const iat = Math.floor(Date.now() / 1000);
    const exp = iat + 300;
    const topics = allowed.map(location => `vendor:${vendor.uuid}:location:${location.uuid}`);
    const claims = { sub: actor.uuid, role: "authenticated", aud: "authenticated", iss: url.origin + "/auth/v1",
      iat, exp, bizly_topics: topics };
    const input = encode({ alg: "ES256", typ: "JWT", kid: jwk.kid }) + "." + encode(claims);
    const key = createPrivateKey({ key: jwk, format: "jwk" });
    const signature = sign("sha256", Buffer.from(input), { key, dsaEncoding: "ieee-p1363" });
    return reply.header("Cache-Control", "no-store").send(formatSuccessResponse({ message: "Realtime authorized.", data: {
      token: input + "." + signature.toString("base64url"), expires_at: new Date(exp * 1000).toISOString(),
      topics, project_url: url.origin, publishable_key: publishableKey,
    } }));
  } catch (error) {
    return respondToError(reply, "realtime authorization", error);
  }
}
