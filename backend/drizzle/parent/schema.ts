import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, pgEnum, pgTable, jsonb, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { auditFields, recordId } from "../record-fields.ts";
import { roleFields } from "../role-fields.ts";
export { roles } from "../role-fields.ts";

export const vendorStatus = pgEnum("vendor_status", ["pending", "active", "suspended", "pending_deletion", "purged"]);
export const databaseStatus = pgEnum("vendor_database_status", ["pending", "provisioning", "ready", "failed"]);

export const platformSite = pgTable("site", {
  id: recordId(),
  code: varchar({ length: 24 }).notNull().unique(),
  name: varchar({ length: 150 }).notNull(),
  ...auditFields(),
}, (t) => [
  check("site_platform_code_check", sql`${t.code} = 'platform'`),
]).enableRLS();

export const platformAdmins = pgTable("user", {
  id: recordId(),
  user_name: text().default("bizly").notNull().unique(),
  email: varchar({ length: 320 }).notNull().unique(),
  password: text().notNull(),
  role_code: text({ enum: ["SUPER_ADMIN"] }).default("SUPER_ADMIN").notNull().unique(),
  ...roleFields(),
  site_id: integer().notNull().references(() => platformSite.id),
  ...auditFields(),
  failed_login_count: integer().default(0).notNull(),
  first_login_failure_at: timestamp({ withTimezone: true }),
  locked_until: timestamp({ withTimezone: true }),
  passkey: jsonb().$type<{ id: string; publicKey: string; counter: number }>(),
  passkey_challenge: jsonb().$type<{ challenge: string; mode: "register" | "authenticate"; expiresAt: number }>(),
  passkey_bootstrap_digest: varchar({ length: 64 }),
}, (t) => [
  check("platform_admins_role_check", sql`${t.role_code} = 'SUPER_ADMIN'`),
  check("platform_admins_normalized_email", sql`${t.email} = lower(trim(${t.email}))`),
]).enableRLS();

export const plans = pgTable("plan", {
  id: recordId(),
  code: varchar({ length: 24 }).notNull().unique(),
  name: varchar({ length: 150 }).notNull().unique(),
  staff_limit: integer().notNull(),
  location_limit: integer().notNull(),
  is_active: boolean().default(true).notNull(),
  price_minor: bigint({ mode: "number" }),
  price_currency: varchar({ length: 3 }),
  billing_period: text().default("monthly").notNull(),
  monthly_price_minor: bigint({ mode: "number" }),
  quarterly_price_minor: bigint({ mode: "number" }),
  yearly_price_minor: bigint({ mode: "number" }),
  rate_currency: varchar({ length: 3 }),
  discount_bps: integer().default(0).notNull(),
  tax_bps: integer().default(0).notNull(),
  ...auditFields(),
}, (t) => [
  check("plans_staff_limit_check", sql`${t.staff_limit} >= 0`),
  check("plans_location_limit_check", sql`${t.location_limit} >= 1`),
  check("plans_price_check", sql`(${t.price_minor} is null and ${t.price_currency} is null) or (${t.price_minor} >= 0 and ${t.price_currency} ~ '^[A-Z]{3}$' and ${t.price_minor} is not null and ${t.price_currency} is not null)`),
  check("plans_billing_period_check", sql`${t.billing_period} in ('monthly', 'yearly')`),
  check("plans_period_prices_check", sql`
    ${t.monthly_price_minor} >= 0 and
    ${t.quarterly_price_minor} >= 0 and
    ${t.yearly_price_minor} >= 0
  `),
  check("plans_rate_currency_check", sql`
    (num_nonnulls(${t.monthly_price_minor}, ${t.quarterly_price_minor}, ${t.yearly_price_minor}) = 0 and ${t.rate_currency} is null)
    or (num_nonnulls(${t.monthly_price_minor}, ${t.quarterly_price_minor}, ${t.yearly_price_minor}) > 0
      and ${t.rate_currency} is not null and ${t.rate_currency} ~ '^[A-Z]{3}$')
  `),
  check("plans_discount_bps_check", sql`${t.discount_bps} between 0 and 10000`),
  check("plans_tax_bps_check", sql`${t.tax_bps} between 0 and 10000`),
]).enableRLS();

export type OrganizationDetails = {
  country: string;
  timezone: string;
  currency_code: string;
  currency_exponent: number;
  initial_sites?: string[];
  setup_required?: boolean;
  business_description?: string | null;
  business_type?: string | null;
  business_type_label?: string | null;
  logo_url?: string | null;
  owner_image_url?: string | null;
  background_image_url?: string | null;
};

