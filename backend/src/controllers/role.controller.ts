import type { FastifyReply, FastifyRequest } from "fastify";
import {
  ROLE_DEFINITIONS,
  getRoleDefinition,
  isRoleCode,
} from "@/modules/role.definitions.ts";
import {
  formatFailResponse,
  formatSuccessResponse,
} from "@/helper/response-formatter.ts";

/**
 * Read-only API over the canonical role definitions.
 *
 * There is intentionally no create/update/delete. The PRD fixes exactly three
 * roles (PRD §8), so a writable /roles collection would only allow privilege
 * escalation — minting an extra role, or editing the permissions of
 * VENDOR_OWNER. Roles change only by editing role.definitions.ts, which is a
 * reviewed code change.
 */
class RoleController {
  /** GET /api/v1/roles */
  public readonly getAll = async (_request: FastifyRequest, reply: FastifyReply) =>
    reply.send(
      formatSuccessResponse({
        data: [...ROLE_DEFINITIONS],
        message: "Roles fetched successfully",
        totalRecordCount: ROLE_DEFINITIONS.length,
      })
    );

  /** GET /api/v1/roles/:role_code */
  public readonly getByCode = async (
    request: FastifyRequest<{ Params: { role_code: string } }>,
    reply: FastifyReply
  ) => {
    const { role_code } = request.params;

    if (!isRoleCode(role_code)) {
      return reply.code(404).send(
        formatFailResponse({ message: "Role not found", data: [{ role_code }] })
      );
    }

    return reply.send(
      formatSuccessResponse({
        data: getRoleDefinition(role_code),
        message: "Role fetched successfully",
      })
    );
  };
}

export default new RoleController();