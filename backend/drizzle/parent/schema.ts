import { sql } from "drizzle-orm";
import { bigint, boolean, check, integer, pgEnum, pgTable, jsonb, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { recordFields } from "../record-fields.ts";

export const vendorStatus = pgEnum("vendor_status", ["pending", "active", "suspended", "pending_deletion", "purged"]);
export const databaseStatus = pgEnum("vendor_database_status", ["pending", "provisioning", "ready", "failed"]);

export const platformAdmins = pgTable("users", {
  ...recordFields(),
  email: varchar({ length: 320 }).notNull().unique(),
  password_hash: text().notNull(),
  role_code: text({ enum: ["SUPER_ADMIN"] }).default("SUPER_ADMIN").notNull().unique(),
}, (t) => [
  check("platform_admins_role_check", sql`${t.role_code} = 'SUPER_ADMIN'`),
  check("platform_admins_normalized_email", sql`${t.email} = lower(trim(${t.email}))`),
]).enableRLS();

export const plans = pgTable("plans", {
  ...recordFields(),
  code: varchar({ length: 24 }).notNull().unique(),
  name: varchar({ length: 150 }).notNull().unique(),
  staff_limit: integer().notNull(),
  location_limit: integer().notNull(),
  is_active: boolean().default(true).notNull(),
}, (t) => [
  check("plans_staff_limit_check", sql`${t.staff_limit} >= 0`),
  check("plans_location_limit_check", sql`${t.location_limit} >= 1`),
]).enableRLS();

export type OrganizationDetails = {
  country: string;
  timezone: string;
  currency_code: string;
  currency_exponent: number;
  business_description?: string;
};

export const vendors = pgTable("vendors", {
  ...recordFields(),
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

export const vendorDatabaseCredentials = pgTable("vendor_database_credentials", {
  ...recordFields(),
  vendor_id: integer().notNull().unique().references(() => vendors.id),
  password_encrypted: text().notNull(),
}).enableRLS();

export const vendorOwners = pgTable("vendor_owners", {
  ...recordFields(),
  vendor_id: integer().notNull().unique().references(() => vendors.id),
  email: varchar({ length: 320 }).notNull().unique(),
  name: varchar({ length: 200 }).notNull(),
  phone: varchar({ length: 32 }).notNull(),
}, (t) => [
  check("vendor_owners_normalized_email", sql`${t.email} = lower(trim(${t.email}))`),
]).enableRLS();

export const vendorSites = pgTable("vendor_sites", {
  ...recordFields(),
  vendor_id: integer().notNull().references(() => vendorOwners.vendor_id),
  location_uuid: uuid().notNull(),
  code: varchar({ length: 32 }).notNull(),
  name: varchar({ length: 200 }).notNull(),
  is_default: boolean().notNull(),
  is_active: boolean().notNull(),
}, (t) => [
  uniqueIndex("vendor_sites_location_key").on(t.vendor_id, t.location_uuid),
]).enableRLS();

export const ownerActivations = pgTable("owner_activations", {
  ...recordFields(),
  owner_id: uuid().notNull().references(() => vendorOwners.uuid),
  token_hash: varchar({ length: 64 }).notNull().unique(),
  expires_at: timestamp({ withTimezone: true }).notNull(),
  consumed_at: timestamp({ withTimezone: true }),
}).enableRLS();

export const subscriptionPayments = pgTable("subscription_payments", {
  ...recordFields(),
  vendor_id: integer().notNull().references(() => vendors.id),
  plan_id: integer().notNull().references(() => plans.id),
  reference: varchar({ length: 128 }).notNull().unique(),
  amount_minor: bigint({ mode: "number" }).notNull(),
  recorded_at: timestamp({ withTimezone: true }).notNull(),
  expires_at: timestamp({ withTimezone: true }).notNull(),
}, (t) => [check("subscription_payments_amount_check", sql`${t.amount_minor} >= 0`)]).enableRLS();

export const vendorLifecycleEvents = pgTable("vendor_lifecycle_events", {
  ...recordFields(),
  vendor_id: integer().notNull().references(() => vendors.id),
  from_status: vendorStatus().notNull(),
  to_status: vendorStatus().notNull(),
  reason: text().notNull(),
}).enableRLS();

export const purgeReceipts = pgTable("purge_receipts", {
  ...recordFields(),
  vendor_uuid: uuid().notNull().unique(),
  completed_at: timestamp({ withTimezone: true }).notNull(),
}).enableRLS();

export const vendorTemplates = pgTable("vendor_templates", {
  ...recordFields(),
  code: varchar({ length: 32 }).notNull(),
  version: integer().notNull(),
  defaults: jsonb().$type<Record<string, unknown>>().notNull(),
  is_active: boolean().default(true).notNull(),
}, (t) => [uniqueIndex("vendor_templates_code_version_key").on(t.code, t.version)]).enableRLS();