export const vendors = pgTable("vendor", {
  id: recordId(),
  organization_code: varchar({ length: 24 }).notNull().unique("vendors_code_unique"),
  business_name: varchar({ length: 200 }).notNull(),
  plan_id: integer().notNull().references(() => plans.id),
  organization_details: jsonb().$type<OrganizationDetails>().notNull(),
  status: vendorStatus().default("pending").notNull(),
  database_name: varchar("vendor_name", { length: 63 }).notNull().unique("vendors_database_name_unique"),
  runtime_role: varchar({ length: 63 }).notNull().unique(),
  database_status: databaseStatus().default("pending").notNull(),
  plan_expires_at: timestamp({ withTimezone: true }),
  suspended_at: timestamp({ withTimezone: true }),
  deleted_at: timestamp({ withTimezone: true }),
  purge_after: timestamp({ withTimezone: true }),
  restore_status: vendorStatus(),
  purged_at: timestamp({ withTimezone: true }),
  ...auditFields(),
}, (t) => [
  check("vendors_database_name_check", sql`(
    ${t.database_name} in ('bizly_vendor_' || ${t.organization_code}, 'bizly_vendor_' || replace(${t.uuid}::text, '-', ''))
    or (
      ${t.database_name} ~ '^[a-z][a-z0-9_]{2,47}$' and ${t.database_name} !~ '^(pg_|bizly_)'
      and ${t.database_name} not in ('bizly', 'postgres', 'template0', 'template1', 'rdsadmin', 'supabase_admin')
    )
  )`),
  check("vendors_runtime_role_check", sql`${t.runtime_role} = 'bizly_app_' ||
    case when ${t.database_name} ~ '^bizly_vendor_' then ${t.organization_code} else ${t.database_name} end`),
  check("vendors_code_check", sql`case when ${t.database_name} ~ '^bizly_vendor_'
    then ${t.organization_code} ~ '^[a-z][a-z0-9_]{2,23}$'
    else ${t.organization_code} ~ '^[a-z][a-z0-9_]{7}$'
      and ${t.organization_code} ~ '[0-9]' and position('_' in ${t.organization_code}) > 0
    end`),
  check("vendors_organization_details_check", sql`(
    jsonb_typeof(${t.organization_details}) = 'object'
    and jsonb_typeof(${t.organization_details}->'country') = 'string'
    and length(${t.organization_details}->>'country') <= 2
    and jsonb_typeof(${t.organization_details}->'timezone') = 'string'
    and length(${t.organization_details}->>'timezone') <= 64
    and jsonb_typeof(${t.organization_details}->'currency_code') = 'string'
    and length(${t.organization_details}->>'currency_code') <= 3
    and jsonb_typeof(${t.organization_details}->'currency_exponent') = 'number'
    and (${t.organization_details}->>'currency_exponent') ~ '^[0-4]$'
  ) is true`),
]).enableRLS();

export const imageKinds = ["logo", "owner", "background", "staff", "product"] as const;
export const images = pgTable("images", {
  id: recordId(),
  vendor_id: integer().notNull().references(() => vendors.id),
  kind: text({ enum: imageKinds }).notNull(),
  entity_uuid: uuid().notNull(),
  bucket: text().notNull(),
  object_path: text().notNull(),
  url: text().notNull(),
  content_type: text().notNull(),
  ...auditFields(),
}, (t) => [
  uniqueIndex("images_storage_key").on(t.bucket, t.object_path),
  index("images_vendor_entity_idx").on(t.vendor_id, t.kind, t.entity_uuid),
  check("images_kind_check", sql`${t.kind} in ('logo', 'owner', 'background', 'staff', 'product')`),
]).enableRLS();

export const vendorDatabaseCredentials = pgTable("vendor_database_credential", {
  id: recordId(),
  vendor_id: integer().notNull().unique().references(() => vendors.id),
  connection_url: text(),
  password_encrypted: text().notNull(),
  ...auditFields(),
}).enableRLS();

export const vendorOwners = pgTable("vendor_owner", {
  id: recordId(),
  vendor_id: integer().notNull().unique().references(() => vendors.id),
  user_name: text().default(sql`gen_random_uuid()::text`).notNull().unique(),
  email: varchar({ length: 320 }).notNull().unique(),
  name: varchar({ length: 200 }).notNull(),
  phone: varchar({ length: 32 }).notNull(),
  ...auditFields(),
}, (t) => [
  check("vendor_owners_normalized_email", sql`${t.email} = lower(trim(${t.email}))`),
]).enableRLS();

export const vendorSites = pgTable("vendor_site", {
  id: recordId(),
  vendor_id: integer().notNull().references(() => vendorOwners.vendor_id),
  location_uuid: uuid().notNull(),
  code: varchar({ length: 32 }).notNull(),
  name: varchar({ length: 200 }).notNull(),
  is_default: boolean().notNull(),
  is_active: boolean().notNull(),
  ...auditFields(),
}, (t) => [
  uniqueIndex("vendor_sites_location_key").on(t.vendor_id, t.location_uuid),
]).enableRLS();

