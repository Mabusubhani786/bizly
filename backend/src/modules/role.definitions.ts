/**
 * Canonical role definitions.
 *
 * Roles are code constants, not database data. The PRD fixes exactly three
 * (PRD §8) and never permits user-defined roles. Keeping them in Mongo would
 * need a seed job, would drift between code and collection, and — because the
 * generic REST controller exposed POST/PUT/DELETE on /roles — would leave an
 * unauthenticated path to mint an arbitrary role or delete VENDOR_OWNER.
 *
 * `permissions` means different things per role, by design:
 *   - SUPER_ADMIN and VENDOR_OWNER hold every listed permission by default.
 *   - VENDOR_STAFF lists the CEILING an Owner may grant to a staff member.
 *     The live grant lives on the user document (PRD §8, FR-018, FR-019).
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
 * Permission codes map 1:1 to the PRD §8 permission matrix rows.
 * Prefixed `platform.` for Super Admin concerns and `tenant.` for vendor ones,
 * so a missing tenant scope is visible by name.
 */
export type Permission =
  | "platform.vendor.manage"
  | "platform.plan.manage"
  | "platform.health.view"
  | "tenant.catalog.manage"
  | "tenant.pricing.manage"
  | "tenant.staff.manage"
  | "tenant.order.create"
  | "tenant.order.discount.apply"
  | "tenant.order.cancel"
  | "tenant.order.return"
  | "tenant.inventory.adjust"
  | "tenant.analytics.view"
  | "tenant.audit.view";

export interface RoleDefinition {
  readonly role_code: RoleCode;
  readonly role_name: string;
  readonly description: string;
  /** Platform roles are not tenant-scoped and may never read vendor business data (RULE-14). */
  readonly scope: "platform" | "tenant";
  readonly permissions: readonly Permission[];
}

const SUPER_ADMIN_PERMISSIONS = [
  "platform.vendor.manage",
  "platform.plan.manage",
  "platform.health.view",
] as const satisfies readonly Permission[];

const VENDOR_OWNER_PERMISSIONS = [
  "tenant.catalog.manage",
  "tenant.pricing.manage",
  "tenant.staff.manage",
  "tenant.order.create",
  "tenant.order.discount.apply",
  "tenant.order.cancel",
  "tenant.order.return",
  "tenant.inventory.adjust",
  "tenant.analytics.view",
  "tenant.audit.view",
] as const satisfies readonly Permission[];

/**
 * Staff ceiling = the ◐ cells of the PRD §8 matrix. Everything here is off by
 * default (FR-019) and granted individually by the Owner.
 */
const VENDOR_STAFF_PERMISSIONS = [
  "tenant.catalog.manage",
  "tenant.order.create",
  "tenant.order.discount.apply",
  "tenant.order.cancel",
  "tenant.order.return",
  "tenant.inventory.adjust",
  "tenant.analytics.view",
] as const satisfies readonly Permission[];

export const ROLE_DEFINITIONS: readonly RoleDefinition[] = [
  {
    role_code: ROLE_SUPER_ADMIN,
    role_name: "Super Admin",
    description:
      "Platform operator. Manages vendor accounts, plans and platform health. Never reads vendor orders, catalog or revenue (BR-002, RULE-14).",
    scope: "platform",
    permissions: SUPER_ADMIN_PERMISSIONS,
  },
  {
    role_code: ROLE_VENDOR_OWNER,
    role_name: "Vendor Owner",
    description:
      "Full control of one tenant: settings, staff, catalog, pricing, orders, inventory and analytics. Unlimited discount authority within the subtotal (RULE-04).",
    scope: "tenant",
    permissions: VENDOR_OWNER_PERMISSIONS,
  },
  {
    role_code: ROLE_VENDOR_STAFF,
    role_name: "Vendor Staff",
    description:
      "Day-to-day operation inside Owner-granted permissions. Discount capped, revenue hidden unless granted.",
    scope: "tenant",
    permissions: VENDOR_STAFF_PERMISSIONS,
  },
];

const ROLE_BY_CODE = new Map<RoleCode, RoleDefinition>(
  ROLE_DEFINITIONS.map((role) => [role.role_code, role]),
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