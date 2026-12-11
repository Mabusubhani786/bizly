CREATE TYPE "public"."device_status" AS ENUM('pending', 'active', 'suspended', 'retired');--> statement-breakpoint
CREATE TYPE "public"."sync_receipt_kind" AS ENUM('sale', 'payment', 'complete', 'cancel', 'return', 'stock_movement', 'stock_count', 'cash_open', 'cash_movement', 'cash_close');--> statement-breakpoint
CREATE TYPE "public"."sync_receipt_status" AS ENUM('received', 'applied', 'needs_attention');--> statement-breakpoint
CREATE TABLE "cash_movements" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"receipt_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"delta_minor" bigint NOT NULL,
	"note" text,
	CONSTRAINT "cash_movements_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "cash_movements_receipt_id_unique" UNIQUE("receipt_id"),
	CONSTRAINT "cash_movements_delta_check" CHECK (("cash_movements"."kind" in ('in', 'sale') and "cash_movements"."delta_minor" > 0)
    or ("cash_movements"."kind" in ('out', 'refund') and "cash_movements"."delta_minor" < 0))
);
--> statement-breakpoint
ALTER TABLE "cash_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "cash_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"location_id" uuid NOT NULL,
	"drawer" varchar(64) NOT NULL,
	"reference" varchar(128) NOT NULL,
	"opened_by" uuid NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"opening_minor" bigint NOT NULL,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"counted_minor" bigint,
	"note" text,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" uuid,
	CONSTRAINT "cash_sessions_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "cash_sessions_reference_unique" UNIQUE("reference"),
	CONSTRAINT "cash_sessions_amounts_check" CHECK ("cash_sessions"."opening_minor" >= 0 and ("cash_sessions"."counted_minor" is null or "cash_sessions"."counted_minor" >= 0)),
	CONSTRAINT "cash_sessions_close_check" CHECK (("cash_sessions"."closed_at" is null and "cash_sessions"."counted_minor" is null and "cash_sessions"."closed_by" is null)
    or ("cash_sessions"."closed_at" >= "cash_sessions"."opened_at" and "cash_sessions"."counted_minor" is not null and "cash_sessions"."closed_by" is not null))
);
--> statement-breakpoint
ALTER TABLE "cash_sessions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "daily_sales" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"location_id" uuid NOT NULL,
	"day" date NOT NULL,
	"currency_code" varchar(3) NOT NULL,
	"order_type" "order_type" NOT NULL,
	"sales_minor" bigint DEFAULT 0 NOT NULL,
	"sales_count" integer DEFAULT 0 NOT NULL,
	"reversed_minor" bigint DEFAULT 0 NOT NULL,
	"last_applied_at" timestamp with time zone NOT NULL,
	CONSTRAINT "daily_sales_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "daily_sales" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "device_users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"device_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"offline_until" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "device_users_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "device_users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "devices" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"location_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"status" "device_status" DEFAULT 'pending' NOT NULL,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"snapshot_id" uuid,
	"ready_at" timestamp with time zone,
	"last_received_at" timestamp with time zone,
	"last_resolved_sequence" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "devices_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "devices_ready_requires_snapshot" CHECK ("devices"."ready_at" is null or ("devices"."snapshot_id" is not null and "devices"."approved_at" is not null)),
	CONSTRAINT "devices_active_requires_approval" CHECK ("devices"."status" <> 'active' or ("devices"."approved_at" is not null and "devices"."approved_by" is not null))
);
--> statement-breakpoint
ALTER TABLE "devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"actor_id" uuid NOT NULL,
	"entity" text NOT NULL,
	"filename" varchar(255) NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "import_batches_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "import_batches_entity_check" CHECK ("import_batches"."entity" in ('categories', 'products', 'menus', 'inventory')),
	CONSTRAINT "import_batches_status_check" CHECK ("import_batches"."status" in ('pending', 'processing', 'completed', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "import_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "import_rows" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"batch_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"natural_key" text,
	"target_id" uuid,
	"error" text,
	CONSTRAINT "import_rows_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "import_rows_number_check" CHECK ("import_rows"."row_number" > 0)
);
--> statement-breakpoint
ALTER TABLE "import_rows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "locations" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"business_id" uuid NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(200) NOT NULL,
	"address" text,
	"phone" text,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "locations_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "locations_code_unique" UNIQUE("code"),
	CONSTRAINT "locations_active_default" CHECK (not "locations"."is_default" or "locations"."is_active")
);
--> statement-breakpoint
ALTER TABLE "locations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "menu_publications" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"menu_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"items" jsonb NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "menu_publications_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "menu_publications_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "menu_publications_items_check" CHECK (jsonb_typeof("menu_publications"."items") = 'array')
);
--> statement-breakpoint
ALTER TABLE "menu_publications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notification_outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"recipient_id" uuid NOT NULL,
	"event_key" varchar(200) NOT NULL,
	"channel" text NOT NULL,
	"payload" jsonb NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"deliver_after" timestamp with time zone DEFAULT now() NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "notification_outbox_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "notification_outbox_channel_check" CHECK ("notification_outbox"."channel" in ('in_app', 'email') and "notification_outbox"."attempts" >= 0)
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"receipt_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"method" varchar(100) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"change_minor" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "payment_records_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "payment_records_receipt_id_unique" UNIQUE("receipt_id"),
	CONSTRAINT "payment_records_amounts_check" CHECK ("payment_records"."amount_minor" > 0 and "payment_records"."change_minor" >= 0 and "payment_records"."change_minor" < "payment_records"."amount_minor")
);
--> statement-breakpoint
ALTER TABLE "payment_records" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "receipt_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"receipt_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	CONSTRAINT "receipt_orders_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "receipt_orders_receipt_id_unique" UNIQUE("receipt_id"),
	CONSTRAINT "receipt_orders_order_id_unique" UNIQUE("order_id")
);
--> statement-breakpoint
ALTER TABLE "receipt_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reconciliation_exceptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"kind" text NOT NULL,
	"receipt_id" uuid,
	"dedupe_key" text NOT NULL,
	"detail" jsonb NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"resolution" text,
	CONSTRAINT "reconciliation_exceptions_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "reconciliation_exceptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "order_reversals" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"receipt_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"reason" text NOT NULL,
	"refund_due_minor" bigint NOT NULL,
	"refund_settled_at" timestamp with time zone,
	"items" jsonb NOT NULL,
	CONSTRAINT "order_reversals_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "order_reversals_receipt_id_unique" UNIQUE("receipt_id"),
	CONSTRAINT "order_reversals_kind_check" CHECK ("order_reversals"."kind" in ('cancel', 'return') and "order_reversals"."refund_due_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "order_reversals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_balances" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"location_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "stock_balances_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "stock_balances" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"location_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"receipt_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"delta" integer,
	"counted" integer,
	CONSTRAINT "stock_movements_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "stock_movements_value_check" CHECK (
    (("stock_movements"."delta" is not null and "stock_movements"."delta" <> 0 and "stock_movements"."counted" is null) or
    ("stock_movements"."delta" is null and "stock_movements"."counted" is not null and "stock_movements"."counted" >= 0))
  )
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "sync_receipts" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"reference" varchar(128) NOT NULL,
	"device_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"kind" "sync_receipt_kind" NOT NULL,
	"payload" jsonb NOT NULL,
	"content_hash" varchar(64) NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"status" "sync_receipt_status" DEFAULT 'received' NOT NULL,
	"failure_reason" text,
	"applied_at" timestamp with time zone,
	CONSTRAINT "sync_receipts_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "sync_receipts_reference_unique" UNIQUE("reference"),
	CONSTRAINT "sync_receipts_sequence_check" CHECK ("sync_receipts"."sequence" > 0 and "sync_receipts"."version" > 0),
	CONSTRAINT "sync_receipts_payload_check" CHECK (jsonb_typeof("sync_receipts"."payload") = 'object'),
	CONSTRAINT "sync_receipts_applied_check" CHECK (("sync_receipts"."status" = 'applied') = ("sync_receipts"."applied_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "sync_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "workspace_snapshots" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"location_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "workspace_snapshots_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "workspace_snapshots_version_check" CHECK ("workspace_snapshots"."version" > 0 and jsonb_typeof("workspace_snapshots"."payload") = 'object')
);
--> statement-breakpoint
ALTER TABLE "workspace_snapshots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_receipt_id_sync_receipts_uuid_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."sync_receipts"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_movements" ADD CONSTRAINT "cash_movements_session_id_cash_sessions_uuid_fk" FOREIGN KEY ("session_id") REFERENCES "public"."cash_sessions"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_location_id_locations_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_opened_by_users_uuid_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_closed_by_users_uuid_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_reviewed_by_users_uuid_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "daily_sales" ADD CONSTRAINT "daily_sales_location_id_locations_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_users" ADD CONSTRAINT "device_users_device_id_devices_uuid_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_users" ADD CONSTRAINT "device_users_user_id_users_uuid_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_location_id_locations_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_approved_by_users_uuid_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_snapshot_id_workspace_snapshots_uuid_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."workspace_snapshots"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_actor_id_users_uuid_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_batch_id_import_batches_uuid_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batches"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_business_id_business_uuid_fk" FOREIGN KEY ("business_id") REFERENCES "public"."business"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_publications" ADD CONSTRAINT "menu_publications_menu_id_menus_uuid_fk" FOREIGN KEY ("menu_id") REFERENCES "public"."menus"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_recipient_id_users_uuid_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_receipt_id_sync_receipts_uuid_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."sync_receipts"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_order_id_orders_uuid_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_orders" ADD CONSTRAINT "receipt_orders_receipt_id_sync_receipts_uuid_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."sync_receipts"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_orders" ADD CONSTRAINT "receipt_orders_order_id_orders_uuid_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_exceptions" ADD CONSTRAINT "reconciliation_exceptions_receipt_id_sync_receipts_uuid_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."sync_receipts"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_exceptions" ADD CONSTRAINT "reconciliation_exceptions_resolved_by_users_uuid_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_reversals" ADD CONSTRAINT "order_reversals_receipt_id_sync_receipts_uuid_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."sync_receipts"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_reversals" ADD CONSTRAINT "order_reversals_order_id_orders_uuid_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_location_id_locations_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_product_id_products_uuid_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_location_id_locations_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_products_uuid_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_receipt_id_sync_receipts_uuid_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."sync_receipts"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_device_id_devices_uuid_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_id_users_uuid_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_receipts" ADD CONSTRAINT "sync_receipts_device_id_devices_uuid_fk" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_receipts" ADD CONSTRAINT "sync_receipts_user_id_users_uuid_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_receipts" ADD CONSTRAINT "sync_receipts_location_id_locations_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_snapshots" ADD CONSTRAINT "workspace_snapshots_location_id_locations_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_movements_session_idx" ON "cash_movements" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cash_sessions_open_drawer_key" ON "cash_sessions" USING btree ("location_id","drawer") WHERE "cash_sessions"."closed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "daily_sales_grain_key" ON "daily_sales" USING btree ("location_id","day","currency_code","order_type");--> statement-breakpoint
CREATE INDEX "daily_sales_period_idx" ON "daily_sales" USING btree ("day","location_id");--> statement-breakpoint
CREATE UNIQUE INDEX "device_users_membership_key" ON "device_users" USING btree ("device_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "import_rows_batch_number_key" ON "import_rows" USING btree ("batch_id","row_number");--> statement-breakpoint
CREATE UNIQUE INDEX "locations_one_default" ON "locations" USING btree ("business_id") WHERE "locations"."is_default";--> statement-breakpoint
CREATE UNIQUE INDEX "menu_publications_one_active" ON "menu_publications" USING btree ("menu_id") WHERE "menu_publications"."revoked_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_outbox_delivery_key" ON "notification_outbox" USING btree ("event_key","recipient_id","channel");--> statement-breakpoint
CREATE INDEX "notification_outbox_pending_idx" ON "notification_outbox" USING btree ("deliver_after") WHERE "notification_outbox"."delivered_at" is null;--> statement-breakpoint
CREATE INDEX "payment_records_order_idx" ON "payment_records" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "receipt_orders_order_id_idx" ON "receipt_orders" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_open_exception_key" ON "reconciliation_exceptions" USING btree ("dedupe_key") WHERE "reconciliation_exceptions"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "reconciliation_receipt_idx" ON "reconciliation_exceptions" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "order_reversals_order_idx" ON "order_reversals" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "order_reversals_one_cancellation" ON "order_reversals" USING btree ("order_id") WHERE "order_reversals"."kind" = 'cancel';--> statement-breakpoint
CREATE UNIQUE INDEX "stock_balances_location_product_key" ON "stock_balances" USING btree ("location_id","product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_movements_receipt_product_key" ON "stock_movements" USING btree ("receipt_id","product_id");--> statement-breakpoint
CREATE INDEX "stock_movements_history_idx" ON "stock_movements" USING btree ("location_id","product_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sync_receipts_device_sequence_key" ON "sync_receipts" USING btree ("device_id","sequence");--> statement-breakpoint
CREATE INDEX "sync_receipts_queue_idx" ON "sync_receipts" USING btree ("status","id");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_snapshots_location_version_key" ON "workspace_snapshots" USING btree ("location_id","version");
--> statement-breakpoint
-- Preserve the existing embedded location identifiers in the normalized directory.
INSERT INTO public.locations (uuid, business_id, code, name, address, phone, is_default, is_active, created_by)
SELECT (entry->>'id')::uuid, business.uuid, entry->>'code', entry->>'name', entry->>'address', entry->>'phone',
       coalesce((entry->>'is_default')::boolean, false) and coalesce((entry->>'is_active')::boolean, true),
       coalesce((entry->>'is_active')::boolean, true) and not coalesce((entry->>'is_deleted')::boolean, false),
       business.created_by
FROM public.business AS business
CROSS JOIN LATERAL jsonb_array_elements(business.locations) AS source(entry)
WHERE entry->>'id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  AND length(entry->>'code') BETWEEN 1 AND 32 AND length(entry->>'name') BETWEEN 1 AND 200
  AND not coalesce((entry->>'is_deleted')::boolean, false)
ON CONFLICT DO NOTHING;
