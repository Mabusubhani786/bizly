import { sql } from "drizzle-orm";
import {
  bigint, boolean, check, date, index, integer, jsonb, pgEnum, pgTable,
  text, timestamp, uniqueIndex, uuid, varchar,
} from "drizzle-orm/pg-core";
import { recordFields } from "./record-fields.ts";
import { business, menus, orders, orderType, products, users } from "./schema.ts";

const time = () => timestamp({ withTimezone: true });
const amount = () => bigint({ mode: "number" });

export const deviceStatus = pgEnum("device_status", ["pending", "active", "suspended", "retired"]);
export const receiptStatus = pgEnum("sync_receipt_status", ["received", "applied", "needs_attention"]);
export const receiptKind = pgEnum("sync_receipt_kind", [
  "sale", "payment", "complete", "cancel", "return", "stock_movement", "stock_count",
  "cash_open", "cash_movement", "cash_close",
]);

export const locations = pgTable("locations", {
  ...recordFields(),
  business_id: uuid().notNull().references(() => business.uuid),
  code: varchar({ length: 32 }).notNull().unique(),
  name: varchar({ length: 200 }).notNull(),
  address: text(),
  phone: text(),
  is_default: boolean().default(false).notNull(),
  is_active: boolean().default(true).notNull(),
}, (t) => [
  uniqueIndex("locations_one_default").on(t.business_id).where(sql`${t.is_default}`),
  check("locations_active_default", sql`not ${t.is_default} or ${t.is_active}`),
]).enableRLS();

export const workspaceSnapshots = pgTable("workspace_snapshots", {
  ...recordFields(),
  location_id: uuid().notNull().references(() => locations.uuid),
  version: integer().notNull(),
  // Historical data for offline setup. The snapshot producer supplies an allowlisted document.
  payload: jsonb().$type<Record<string, unknown>>().notNull(),
}, (t) => [
  uniqueIndex("workspace_snapshots_location_version_key").on(t.location_id, t.version),
  check("workspace_snapshots_version_check", sql`${t.version} > 0 and jsonb_typeof(${t.payload}) = 'object'`),
]).enableRLS();

export const devices = pgTable("devices", {
  ...recordFields(),
  location_id: uuid().notNull().references(() => locations.uuid),
  name: varchar({ length: 200 }).notNull(),
  status: deviceStatus().default("pending").notNull(),
  approved_by: uuid().references(() => users.uuid),
  approved_at: time(),
  snapshot_id: uuid().references(() => workspaceSnapshots.uuid),
  ready_at: time(),
  last_received_at: time(),
  last_resolved_sequence: integer().default(0).notNull(),
}, (t) => [
  check("devices_ready_requires_snapshot", sql`${t.ready_at} is null or (${t.snapshot_id} is not null and ${t.approved_at} is not null)`),
  check("devices_active_requires_approval", sql`${t.status} <> 'active' or (${t.approved_at} is not null and ${t.approved_by} is not null)`),
]).enableRLS();

export const deviceUsers = pgTable("device_users", {
  ...recordFields(),
  device_id: uuid().notNull().references(() => devices.uuid),
  user_id: uuid().notNull().references(() => users.uuid),
  offline_until: time().notNull(),
  revoked_at: time(),
}, (t) => [uniqueIndex("device_users_membership_key").on(t.device_id, t.user_id)]).enableRLS();

export const syncReceipts = pgTable("sync_receipts", {
  ...recordFields(),
  reference: varchar({ length: 128 }).notNull().unique(),
  device_id: uuid().notNull().references(() => devices.uuid),
  user_id: uuid().notNull().references(() => users.uuid),
  location_id: uuid().notNull().references(() => locations.uuid),
  sequence: integer().notNull(),
  version: integer().default(1).notNull(),
  kind: receiptKind().notNull(),
  payload: jsonb().$type<Record<string, unknown>>().notNull(),
  content_hash: varchar({ length: 64 }).notNull(),
  occurred_at: time().notNull(),
  status: receiptStatus().default("received").notNull(),
  failure_reason: text(),
  applied_at: time(),
}, (t) => [
  uniqueIndex("sync_receipts_device_sequence_key").on(t.device_id, t.sequence),
  index("sync_receipts_queue_idx").on(t.status, t.id),
  check("sync_receipts_sequence_check", sql`${t.sequence} > 0 and ${t.version} > 0`),
  check("sync_receipts_payload_check", sql`jsonb_typeof(${t.payload}) = 'object'`),
  check("sync_receipts_applied_check", sql`(${t.status} = 'applied') = (${t.applied_at} is not null)`),
]).enableRLS();

