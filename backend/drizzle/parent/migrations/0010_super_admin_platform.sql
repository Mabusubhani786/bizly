CREATE TABLE "platform_audit_event" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendor_uuid" uuid,
	"action" text NOT NULL,
	"actor_uuid" uuid,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "platform_audit_event_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "platform_audit_event" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_health" (
	"key" text PRIMARY KEY NOT NULL,
	"metrics" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"measured_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_health" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_job" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendor_id" integer,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"run_after" timestamp with time zone DEFAULT now() NOT NULL,
	"lease" uuid,
	"lease_until" timestamp with time zone,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"failure" text,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "platform_job_key_unique" UNIQUE("key"),
	CONSTRAINT "platform_job_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "platform_job" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "platform_session" (
	"id" serial PRIMARY KEY NOT NULL,
	"admin_uuid" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "platform_session_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "platform_session_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "platform_session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vendor_deletion_request" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendor_id" integer NOT NULL,
	"reason" text NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "vendor_deletion_request_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "vendor_deletion_request" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "price_minor" bigint;--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "price_currency" varchar(3);--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "billing_period" text DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD COLUMN "payment_status" text DEFAULT 'paid' NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD COLUMN "currency_code" varchar(3);--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD COLUMN "currency_exponent" integer;--> statement-breakpoint
ALTER TABLE "platform_job" ADD CONSTRAINT "platform_job_vendor_id_vendor_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_session" ADD CONSTRAINT "platform_session_admin_uuid_user_uuid_fk" FOREIGN KEY ("admin_uuid") REFERENCES "public"."user"("uuid") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor_deletion_request" ADD CONSTRAINT "vendor_deletion_request_vendor_id_vendor_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendor"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "platform_audit_vendor_idx" ON "platform_audit_event" USING btree ("vendor_uuid","created_time");--> statement-breakpoint
CREATE INDEX "platform_jobs_due_idx" ON "platform_job" USING btree ("status","run_after");--> statement-breakpoint
CREATE INDEX "platform_sessions_expires_idx" ON "platform_session" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_deletion_open_idx" ON "vendor_deletion_request" USING btree ("vendor_id") WHERE "vendor_deletion_request"."resolved_at" is null;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plans_price_check" CHECK (("plan"."price_minor" is null and "plan"."price_currency" is null) or ("plan"."price_minor" >= 0 and "plan"."price_currency" ~ '^[A-Z]{3}$' and "plan"."price_minor" is not null and "plan"."price_currency" is not null));--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plans_billing_period_check" CHECK ("plan"."billing_period" in ('monthly', 'yearly'));--> statement-breakpoint
ALTER TABLE "subscription_payment" ADD CONSTRAINT "subscription_payments_state_check" CHECK ("subscription_payment"."payment_status" in ('paid', 'unpaid'));