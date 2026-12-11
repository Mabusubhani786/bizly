CREATE TYPE "public"."vendor_database_status" AS ENUM('pending', 'provisioning', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."vendor_status" AS ENUM('pending', 'active', 'suspended', 'pending_deletion');--> statement-breakpoint
CREATE TABLE "plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"code" varchar(24) NOT NULL,
	"name" varchar(150) NOT NULL,
	"staff_limit" integer NOT NULL,
	"location_limit" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "plans_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "plans_code_unique" UNIQUE("code"),
	CONSTRAINT "plans_name_unique" UNIQUE("name"),
	CONSTRAINT "plans_staff_limit_check" CHECK ("plans"."staff_limit" >= 0),
	CONSTRAINT "plans_location_limit_check" CHECK ("plans"."location_limit" >= 1)
);
--> statement-breakpoint
ALTER TABLE "plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_admins" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"email" varchar(320) NOT NULL,
	"password_hash" text NOT NULL,
	"role_code" text DEFAULT 'SUPER_ADMIN' NOT NULL,
	CONSTRAINT "platform_admins_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "platform_admins_email_unique" UNIQUE("email"),
	CONSTRAINT "platform_admins_role_check" CHECK ("platform_admins"."role_code" = 'SUPER_ADMIN'),
	CONSTRAINT "platform_admins_normalized_email" CHECK ("platform_admins"."email" = lower(trim("platform_admins"."email")))
);
--> statement-breakpoint
ALTER TABLE "platform_admins" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vendor_owners" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"vendor_id" integer NOT NULL,
	"email" varchar(320) NOT NULL,
	"name" varchar(200) NOT NULL,
	"phone" varchar(32) NOT NULL,
	CONSTRAINT "vendor_owners_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "vendor_owners_vendor_id_unique" UNIQUE("vendor_id"),
	CONSTRAINT "vendor_owners_email_unique" UNIQUE("email"),
	CONSTRAINT "vendor_owners_normalized_email" CHECK ("vendor_owners"."email" = lower(trim("vendor_owners"."email")))
);
--> statement-breakpoint
ALTER TABLE "vendor_owners" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vendors" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"code" varchar(24) NOT NULL,
	"business_name" varchar(200) NOT NULL,
	"plan_id" integer NOT NULL,
	"country" varchar(2) NOT NULL,
	"timezone" varchar(64) NOT NULL,
	"currency_code" varchar(3) NOT NULL,
	"currency_exponent" integer NOT NULL,
	"status" "vendor_status" DEFAULT 'pending' NOT NULL,
	"database_name" varchar(63) NOT NULL,
	"runtime_role" varchar(63) NOT NULL,
	"database_status" "vendor_database_status" DEFAULT 'pending' NOT NULL,
	CONSTRAINT "vendors_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "vendors_code_unique" UNIQUE("code"),
	CONSTRAINT "vendors_database_name_unique" UNIQUE("database_name"),
	CONSTRAINT "vendors_runtime_role_unique" UNIQUE("runtime_role"),
	CONSTRAINT "vendors_database_name_check" CHECK ("vendors"."database_name" = 'bizly_vendor_' || replace("vendors"."uuid"::text, '-', '')),
	CONSTRAINT "vendors_runtime_role_check" CHECK ("vendors"."runtime_role" = 'bizly_app_' || "vendors"."code"),
	CONSTRAINT "vendors_code_check" CHECK ("vendors"."code" ~ '^[a-z][a-z0-9_]{2,23}$'),
	CONSTRAINT "vendors_currency_exponent_check" CHECK ("vendors"."currency_exponent" between 0 and 4)
);
--> statement-breakpoint
ALTER TABLE "vendors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_owners" ADD CONSTRAINT "vendor_owners_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;