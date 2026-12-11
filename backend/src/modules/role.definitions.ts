/**
 * Canonical role definitions (SCHEMA.md §3.2, §9.5).
 *
 * Roles are code constants, not database data. The PRD fixes exactly three
 * (PRD §8) and never permits user-defined roles, so the `role` collection that
 * used to mirror these is gone (SCHEMA.md §2). Keeping them in the database would need a
 * seed job, would drift between code and collection, and would leave an
 * unauthenticated path to mint an arbitrary role or edit VENDOR_OWNER's
 * permissions.
 *
 * `permissions` means different things per role, by design:
 *   - SUPER_ADMIN and VENDOR_OWNER hold every listed permission by default.
 *   - VENDOR_STAFF lists the CEILING an Owner may grant to a staff member. The
 *     live grant lives on the user document (FR-018, FR-019).
 *
 * This file is the only place a role may be defined. If a permission is not
 * listed here, no role can exercise it.
 */

export const ROLE_SUPER_ADMIN = "SUPER_ADMIN";
export const ROLE_VENDOR_OWNER = "VENDOR_OWNER";
export const ROLE_VENDOR_STAFF = "VENDOR_STAFF";

export const ROLE_CODES = [
  ROLE_SUPER_ADMIN,
  ROLE_VENDOR_OWNER,
  ROLE_VENDOR_STAFF,
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

/**
 * Staff-grantable permissions (SCHEMA.md §3.2).
 *
 * Exactly the five codes the UI renders as checkboxes on the Staff form. Kept as
 * its own list so the staff editor is driven off the permissions a staff member
 * can actually hold — adding a tenant permission here without adding it to the
 * Owner list would be a mistake, so the two lists below are checked against it.
 */
export const STAFF_PERMISSIONS = [
  "catalog.edit",
  "inventory.adjust",
  "order.edit",
  "order.cancel",
  "order.return",
] as const;

/**
 * Permission codes map 1:1 to the PRD §8 matrix. `platform.` for Super Admin
 * concerns, `tenant.` for vendor ones, so a missing tenant scope is visible by
 * name.
 */
export type Permission =
  | "platform.owner.manage"
  | "platform.business.manage"
  | "platform.health.view"
  | `tenant.${(typeof STAFF_PERMISSIONS)[number]}`;

export interface RoleDefinition {
  readonly role_id: number;
  readonly role_code: RoleCode;
  readonly role_name: string;
  readonly description: string;
  /** Platform roles are not tenant-scoped and may never read business data (RULE-14). */
  readonly scope: "platform" | "tenant";
  readonly permissions: readonly Permission[];
}

const SUPER_ADMIN_PERMISSIONS = [
  "platform.owner.manage",
  "platform.business.manage",
  "platform.health.view",
] as const satisfies readonly Permission[];

/** Every staff-grantable permission, tenant-prefixed. Owner holds them all. */
const VENDOR_OWNER_PERMISSIONS: readonly Permission[] = STAFF_PERMISSIONS.map(
  (permission) => `tenant.${permission}` as Permission
);

/**
 * Staff ceiling = the ◐ cells of the PRD §8 matrix. Everything here is off by
 * default (FR-019) and granted individually by the Owner.
 */
const VENDOR_STAFF_PERMISSIONS = VENDOR_OWNER_PERMISSIONS;

export const ROLE_DEFINITIONS: readonly RoleDefinition[] = [
  {
    role_id: 1,
    role_code: ROLE_SUPER_ADMIN,
    role_name: "Super Admin",
    description:
      "Platform operator. Creates the Owner account and watches platform health. Never reads orders, catalog or revenue (BR-002, RULE-14).",
    scope: "platform",
    permissions: SUPER_ADMIN_PERMISSIONS,
  },
  {
    role_id: 2,
    role_code: ROLE_VENDOR_OWNER,
    role_name: "Vendor Owner",
    description:
      "Full control of the business: settings, staff, catalog, pricing, orders, inventory and analytics. Unlimited discount authority within the subtotal (RULE-04).",
    scope: "tenant",
    permissions: VENDOR_OWNER_PERMISSIONS,
  },
  {
    role_id: 3,
    role_code: ROLE_VENDOR_STAFF,
    role_name: "Vendor Staff",
    description:
      "Day-to-day operation inside Owner-granted permissions. Discount capped, revenue hidden unless granted.",
    scope: "tenant",
    permissions: VENDOR_STAFF_PERMISSIONS,
  },
];

const ROLE_BY_CODE = new Map<RoleCode, RoleDefinition>(
  ROLE_DEFINITIONS.map((role) => [role.role_code, role])
);

export const isRoleCode = (value: unknown): value is RoleCode =>
  typeof value === "string" && ROLE_BY_CODE.has(value as RoleCode);

export const getRoleDefinition = (code: RoleCode): RoleDefinition => {
  const role = ROLE_BY_CODE.get(code);

  if (!role) {
    throw new Error(`Unknown role code: ${code}`);
  }

  return role;
};

/** True when `permission` is inside the role's ceiling. */
export const roleCan = (code: RoleCode, permission: Permission): boolean =>
  getRoleDefinition(code).permissions.includes(permission);
