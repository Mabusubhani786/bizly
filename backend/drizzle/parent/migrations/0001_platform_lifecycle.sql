ALTER TYPE "public"."vendor_status" ADD VALUE 'purged';--> statement-breakpoint
CREATE TABLE "owner_activations" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"owner_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "owner_activations_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "owner_activations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "owner_activations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "purge_receipts" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"vendor_uuid" uuid NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "purge_receipts_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "purge_receipts_vendor_uuid_unique" UNIQUE("vendor_uuid")
);
--> statement-breakpoint
ALTER TABLE "purge_receipts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "subscription_payments" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"vendor_id" integer NOT NULL,
	"plan_id" integer NOT NULL,
	"reference" varchar(128) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "subscription_payments_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "subscription_payments_reference_unique" UNIQUE("reference"),
	CONSTRAINT "subscription_payments_amount_check" CHECK ("subscription_payments"."amount_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "subscription_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vendor_lifecycle_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"vendor_id" integer NOT NULL,
	"from_status" "vendor_status" NOT NULL,
	"to_status" "vendor_status" NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "vendor_lifecycle_events_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "vendor_lifecycle_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vendor_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"code" varchar(32) NOT NULL,
	"version" integer NOT NULL,
	"defaults" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "vendor_templates_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "vendor_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "plan_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "purge_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "restore_status" "vendor_status";--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "purged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "owner_activations" ADD CONSTRAINT "owner_activations_owner_id_vendor_owners_uuid_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."vendor_owners"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_lifecycle_events" ADD CONSTRAINT "vendor_lifecycle_events_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_templates_code_version_key" ON "vendor_templates" USING btree ("code","version");