export const reconciliationExceptions = pgTable("reconciliation_exceptions", {
  ...recordFields(),
  kind: text().notNull(),
  receipt_id: uuid().references(() => syncReceipts.uuid),
  dedupe_key: text().notNull(),
  detail: jsonb().$type<Record<string, unknown>>().notNull(),
  resolved_at: time(),
  resolved_by: uuid().references(() => users.uuid),
  resolution: text(),
}, (t) => [
  uniqueIndex("reconciliation_open_exception_key").on(t.dedupe_key).where(sql`${t.resolved_at} is null`),
  index("reconciliation_receipt_idx").on(t.receipt_id),
]).enableRLS();

export const stockMovements = pgTable("stock_movements", {
  ...recordFields(),
  location_id: uuid().notNull().references(() => locations.uuid),
  product_id: uuid().notNull().references(() => products.uuid),
  receipt_id: uuid().notNull().references(() => syncReceipts.uuid),
  device_id: uuid().notNull().references(() => devices.uuid),
  actor_id: uuid().notNull().references(() => users.uuid),
  reason: text().notNull(),
  occurred_at: time().notNull(),
  delta: integer(),
  counted: integer(),
}, (t) => [
  uniqueIndex("stock_movements_receipt_product_key").on(t.receipt_id, t.product_id),
  index("stock_movements_history_idx").on(t.location_id, t.product_id, t.occurred_at),
  check("stock_movements_value_check", sql`
    ((${t.delta} is not null and ${t.delta} <> 0 and ${t.counted} is null) or
    (${t.delta} is null and ${t.counted} is not null and ${t.counted} >= 0))
  `),
]).enableRLS();

export const stockBalances = pgTable("stock_balances", {
  ...recordFields(),
  location_id: uuid().notNull().references(() => locations.uuid),
  product_id: uuid().notNull().references(() => products.uuid),
  quantity: integer().default(0).notNull(),
}, (t) => [uniqueIndex("stock_balances_location_product_key").on(t.location_id, t.product_id)]).enableRLS();

export const receiptOrders = pgTable("receipt_orders", {
  ...recordFields(),
  receipt_id: uuid().notNull().unique().references(() => syncReceipts.uuid),
  order_id: uuid().notNull().unique().references(() => orders.uuid),
}, (t) => [index("receipt_orders_order_id_idx").on(t.order_id)]).enableRLS();

export const cashSessions = pgTable("cash_sessions", {
  ...recordFields(),
  location_id: uuid().notNull().references(() => locations.uuid),
  drawer: varchar({ length: 64 }).notNull(),
  reference: varchar({ length: 128 }).notNull().unique(),
  opened_by: uuid().notNull().references(() => users.uuid),
  opened_at: time().notNull(),
  opening_minor: amount().notNull(),
  closed_by: uuid().references(() => users.uuid),
  closed_at: time(),
  counted_minor: amount(),
  note: text(),
  reviewed_at: time(),
  reviewed_by: uuid().references(() => users.uuid),
}, (t) => [
  uniqueIndex("cash_sessions_open_drawer_key").on(t.location_id, t.drawer).where(sql`${t.closed_at} is null`),
  check("cash_sessions_amounts_check", sql`${t.opening_minor} >= 0 and (${t.counted_minor} is null or ${t.counted_minor} >= 0)`),
  check("cash_sessions_close_check", sql`(${t.closed_at} is null and ${t.counted_minor} is null and ${t.closed_by} is null)
    or (${t.closed_at} >= ${t.opened_at} and ${t.counted_minor} is not null and ${t.closed_by} is not null)`),
]).enableRLS();

export const paymentRecords = pgTable("payment_records", {
  ...recordFields(),
  receipt_id: uuid().notNull().unique().references(() => syncReceipts.uuid),
  order_id: uuid().notNull().references(() => orders.uuid),
  method: varchar({ length: 100 }).notNull(),
  amount_minor: amount().notNull(),
  change_minor: amount().default(0).notNull(),
}, (t) => [
  index("payment_records_order_idx").on(t.order_id),
  check("payment_records_amounts_check", sql`${t.amount_minor} > 0 and ${t.change_minor} >= 0 and ${t.change_minor} < ${t.amount_minor}`),
]).enableRLS();

