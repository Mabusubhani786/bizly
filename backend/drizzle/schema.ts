import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text,
  timestamp, uniqueIndex, uuid, varchar,
} from "drizzle-orm/pg-core";
import { auditFields, recordId } from "./record-fields.ts";
import { roleFields } from "./role-fields.ts";
export { roles } from "./role-fields.ts";

export type NamedRef = { id: string | number; name: string };
type BusinessLocation = NamedRef & {
  code: string;
  address?: string;
  phone?: string;
  is_default: boolean;
  is_active: boolean;
  is_deleted: boolean;
};
export type OrderItem = {
  id: string;
  product_id: string | number;
  name: string;
  qty: number;
  unit_price_minor: number;
  discount_minor: number;
  tax_minor: number;
  total_minor: number;
  returned_qty: number;
  inventory?: { units_per_sale: number; source: "location" | "legacy" };
};
export type OrderDiscount = { type: "percent" | "fixed"; value: number };
type AppliedRule = {
  rule_id: string | null;
  kind: "discount" | "tax" | "charge";
  name: string;
  value_type: OrderDiscount["type"];
  value: number;
  is_inclusive: boolean;
  is_taxable?: boolean;
  amount_minor: number;
  rule_version: number;
};
type Totals = {
  subtotal_minor: number;
  discount_minor: number;
  taxable_base_minor: number;
  tax_minor: number;
  charge_minor: number;
  rounding_minor: number;
  grand_minor: number;
};
type Payment = {
  method: string; amount_minor: number; change_minor: number; reference?: string;
  is_pay_later: boolean; by: NamedRef; at: string;
};
type Cancellation = {
  reason_code: string; reason_note?: string; by: NamedRef; at: string;
  refund_due_minor: number; refund_settled_at?: string;
};
type ReturnEntry = {
  id: string; at: string; by: NamedRef; reason_note?: string;
  items: { item_id: string; name: string; qty: number; restock: boolean; refund_minor: number }[];
  refund_minor: number; refund_settled_at?: string;
};

export const paymentStatus = pgEnum("order_payment_status", ["unpaid", "partial", "paid"]);
export const PAYMENT_METHODS = ["Cash", "UPI", "Card"] as const;
export type PaymentMethod = typeof PAYMENT_METHODS[number];

const money = () => bigint({ mode: "number" });
export const orderType = pgEnum("order_type", ["dine_in", "take_away"]);
export const orderStatus = pgEnum("order_status", [
  "draft", "confirmed", "completed", "cancelled", "partially_returned", "fully_returned",
]);
export const ruleKind = pgEnum("pricing_rule_kind", ["discount", "tax", "charge"]);
export const valueType = pgEnum("pricing_value_type", ["percent", "fixed"]);
export const userStatus = pgEnum("user_status", ["invited", "active", "deactivated"]);
export const roleCode = pgEnum("role_code", ["SUPER_ADMIN", "VENDOR_OWNER", "VENDOR_STAFF"]);

export const users = pgTable("user", {
  id: recordId(),
  name: text("full_name"),
  user_name: text().default(sql`gen_random_uuid()::text`).notNull().unique(),
  phone: varchar("phone", { length: 256 }),
  email: varchar({ length: 320 }).unique(),
  avatar_url: text(),
  password: text(),
  role_code: roleCode().default("VENDOR_STAFF").notNull(),
  ...roleFields(),
  status: userStatus().default("invited").notNull(),
  must_change_password: boolean().default(true).notNull(),
  discount_limit_bps: integer().default(0).notNull(),
  discount_max_minor: money(),
  revenue_visible: boolean().default(false).notNull(),
  permissions: text().array().default(sql`ARRAY[]::text[]`).notNull(),
  locations: jsonb().$type<NamedRef[]>().default([]).notNull(),
  failed_login_count: integer().default(0).notNull(),
  locked_until: timestamp({ withTimezone: true }),
  one_time_token: jsonb().$type<{ purpose: string; hash: string; expires_at: string }>(),
  ...auditFields(),
}, (t) => [
  index("users_role_status_idx").on(t.role_code, t.status),
  check("users_discount_limit_check", sql`${t.discount_limit_bps} between 0 and 10000`),
  check("users_discount_max_check", sql`${t.discount_max_minor} >= 0`),
]).enableRLS();

