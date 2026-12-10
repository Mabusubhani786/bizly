/**
 * User — Owner and Staff logins (SCHEMA.md §3.2).
 *
 * Three changes from the old controller:
 *   - no `role_id` / no `Role` join. `role_name` comes from `getRoleDefinition`,
 *     an in-memory Map lookup, so a page of users costs zero extra queries.
 *   - no `customer_id`. Single business; a user's scope is `role_code` and
 *     `locations[]`.
 *   - no `user_name`. Email is the only login handle.
 *
 * Password hashing is already a schema pre-hook (`pre("save")` and
 * `pre("findOneAndUpdate")` in user.schema.ts), so this controller does NOT hash
 * again — the old `preSave` double-hashed anything the hook had already processed.
 *
 * Users are not soft-deleted: FR-014 deactivates via `status: "deactivated"`,
 * and a deactivated account must stay resolvable for its audit history. So no
 * `hasSoftDelete` — `remove` hard-deletes, and the router should not mount DELETE
 * for this collection until a deactivation-only policy is decided.
 */

import type { FastifyRequest } from "fastify";
import RestController from "@/helper/rest.controller.ts";
import User from "@/schemas/user.schema.ts";
import type { IUser } from "@/schemas/user.schema.ts";
import { getRoleDefinition } from "@/modules/role.definitions.ts";

/** The shape getAll/getById return: a lean user plus the resolved role label. */
type UserWithRole = IUser & { role_name?: string };

class UserController extends RestController<IUser, Partial<IUser>> {
  protected override readonly model = User;

  protected override getSearchFields(): string[] {
    return ["name", "email", "phone"];
  }

  /**
   * Resolves `role_name` from `role_code`.
   *
   * A synchronous Map read per user — no database round trip, and no query to go
   * wrong if a role code is somehow absent (the record comes back without a name
   * rather than erroring the whole page).
   */
  protected override async postFind(
    records: UserWithRole[],
    _request: FastifyRequest
  ): Promise<UserWithRole[]> {
    return records.map((user) => {
      try {
        return { ...user, role_name: getRoleDefinition(user.role_code).role_name };
      } catch {
        return user;
      }
    });
  }

  constructor() {
    super({
      tableName: "users",
      schema: "users",
      lookupID: "_id",
      searchAble: true,
      orderBy: "created_date",
    });
  }
}

export default new UserController();