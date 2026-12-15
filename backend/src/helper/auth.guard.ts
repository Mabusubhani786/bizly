/** Verifies the bearer token before tenant routing checks the vendor, session and user records. */
import type { FastifyReply, FastifyRequest } from "fastify";

import { verifyJwt, type TokenPayload } from "@/helper/jwtTokenGenerater.ts";
import { formatFailResponse } from "@/helper/response-formatter.ts";

/** Verified access claims available to tenant routing and request handlers. */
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