export const ownerActivations = pgTable("owner_activation", {
  id: recordId(),
  owner_id: uuid().notNull().references(() => vendorOwners.uuid),
  token_hash: varchar({ length: 64 }).notNull().unique(),
  expires_at: timestamp({ withTimezone: true }).notNull(),
  consumed_at: timestamp({ withTimezone: true }),
  ...auditFields(),
}).enableRLS();

export const subscriptionPayments = pgTable("subscription_payment", {
  id: recordId(),
  vendor_id: integer().notNull().references(() => vendors.id),
  plan_id: integer().notNull().references(() => plans.id),
  reference: varchar({ length: 128 }).notNull().unique(),
  amount_minor: bigint({ mode: "number" }).notNull(),
  payment_status: text({ enum: ["paid", "unpaid"] }).default("paid").notNull(),
  currency_code: varchar({ length: 3 }),
  currency_exponent: integer(),
  recorded_at: timestamp({ withTimezone: true }).notNull(),
  expires_at: timestamp({ withTimezone: true }).notNull(),
  ...auditFields(),
}, (t) => [
  check("subscription_payments_amount_check", sql`${t.amount_minor} >= 0`),
  check("subscription_payments_state_check", sql`${t.payment_status} in ('paid', 'unpaid')`),
]).enableRLS();

export const platformSessions = pgTable("platform_session", {
  id: recordId(),
  admin_uuid: uuid().notNull().references(() => platformAdmins.uuid, { onDelete: "cascade" }),
  token_hash: varchar({ length: 64 }).notNull().unique(),
  expires_at: timestamp({ withTimezone: true }).notNull(),
  revoked_at: timestamp({ withTimezone: true }),
  ...auditFields(),
  refresh_token_hash: varchar({ length: 64 }).unique(),
  refresh_expires_at: timestamp({ withTimezone: true }),
  mfa_verified_at: timestamp({ withTimezone: true }),
}, (t) => [index("platform_sessions_expires_idx").on(t.expires_at)]).enableRLS();

export const platformJobs = pgTable("platform_job", {
  id: recordId(),
  vendor_id: integer().references(() => vendors.id, { onDelete: "cascade" }),
  key: text().notNull().unique(),
  kind: text({ enum: ["provision", "activation", "notice", "purge"] }).notNull(),
  status: text({ enum: ["queued", "running", "done", "failed", "cancelled"] }).default("queued").notNull(),
  attempts: integer().default(0).notNull(),
  run_after: timestamp({ withTimezone: true }).defaultNow().notNull(),
  lease: uuid(),
  lease_until: timestamp({ withTimezone: true }),
  payload: jsonb().$type<{ notice?: string; token?: string; expiresAt?: string; fingerprint?: string }>().default({}).notNull(),
  failure: text(),
  ...auditFields(),
}, (t) => [index("platform_jobs_due_idx").on(t.status, t.run_after)]).enableRLS();

export const platformAuditEvents = pgTable("platform_audit_event", {
  id: recordId(),
  vendor_uuid: uuid(),
  action: text().notNull(),
  actor_uuid: uuid(),
  detail: jsonb().$type<Record<string, string | number | boolean | null>>().default({}).notNull(),
  ...auditFields(),
}, (t) => [index("platform_audit_vendor_idx").on(t.vendor_uuid, t.created_time)]).enableRLS();

export const platformHealth = pgTable("platform_health", {
  key: text().primaryKey(),
  metrics: jsonb().$type<{ orderCount?: number; heldReceipts?: number; days?: { day: string; count: number }[] }>().default({}).notNull(),
  measured_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
}).enableRLS();

export const vendorDeletionRequests = pgTable("vendor_deletion_request", {
  id: recordId(),
  vendor_id: integer().notNull().references(() => vendors.id, { onDelete: "cascade" }),
  reason: text().notNull(),
  resolved_at: timestamp({ withTimezone: true }),
  ...auditFields(),
}, (t) => [uniqueIndex("vendor_deletion_open_idx").on(t.vendor_id).where(sql`${t.resolved_at} is null`)]).enableRLS();

export const vendorLifecycleEvents = pgTable("vendor_lifecycle_event", {
  id: recordId(),
  vendor_id: integer().notNull().references(() => vendors.id),
  from_status: vendorStatus().notNull(),
  to_status: vendorStatus().notNull(),
  reason: text().notNull(),
  ...auditFields(),
}).enableRLS();

export const purgeReceipts = pgTable("purge_receipt", {
  id: recordId(),
  vendor_uuid: uuid().notNull().unique(),
  completed_at: timestamp({ withTimezone: true }).notNull(),
  ...auditFields(),
}).enableRLS();

export const vendorTemplates = pgTable("vendor_template", {
  id: recordId(),
  code: varchar({ length: 32 }).notNull(),
  version: integer().notNull(),
  defaults: jsonb().$type<Record<string, unknown>>().notNull(),
  is_active: boolean().default(true).notNull(),
  ...auditFields(),
}, (t) => [uniqueIndex("vendor_templates_code_version_key").on(t.code, t.version)]).enableRLS();