export const reversals = pgTable("order_reversals", {
  ...recordFields(),
  receipt_id: uuid().notNull().unique().references(() => syncReceipts.uuid),
  order_id: uuid().notNull().references(() => orders.uuid),
  kind: text({ enum: ["cancel", "return"] }).notNull(),
  reason: text().notNull(),
  refund_due_minor: amount().notNull(),
  refund_settled_at: time(),
  items: jsonb().$type<{ line_id: string; quantity: number; restock: boolean }[]>().notNull(),
}, (t) => [
  index("order_reversals_order_idx").on(t.order_id),
  uniqueIndex("order_reversals_one_cancellation").on(t.order_id).where(sql`${t.kind} = 'cancel'`),
  check("order_reversals_kind_check", sql`${t.kind} in ('cancel', 'return') and ${t.refund_due_minor} >= 0`),
]).enableRLS();

export const cashMovements = pgTable("cash_movements", {
  ...recordFields(),
  receipt_id: uuid().notNull().unique().references(() => syncReceipts.uuid),
  session_id: uuid().notNull().references(() => cashSessions.uuid),
  kind: text({ enum: ["in", "out", "sale", "refund"] }).notNull(),
  delta_minor: amount().notNull(),
  note: text(),
}, (t) => [
  index("cash_movements_session_idx").on(t.session_id),
  check("cash_movements_delta_check", sql`(${t.kind} in ('in', 'sale') and ${t.delta_minor} > 0)
    or (${t.kind} in ('out', 'refund') and ${t.delta_minor} < 0)`),
]).enableRLS();

export const dailySales = pgTable("daily_sales", {
  ...recordFields(),
  location_id: uuid().notNull().references(() => locations.uuid),
  day: date().notNull(),
  currency_code: varchar({ length: 3 }).notNull(),
  order_type: orderType().notNull(),
  sales_minor: amount().default(0).notNull(),
  sales_count: integer().default(0).notNull(),
  reversed_minor: amount().default(0).notNull(),
  last_applied_at: time().notNull(),
}, (t) => [
  uniqueIndex("daily_sales_grain_key").on(t.location_id, t.day, t.currency_code, t.order_type),
  index("daily_sales_period_idx").on(t.day, t.location_id),
]).enableRLS();

export const notificationOutbox = pgTable("notification_outbox", {
  ...recordFields(),
  recipient_id: uuid().notNull().references(() => users.uuid),
  event_key: varchar({ length: 200 }).notNull(),
  channel: text({ enum: ["in_app", "email"] }).notNull(),
  payload: jsonb().$type<Record<string, unknown>>().notNull(),
  attempts: integer().default(0).notNull(),
  deliver_after: time().defaultNow().notNull(),
  delivered_at: time(),
}, (t) => [
  uniqueIndex("notification_outbox_delivery_key").on(t.event_key, t.recipient_id, t.channel),
  index("notification_outbox_pending_idx").on(t.deliver_after).where(sql`${t.delivered_at} is null`),
  check("notification_outbox_channel_check", sql`${t.channel} in ('in_app', 'email') and ${t.attempts} >= 0`),
]).enableRLS();

export const importBatches = pgTable("import_batches", {
  ...recordFields(),
  actor_id: uuid().notNull().references(() => users.uuid),
  entity: text({ enum: ["categories", "products", "menus", "inventory"] }).notNull(),
  filename: varchar({ length: 255 }).notNull(),
  status: text().default("pending").notNull(),
  content_hash: varchar({ length: 64 }).notNull(),
  finished_at: time(),
}, (t) => [
  check("import_batches_entity_check", sql`${t.entity} in ('categories', 'products', 'menus', 'inventory')`),
  check("import_batches_status_check", sql`${t.status} in ('pending', 'processing', 'completed', 'rejected')`),
]).enableRLS();

export const importRows = pgTable("import_rows", {
  ...recordFields(),
  batch_id: uuid().notNull().references(() => importBatches.uuid),
  row_number: integer().notNull(),
  natural_key: text(),
  target_id: uuid(),
  error: text(),
}, (t) => [
  uniqueIndex("import_rows_batch_number_key").on(t.batch_id, t.row_number),
  check("import_rows_number_check", sql`${t.row_number} > 0`),
]).enableRLS();

export const menuPublications = pgTable("menu_publications", {
  ...recordFields(),
  menu_id: uuid().notNull().references(() => menus.uuid),
  token_hash: varchar({ length: 64 }).notNull().unique(),
  // Publish a projection of name, description, price and image, independent of live catalog fields.
  items: jsonb().$type<{ name: string; description: string | null; price_minor: number; image_url: string | null }[]>().notNull(),
  revoked_at: time(),
}, (t) => [
  uniqueIndex("menu_publications_one_active").on(t.menu_id).where(sql`${t.revoked_at} is null`),
  check("menu_publications_items_check", sql`jsonb_typeof(${t.items}) = 'array'`),
]).enableRLS();