export const userAuthTokens = pgTable("user_auth_token", {
  id: recordId(),
  user_id: uuid().notNull().references(() => users.uuid),
  refresh_token_hash: varchar({ length: 128 }).notNull().unique(),
  refresh_expires_at: timestamp({ withTimezone: true }).notNull(),
  is_revoked: boolean().default(false).notNull(),
  revoked_at: timestamp({ withTimezone: true }),
  rotated_at: timestamp({ withTimezone: true }),
  device_info: varchar({ length: 500 }),
  ip_address: varchar({ length: 45 }),
  ...auditFields(),
  last_activity_at: timestamp({ withTimezone: true }),
}, (t) => [
  index("user_auth_tokens_user_revoked_idx").on(t.user_id, t.is_revoked),
  index("user_auth_tokens_expiration_idx").on(t.refresh_expires_at),
]).enableRLS();

export const business = pgTable("business", {
  id: recordId(),
  business_key: text().default("business").notNull().unique(),
  organization_code: varchar({ length: 24 }).unique(),
  name: varchar({ length: 200 }).default("Bizly").notNull(),
  business_description: varchar({ length: 500 }),
  business_type: varchar({ length: 32 }),
  business_type_label: varchar({ length: 100 }),
  logo_url: text(),
  owner_image_url: text(),
  background_image_url: text(),
  profile_sync_token: uuid(),
  address: varchar({ length: 500 }),
  phone: varchar({ length: 32 }),
  email: varchar({ length: 320 }),
  country: varchar({ length: 2 }).default("IN").notNull(),
  timezone: varchar({ length: 64 }).default("Asia/Kolkata").notNull(),
  currency_code: varchar({ length: 3 }).default("INR").notNull(),
  currency_exponent: integer().default(2).notNull(),
  tax_registration_number: varchar({ length: 64 }),
  receipt_header: varchar({ length: 500 }),
  receipt_footer: varchar({ length: 500 }),
  week_starts_on: integer().default(1).notNull(),
  negative_stock_policy: text({ enum: ["block", "allow"] }).default("block").notNull(),
  return_window_days: integer().default(7).notNull(),
  setup_completed: boolean().default(false).notNull(),
  payment_methods: jsonb().$type<PaymentMethod[]>().default([...PAYMENT_METHODS]).notNull(),
  locations: jsonb().$type<BusinessLocation[]>().default([]).notNull(),
  ...auditFields(),
  setup_required: boolean().default(false).notNull(),
}, (t) => [
  check("business_singleton_check", sql`${t.business_key} = 'business'`),
  check("business_organization_code_check", sql`${t.organization_code} ~ '^[a-z][a-z0-9_]{2,23}$'`),
  check("business_currency_exponent_check", sql`${t.currency_exponent} between 0 and 4`),
  check("business_week_starts_on_check", sql`${t.week_starts_on} in (0, 1)`),
  check("business_return_window_check", sql`${t.return_window_days} >= 0`),
  check("business_stock_policy_check", sql`${t.negative_stock_policy} in ('block', 'allow')`),
]).enableRLS();

export const categories = pgTable("category", {
  id: recordId(),
  name: varchar({ length: 150 }).notNull(),
  description: varchar({ length: 500 }),
  display_order: integer().default(0).notNull(),
  is_active: boolean().default(true).notNull(),
  is_deleted: boolean().default(false).notNull(),
  ...auditFields(),
}, (t) => [
  uniqueIndex("categories_live_name_key").on(t.name).where(sql`not ${t.is_deleted}`),
  index("categories_display_order_idx").on(t.display_order),
  check("categories_display_order_check", sql`${t.display_order} >= 0`),
]).enableRLS();

