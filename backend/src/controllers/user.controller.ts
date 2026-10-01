import type { FastifyRequest } from "fastify";
import RestController from "@/helper/rest.controller.ts";
import { hashPassword, isPasswordHashed } from "@/helper/password.helper.ts";
import User from "@/schemas/parent/user.schema.ts";
import type { IUser } from "@/schemas/parent/user.schema.ts";
import Role from "@/schemas/parent/role.schema.ts";

/** The shape getAll/getById return: a lean user plus the joined role label. */
type UserWithRole = IUser & { role_name?: string; role_code?: string };

class UserController extends RestController<IUser, Partial<IUser>> {
  protected override readonly model = User;

  protected override async preSave(
    payload: IUser | Partial<IUser>
  ): Promise<IUser | Partial<IUser>> {
    const password = payload.password;

    if (typeof password !== "string" || isPasswordHashed(password)) {
      return payload;
    }

    return {
      ...payload,
      password: await hashPassword(password),
    };
  }

  /**
   * Joins `role_name` (and the role's own `role_code`) onto each user.
   *
   * One $in for the whole page rather than a lookup per user — getAll with no
   * limit returns every user, and N round trips there is the difference between
   * one query and hundreds.
   *
   * A missing role_id is normal: users created before the field existed have
   * none, so those rows come back without a name instead of erroring the page.
   * `role_code` on the user document is untouched and stays authoritative.
   */
  protected override async postFind(
    records: UserWithRole[],
    _request: FastifyRequest
  ): Promise<UserWithRole[]> {
    const roleIds = [
      ...new Set(
        records
          .map((user) => user.role_id)
          .filter((id): id is NonNullable<UserWithRole["role_id"]> => Boolean(id))
          .map((id) => String(id))
      ),
    ];

    if (roleIds.length === 0) {
      return records;
    }

    const roles = await Role.find({ _id: { $in: roleIds } })
      .select({ role_name: 1, role_code: 1 })
      .lean()
      .exec();

    const byId = new Map(roles.map((role) => [String(role._id), role]));

    return records.map((user) => {
      if (!user.role_id) {
        return user;
      }

      const role = byId.get(String(user.role_id));

      return role
        ? { ...user, role_name: role.role_name, role_code: role.role_code }
        : user;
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
