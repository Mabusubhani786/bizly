import RestController, { isObject, isRecordReference, recordIdentity, RequestError } from "@/helper/rest.controller.ts";
import { getRoleDefinition, isRoleCode, STAFF_PERMISSIONS } from "@/modules/role.definitions.ts";
import { hashPassword } from "@/helper/password.helper.ts";
import type { AuthedRequest } from "@/helper/auth.guard.ts";
import { auditEvents, userAuthTokens, users } from "../../drizzle/schema.ts";
import { devices, deviceUsers, locations } from "../../drizzle/workflow-schema.ts";
import { and, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { currentStaffLimit } from "../../drizzle/index.ts";
import { tenantAccount } from "../router/tenant-access.ts";

function accessSnapshot(user: typeof users.$inferSelect) {
  return { role_code: user.role_code, status: user.status, permissions: [...user.permissions].sort(),
    locations: user.locations.map(({ id }) => String(id)).sort(), revenue_visible: user.revenue_visible,
    discount_limit_bps: user.discount_limit_bps, discount_max_minor: user.discount_max_minor };
}

export function publicUser(row: typeof users.$inferSelect) {
  const { password, one_time_token, ...user } = row;
  return { ...user, role_name: getRoleDefinition(user.role_code).role_name };
}

export default new RestController(users, {
  resource: "users",
  searchable: ["name", "user_name", "email", "phone"],
  order: ["created_time"],
  writable: ["name", "user_name", "email", "password", "phone", "role_code", "status", "must_change_password",
    "discount_limit_bps", "discount_max_minor", "revenue_visible", "permissions", "locations"],
  present: publicUser,
  summary: {
    active: sql<number>`count(*) filter (where ${users.status} = 'active')::integer`,
    invited: sql<number>`count(*) filter (where ${users.status} = 'invited')::integer`,
  },
  filter(request) {
    const account = tenantAccount(request);
    return account?.role_code === "VENDOR_STAFF" ? eq(users.uuid, account.uuid) : undefined;
  },
  async preSave(values, operation, { tx, existing }) {
    if (operation === "create" && (!values.name || !values.email || (!values.password && values.status !== "invited") || !values.role_code)) {
      throw new RequestError("Name, email and role are required. Active accounts also require a password.");
    }
    if ("name" in values && !values.name?.trim()) throw new RequestError("Name is required");
    if ("user_name" in values) {
      const username = typeof values.user_name === "string" ? values.user_name.trim().toLowerCase() : "";
      if (!/^[a-z0-9][a-z0-9_.-]{0,79}$/.test(username)) throw new RequestError("Invalid username");
      values.user_name = username;
    }
    if ("email" in values) {
      if (!values.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) throw new RequestError("Invalid email");
      values.email = values.email.toLowerCase();
    }
    if (values.role_code !== undefined && !isRoleCode(values.role_code)) throw new RequestError("Invalid role");
    if (operation === "create" && values.role_code !== "VENDOR_STAFF" ||
        values.role_code !== undefined && existing && values.role_code !== existing.role_code) {
      throw new RequestError("Only staff accounts can be created. Existing roles are fixed.", 403);
    }
    if (values.permissions !== undefined && (values.role_code ?? existing?.role_code) === "VENDOR_STAFF") {
      values.permissions = values.permissions.map(permission => {
        const code = permission.replace(/^tenant\./, "");
        if (!STAFF_PERMISSIONS.some(grant => grant === code)) throw new RequestError("Invalid staff permission.");
        return "tenant." + code;
      });
    }
    const staffLimit = currentStaffLimit();
    if (staffLimit !== undefined && operation !== "delete" && (values.role_code ?? existing?.role_code) === "VENDOR_STAFF" &&
        (values.status ?? existing?.status) !== "deactivated" &&
        !(existing?.role_code === "VENDOR_STAFF" && existing.status !== "deactivated")) {
      const staff = await tx.$count(users, and(eq(users.role_code, "VENDOR_STAFF"), ne(users.status, "deactivated")));
      if (staff >= staffLimit) throw new RequestError("The subscription staff limit has been reached.", 409);
    }
    if (values.locations !== undefined && (!Array.isArray(values.locations) ||
        !values.locations.every((location) => isObject(location) && isRecordReference(location.id) &&
          typeof location.name === "string" && location.name.trim()))) throw new RequestError("Invalid user locations");
    if (values.locations?.length && (values.role_code ?? existing?.role_code) === "VENDOR_STAFF") {
      const assigned = await tx.select({ id: locations.id, uuid: locations.uuid, name: locations.name }).from(locations)
        .where(and(eq(locations.is_active, true), or(...values.locations.map(site => recordIdentity(locations, String(site.id))))));
      if (values.locations.some(site => !assigned.some(match => match.uuid === site.id || String(match.id) === String(site.id)))) {
        throw new RequestError("Assigned location not found.", 404);
      }
      values.locations = assigned.map(site => ({ id: site.uuid, name: site.name }));
    }
    if ("password" in values) {
      if (!values.password || values.password.length < 8) throw new RequestError("Password must be at least 8 characters");
      values.password = await hashPassword(values.password);
    }
    return values;
  },
  async postSave(user, operation, { request, tx, existing }) {
    if (operation !== "update" || !existing) return;
    const account = tenantAccount(request);
    if (!account) return;
    const before = accessSnapshot(existing);
    const after = accessSnapshot(user);
    const disabled = user.status !== "active" && existing.status === "active";
    if (disabled || user.password !== existing.password) {
      await tx.update(userAuthTokens).set({ is_revoked: true, revoked_at: new Date() })
        .where(and(eq(userAuthTokens.user_id, user.uuid), eq(userAuthTokens.is_revoked, false)));
    }
    const removedLocation = before.locations.some(site => !after.locations.includes(site));
    if (disabled || (user.role_code === "VENDOR_STAFF" && removedLocation)) {
      const remaining = after.locations;
      const outOfScope = tx.select({ id: devices.uuid }).from(devices)
        .where(remaining.length ? notInArray(devices.location_id, remaining) : undefined);
      await tx.update(deviceUsers).set({ revoked_at: new Date(), updated_by: account.uuid })
        .where(and(eq(deviceUsers.user_id, user.uuid), isNull(deviceUsers.revoked_at),
          disabled ? undefined : inArray(deviceUsers.device_id, outOfScope)));
    }
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    await tx.insert(auditEvents).values({
      actor: { id: account.uuid, role: account.role_code, name: (request as AuthedRequest).auth?.email ?? "" },
      action: "user.access_updated", entity: { type: "user", id: user.uuid },
      before, after, created_by: account.uuid,
    });
  },
});