export const products = pgTable("product", {
  id: recordId(),
  name: varchar({ length: 200 }).notNull(),
  description: varchar({ length: 1000 }),
  image_url: varchar({ length: 2048 }),
  sku: varchar({ length: 64 }),
  variant_name: varchar({ length: 80 }),
  stock_unit: text({ enum: ["unit", "piece", "portion", "gram", "millilitre"] }).default("unit").notNull(),
  units_per_sale: integer().default(1).notNull(),
  price_minor: money().notNull(),
  categories: jsonb().$type<NamedRef[]>().default([]).notNull(),
  is_available: boolean().default(true).notNull(),
  is_taxable: boolean().default(true).notNull(),
  track_inventory: boolean().default(false).notNull(),
  stock: integer().default(0).notNull(),
  low_stock_threshold: integer().default(0).notNull(),
  is_deleted: boolean().default(false).notNull(),
  ...auditFields(),
}, (t) => [
  uniqueIndex("products_live_sku_key").on(t.sku).where(sql`not ${t.is_deleted}`),
  index("products_name_idx").on(t.name),
  check("products_price_check", sql`${t.price_minor} between 0 and 9007199254740991`),
  check("products_low_stock_check", sql`${t.low_stock_threshold} >= 0`),
  check("product_stock_unit_check", sql`${t.stock_unit} in ('unit', 'piece', 'portion', 'gram', 'millilitre')`),
  check("product_units_per_sale_check", sql`${t.units_per_sale} between 1 and 1000000`),
]).enableRLS();

export const menus = pgTable("menu", {
  id: recordId(),
  name: varchar({ length: 150 }).notNull(),
  description: varchar({ length: 500 }),
  is_active: boolean().default(true).notNull(),
  is_published: boolean().default(false).notNull(),
  public_token: text().unique(),
  items: jsonb().$type<{ product_id: string | number; name: string; price_minor: number | null; display_order: number }[]>().default([]).notNull(),
  is_deleted: boolean().default(false).notNull(),
  ...auditFields(),
  schedule: jsonb().$type<{ days: number[]; start: string; end: string }>(),
}, (t) => [
  uniqueIndex("menus_live_name_key").on(t.name).where(sql`not ${t.is_deleted}`),
]).enableRLS();

export const pricingRules = pgTable("pricing_rule", {
  id: recordId(),
  kind: ruleKind().notNull(),
  name: varchar({ length: 150 }).notNull(),
  value_type: valueType().notNull(),
  value: money().notNull(),
  scope: text({ enum: ["order", "item"] }).default("order").notNull(),
  applies_to: text({ enum: ["all", "categories", "products"] }).default("all").notNull(),
  targets: jsonb().$type<(NamedRef & { kind: "category" | "product" })[]>().default([]).notNull(),
  order_types: orderType().array().default(sql`ARRAY['dine_in', 'take_away']::order_type[]`).notNull(),
  is_inclusive: boolean().default(false).notNull(),
  is_taxable: boolean().default(false).notNull(),
  is_active: boolean().default(true).notNull(),
  is_auto_apply: boolean().default(false).notNull(),
  version: integer().default(1).notNull(),
  is_deleted: boolean().default(false).notNull(),
  ...auditFields(),
}, (t) => [
  uniqueIndex("pricing_rules_live_kind_name_key").on(t.kind, t.name).where(sql`not ${t.is_deleted}`),
  index("pricing_rules_kind_active_idx").on(t.kind, t.is_active),
  check("pricing_rules_value_check", sql`${t.value} between 0 and 9007199254740991 and (${t.value_type} <> 'percent' or ${t.value} <= 10000)`),
  check("pricing_rules_scope_check", sql`${t.scope} in ('order', 'item')`),
  check("pricing_rules_targets_check", sql`${t.applies_to} in ('all', 'categories', 'products')`),
]).enableRLS();

