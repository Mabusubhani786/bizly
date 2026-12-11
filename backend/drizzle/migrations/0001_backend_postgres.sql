CREATE TYPE "public"."order_status" AS ENUM('draft', 'confirmed', 'completed', 'cancelled', 'partially_returned', 'fully_returned');--> statement-breakpoint
CREATE TYPE "public"."order_type" AS ENUM('dine_in', 'take_away');--> statement-breakpoint
CREATE TYPE "public"."order_payment_status" AS ENUM('unpaid', 'partial', 'paid');--> statement-breakpoint
CREATE TYPE "public"."role_code" AS ENUM('SUPER_ADMIN', 'VENDOR_OWNER', 'VENDOR_STAFF');--> statement-breakpoint
CREATE TYPE "public"."pricing_rule_kind" AS ENUM('discount', 'tax', 'charge');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('invited', 'active', 'deactivated');--> statement-breakpoint
CREATE TYPE "public"."pricing_value_type" AS ENUM('percent', 'fixed');--> statement-breakpoint
CREATE TABLE "audit_events" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" jsonb NOT NULL,
	"action" text NOT NULL,
	"entity" jsonb NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"ip_address" varchar(45),
	"created_date" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "business" (
	"_id" text PRIMARY KEY DEFAULT 'business' NOT NULL,
	"name" varchar(200) DEFAULT 'Bizly' NOT NULL,
	"logo_url" text,
	"address" varchar(500),
	"phone" varchar(32),
	"email" varchar(320),
	"country" varchar(2) DEFAULT 'IN' NOT NULL,
	"timezone" varchar(64) DEFAULT 'Asia/Kolkata' NOT NULL,
	"currency_code" varchar(3) DEFAULT 'INR' NOT NULL,
	"currency_exponent" integer DEFAULT 2 NOT NULL,
	"tax_registration_number" varchar(64),
	"receipt_header" varchar(500),
	"receipt_footer" varchar(500),
	"week_starts_on" integer DEFAULT 1 NOT NULL,
	"negative_stock_policy" text DEFAULT 'block' NOT NULL,
	"return_window_days" integer DEFAULT 7 NOT NULL,
	"setup_completed" boolean DEFAULT false NOT NULL,
	"payment_methods" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"locations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_singleton_check" CHECK ("business"."_id" = 'business'),
	CONSTRAINT "business_currency_exponent_check" CHECK ("business"."currency_exponent" between 0 and 4),
	CONSTRAINT "business_week_starts_on_check" CHECK ("business"."week_starts_on" in (0, 1)),
	CONSTRAINT "business_return_window_check" CHECK ("business"."return_window_days" >= 0),
	CONSTRAINT "business_stock_policy_check" CHECK ("business"."negative_stock_policy" in ('block', 'allow'))
);
--> statement-breakpoint
ALTER TABLE "business" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "categories" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"description" varchar(500),
	"display_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_display_order_check" CHECK ("categories"."display_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "counters" (
	"_id" text PRIMARY KEY NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "counters" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "menus" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(150) NOT NULL,
	"description" varchar(500),
	"is_active" boolean DEFAULT true NOT NULL,
	"is_published" boolean DEFAULT false NOT NULL,
	"public_token" text,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menus_public_token_unique" UNIQUE("public_token")
);
--> statement-breakpoint
ALTER TABLE "menus" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "notifications" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"text" varchar(300) NOT NULL,
	"ref" jsonb,
	"read_at" timestamp with time zone,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "orders" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" text,
	"bill_code" text,
	"idempotency_key" varchar(128),
	"order_type" "order_type" NOT NULL,
	"status" "order_status" DEFAULT 'draft' NOT NULL,
	"payment_status" "order_payment_status" DEFAULT 'unpaid' NOT NULL,
	"location" jsonb NOT NULL,
	"created_by" jsonb NOT NULL,
	"menu" jsonb,
	"table_ref" varchar(32),
	"note" varchar(500),
	"customer_name" varchar(150),
	"customer_phone" varchar(32),
	"currency_code" varchar(3) NOT NULL,
	"currency_exponent" integer NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"discount" jsonb,
	"totals" jsonb,
	"payments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cancellation" jsonb,
	"returns" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"refund_pending" boolean DEFAULT false NOT NULL,
	"confirmed_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_order_number_unique" UNIQUE("order_number"),
	CONSTRAINT "orders_bill_code_unique" UNIQUE("bill_code"),
	CONSTRAINT "orders_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "orders_currency_exponent_check" CHECK ("orders"."currency_exponent" between 0 and 4)
);
--> statement-breakpoint
ALTER TABLE "orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "pricing_rules" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "pricing_rule_kind" NOT NULL,
	"name" varchar(150) NOT NULL,
	"value_type" "pricing_value_type" NOT NULL,
	"value" bigint NOT NULL,
	"scope" text DEFAULT 'order' NOT NULL,
	"applies_to" text DEFAULT 'all' NOT NULL,
	"targets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"order_types" "order_type"[] DEFAULT ARRAY['dine_in', 'take_away']::order_type[] NOT NULL,
	"is_inclusive" boolean DEFAULT false NOT NULL,
	"is_taxable" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_auto_apply" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pricing_rules_value_check" CHECK ("pricing_rules"."value" between 0 and 9007199254740991 and ("pricing_rules"."value_type" <> 'percent' or "pricing_rules"."value" <= 10000)),
	CONSTRAINT "pricing_rules_scope_check" CHECK ("pricing_rules"."scope" in ('order', 'item')),
	CONSTRAINT "pricing_rules_targets_check" CHECK ("pricing_rules"."applies_to" in ('all', 'categories', 'products'))
);
--> statement-breakpoint
ALTER TABLE "pricing_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "products" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" varchar(1000),
	"image_url" varchar(2048),
	"sku" varchar(64),
	"price_minor" bigint NOT NULL,
	"categories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"is_taxable" boolean DEFAULT true NOT NULL,
	"track_inventory" boolean DEFAULT false NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"low_stock_threshold" integer DEFAULT 0 NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_price_check" CHECK ("products"."price_minor" between 0 and 9007199254740991),
	CONSTRAINT "products_low_stock_check" CHECK ("products"."low_stock_threshold" >= 0)
);
--> statement-breakpoint
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stock_ledger" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product" jsonb NOT NULL,
	"delta" integer NOT NULL,
	"before" integer NOT NULL,
	"after" integer NOT NULL,
	"reason" text NOT NULL,
	"note" varchar(500),
	"order_id" uuid,
	"actor" jsonb NOT NULL,
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_ledger_balance_check" CHECK ("stock_ledger"."delta" <> 0 and "stock_ledger"."after" = "stock_ledger"."before" + "stock_ledger"."delta")
);
--> statement-breakpoint
ALTER TABLE "stock_ledger" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_auth_tokens" (
	"_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"refresh_token_hash" varchar(128) NOT NULL,
	"refresh_expires_at" timestamp with time zone NOT NULL,
	"is_revoked" boolean DEFAULT false NOT NULL,
	"revoked_at" timestamp with time zone,
	"rotated_at" timestamp with time zone,
	"device_info" varchar(500),
	"ip_address" varchar(45),
	"created_date" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_date" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_auth_tokens_refresh_token_hash_unique" UNIQUE("refresh_token_hash")
);
--> statement-breakpoint
ALTER TABLE "user_auth_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "_id" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "email" varchar(320);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "role_code" "role_code" DEFAULT 'VENDOR_STAFF' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "status" "user_status" DEFAULT 'invited' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "discount_limit_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "discount_max_minor" bigint;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "revenue_visible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "permissions" text[] DEFAULT ARRAY[]::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "locations" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "failed_login_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "one_time_token" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "created_date" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "updated_date" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users__id_unique" UNIQUE("_id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users__id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_order_id_orders__id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_auth_tokens" ADD CONSTRAINT "user_auth_tokens_user_id_users__id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_events_created_date_idx" ON "audit_events" USING btree ("created_date");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_live_name_key" ON "categories" USING btree ("name") WHERE not "categories"."is_deleted";--> statement-breakpoint
CREATE INDEX "categories_display_order_idx" ON "categories" USING btree ("display_order");--> statement-breakpoint
CREATE UNIQUE INDEX "menus_live_name_key" ON "menus" USING btree ("name") WHERE not "menus"."is_deleted";--> statement-breakpoint
CREATE INDEX "notifications_user_read_created_idx" ON "notifications" USING btree ("user_id","read_at","created_date");--> statement-breakpoint
CREATE INDEX "orders_status_confirmed_idx" ON "orders" USING btree ("status","confirmed_at");--> statement-breakpoint
CREATE INDEX "orders_location_confirmed_idx" ON "orders" USING btree (("location"->>'_id'),"confirmed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pricing_rules_live_kind_name_key" ON "pricing_rules" USING btree ("kind","name") WHERE not "pricing_rules"."is_deleted";--> statement-breakpoint
CREATE INDEX "pricing_rules_kind_active_idx" ON "pricing_rules" USING btree ("kind","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "products_live_sku_key" ON "products" USING btree ("sku") WHERE not "products"."is_deleted";--> statement-breakpoint
CREATE INDEX "products_name_idx" ON "products" USING btree ("name");--> statement-breakpoint
CREATE INDEX "stock_ledger_product_date_idx" ON "stock_ledger" USING btree (("product"->>'_id'),"created_date");--> statement-breakpoint
CREATE INDEX "stock_ledger_order_idx" ON "stock_ledger" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "user_auth_tokens_user_revoked_idx" ON "user_auth_tokens" USING btree ("user_id","is_revoked");--> statement-breakpoint
CREATE INDEX "user_auth_tokens_expiration_idx" ON "user_auth_tokens" USING btree ("refresh_expires_at");--> statement-breakpoint
CREATE INDEX "users_role_status_idx" ON "users" USING btree ("role_code","status");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_email_unique" UNIQUE("email");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_discount_limit_check" CHECK ("users"."discount_limit_bps" between 0 and 10000);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_discount_max_check" CHECK ("users"."discount_max_minor" >= 0);
