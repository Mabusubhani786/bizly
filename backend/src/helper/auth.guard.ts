/**
 * Bearer-token guard for the vendor routes.
 *
 *   await server.register(async (api) => {
 *     api.addHook("preHandler", requireAuth);
 *     await registerRoutes(api);
 *   });
 *
 * Every route below this hook requires a valid access token. `ping`, `health`
 * and the sign-in/refresh endpoints must be registered OUTSIDE it, or the
 * server has no way to mint a token in the first place.
 *
 * Why this exists: `verifyJwt` already implemented signature, expiry and
 * token-type checking, but nothing called it. Every collection was readable
 * and writable by an anonymous caller — `POST /categories` wrote a row with no
 * credentials. Tenant isolation was a property of the code that did not exist.
 *
 * ponytail: this checks that the token is genuine, not that the user still
 * exists or is still active. Revoking a deleted account's access needs a token
 * blocklist or a per-request user lookup; add the lookup when deactivation
 * needs to take effect immediately rather than at token expiry.
 */

import type { FastifyReply, FastifyRequest } from "fastify";

import { verifyJwt, type TokenPayload } from "@/helper/jwtTokenGenerater.ts";
import { formatFailResponse } from "@/helper/response-formatter.ts";

/** The decoded token, for handlers that need the caller (currently none do). */
export type AuthedRequest = FastifyRequest & { auth?: TokenPayload };

const BEARER = /^Bearer\s+(.+)$/i;
export const bearerToken = (request: FastifyRequest) => BEARER.exec(request.headers.authorization ?? "")?.[1];

/**
 * 401 on anything missing, malformed, expired, or wrongly signed.
 *
 * One message for every failure on purpose — telling a caller *which* check
 * failed turns the endpoint into an oracle for probing token validity.
 */
export const requireAuth = async (
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> => {
  const token = bearerToken(request);

  if (!token) {
    await reply
      .code(401)
      .send(
        formatFailResponse({
          message: "Authentication required",
          data: [],
        })
      );
    return;
  }

  const payload = verifyJwt(token, "access");

  if (!payload) {
    await reply
      .code(401)
      .send(
        formatFailResponse({
          message: "Invalid or expired access token",
          data: [],
        })
      );
    return;
  }

  // Handlers read the identity off the request rather than re-parsing the token.
  (request as AuthedRequest).auth = payload;
};