export const orders = pgTable("order", {
  id: recordId(),
  order_number: text().unique(),
  bill_code: text().unique(),
  receipt_code: uuid().defaultRandom().notNull().unique(),
  idempotency_key: varchar({ length: 128 }).unique(),
  order_type: orderType().notNull(),
  status: orderStatus().default("draft").notNull(),
  payment_status: paymentStatus().default("unpaid").notNull(),
  location: jsonb().$type<NamedRef>().notNull(),
  creator: jsonb().$type<NamedRef>().notNull(),
  menu: jsonb().$type<NamedRef>(),
  table_ref: varchar({ length: 32 }),
  note: varchar({ length: 500 }),
  customer_name: varchar({ length: 150 }),
  customer_phone: varchar({ length: 32 }),
  currency_code: varchar({ length: 3 }).notNull(),
  currency_exponent: integer().notNull(),
  items: jsonb().$type<OrderItem[]>().default([]).notNull(),
  rules: jsonb().$type<AppliedRule[]>().default([]).notNull(),
  discount: jsonb().$type<OrderDiscount & { rule_id: string | null; limit_bps: number | null }>(),
  totals: jsonb().$type<Totals>(),
  payments: jsonb().$type<Payment[]>().default([]).notNull(),
  cancellation: jsonb().$type<Cancellation>(),
  returns: jsonb().$type<ReturnEntry[]>().default([]).notNull(),
  refund_pending: boolean().default(false).notNull(),
  confirmed_at: timestamp({ withTimezone: true }),
  completed_at: timestamp({ withTimezone: true }),
  ...auditFields(),
}, (t) => [
  index("orders_status_confirmed_idx").on(t.status, t.confirmed_at),
  index("orders_location_confirmed_idx").on(sql`(${t.location}->>'id')`, t.confirmed_at),
  check("orders_currency_exponent_check", sql`${t.currency_exponent} between 0 and 4`),
]).enableRLS();

export const stockLedger = pgTable("stock_ledger", {
  id: recordId(),
  product: jsonb().$type<NamedRef>().notNull(),
  delta: integer().notNull(),
  before: integer().notNull(),
  after: integer().notNull(),
  reason: text().notNull(),
  note: varchar({ length: 500 }),
  order_id: uuid().references(() => orders.uuid),
  actor: jsonb().$type<NamedRef>().notNull(),
  ...auditFields(),
}, (t) => [
  index("stock_ledger_product_date_idx").on(sql`(${t.product}->>'id')`, t.created_time),
  index("stock_ledger_order_idx").on(t.order_id),
  check("stock_ledger_balance_check", sql`${t.delta} <> 0 and ${t.after} = ${t.before} + ${t.delta}`),
]).enableRLS();

export const auditEvents = pgTable("audit_event", {
  id: recordId(),
  actor: jsonb().$type<NamedRef & { role: string }>().notNull(),
  action: text().notNull(),
  entity: jsonb().$type<{ type: string; id: string }>().notNull(),
  before: jsonb(),
  after: jsonb(),
  ip_address: varchar({ length: 45 }),
  ...auditFields(),
}, (t) => [index("audit_events_created_time_idx").on(t.created_time)]).enableRLS();

export const notifications = pgTable("notification", {
  id: recordId(),
  user_id: uuid().notNull().references(() => users.uuid),
  type: text().notNull(),
  text: varchar({ length: 300 }).notNull(),
  ref: jsonb().$type<{ kind: string; id: string }>(),
  read_at: timestamp({ withTimezone: true }),
  ...auditFields(),
}, (t) => [
  index("notifications_user_read_created_idx").on(t.user_id, t.read_at, t.created_time),
]).enableRLS();

export const counters = pgTable("counter", {
  id: recordId(),
  counter_key: text().notNull().unique(),
  seq: integer().default(0).notNull(),
  ...auditFields(),
}).enableRLS();
