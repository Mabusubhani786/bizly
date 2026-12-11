ALTER TABLE public."users" RENAME TO "user";--> statement-breakpoint
ALTER TABLE public."plans" RENAME TO "plan";--> statement-breakpoint
ALTER TABLE public."vendors" RENAME TO "vendor";--> statement-breakpoint
ALTER TABLE public."vendor_database_credentials" RENAME TO "vendor_database_credential";--> statement-breakpoint
ALTER TABLE public."vendor_owners" RENAME TO "vendor_owner";--> statement-breakpoint
ALTER TABLE public."vendor_sites" RENAME TO "vendor_site";--> statement-breakpoint
ALTER TABLE public."owner_activations" RENAME TO "owner_activation";--> statement-breakpoint
ALTER TABLE public."subscription_payments" RENAME TO "subscription_payment";--> statement-breakpoint
ALTER TABLE public."vendor_lifecycle_events" RENAME TO "vendor_lifecycle_event";--> statement-breakpoint
ALTER TABLE public."purge_receipts" RENAME TO "purge_receipt";--> statement-breakpoint
ALTER TABLE public."vendor_templates" RENAME TO "vendor_template";--> statement-breakpoint
ALTER TABLE public."owner_activation" RENAME CONSTRAINT "owner_activations_uuid_unique" TO "owner_activation_uuid_unique";--> statement-breakpoint
ALTER TABLE public."owner_activation" RENAME CONSTRAINT "owner_activations_token_hash_unique" TO "owner_activation_token_hash_unique";--> statement-breakpoint
ALTER TABLE public."owner_activation" RENAME CONSTRAINT "owner_activations_owner_id_vendor_owners_uuid_fk" TO "owner_activation_owner_id_vendor_owner_uuid_fk";--> statement-breakpoint
ALTER TABLE public."plan" RENAME CONSTRAINT "plans_uuid_unique" TO "plan_uuid_unique";--> statement-breakpoint
ALTER TABLE public."plan" RENAME CONSTRAINT "plans_code_unique" TO "plan_code_unique";--> statement-breakpoint
ALTER TABLE public."plan" RENAME CONSTRAINT "plans_name_unique" TO "plan_name_unique";--> statement-breakpoint
ALTER TABLE public."user" RENAME CONSTRAINT "users_uuid_unique" TO "user_uuid_unique";--> statement-breakpoint
ALTER TABLE public."user" RENAME CONSTRAINT "users_email_unique" TO "user_email_unique";--> statement-breakpoint
ALTER TABLE public."user" RENAME CONSTRAINT "users_role_code_unique" TO "user_role_code_unique";--> statement-breakpoint
ALTER TABLE public."purge_receipt" RENAME CONSTRAINT "purge_receipts_uuid_unique" TO "purge_receipt_uuid_unique";--> statement-breakpoint
ALTER TABLE public."purge_receipt" RENAME CONSTRAINT "purge_receipts_vendor_uuid_unique" TO "purge_receipt_vendor_uuid_unique";--> statement-breakpoint
ALTER TABLE public."subscription_payment" RENAME CONSTRAINT "subscription_payments_uuid_unique" TO "subscription_payment_uuid_unique";--> statement-breakpoint
ALTER TABLE public."subscription_payment" RENAME CONSTRAINT "subscription_payments_reference_unique" TO "subscription_payment_reference_unique";--> statement-breakpoint
ALTER TABLE public."subscription_payment" RENAME CONSTRAINT "subscription_payments_vendor_id_vendors_id_fk" TO "subscription_payment_vendor_id_vendor_id_fk";--> statement-breakpoint
ALTER TABLE public."subscription_payment" RENAME CONSTRAINT "subscription_payments_plan_id_plans_id_fk" TO "subscription_payment_plan_id_plan_id_fk";--> statement-breakpoint
ALTER TABLE public."vendor_database_credential" RENAME CONSTRAINT "vendor_database_credentials_uuid_unique" TO "vendor_database_credential_uuid_unique";--> statement-breakpoint
ALTER TABLE public."vendor_database_credential" RENAME CONSTRAINT "vendor_database_credentials_vendor_id_unique" TO "vendor_database_credential_vendor_id_unique";--> statement-breakpoint
ALTER TABLE public."vendor_database_credential" RENAME CONSTRAINT "vendor_database_credentials_vendor_id_vendors_id_fk" TO "vendor_database_credential_vendor_id_vendor_id_fk";--> statement-breakpoint
ALTER TABLE public."vendor_lifecycle_event" RENAME CONSTRAINT "vendor_lifecycle_events_uuid_unique" TO "vendor_lifecycle_event_uuid_unique";--> statement-breakpoint
ALTER TABLE public."vendor_lifecycle_event" RENAME CONSTRAINT "vendor_lifecycle_events_vendor_id_vendors_id_fk" TO "vendor_lifecycle_event_vendor_id_vendor_id_fk";--> statement-breakpoint
ALTER TABLE public."vendor_owner" RENAME CONSTRAINT "vendor_owners_uuid_unique" TO "vendor_owner_uuid_unique";--> statement-breakpoint
ALTER TABLE public."vendor_owner" RENAME CONSTRAINT "vendor_owners_vendor_id_unique" TO "vendor_owner_vendor_id_unique";--> statement-breakpoint
ALTER TABLE public."vendor_owner" RENAME CONSTRAINT "vendor_owners_email_unique" TO "vendor_owner_email_unique";--> statement-breakpoint
ALTER TABLE public."vendor_owner" RENAME CONSTRAINT "vendor_owners_vendor_id_vendors_id_fk" TO "vendor_owner_vendor_id_vendor_id_fk";--> statement-breakpoint
ALTER TABLE public."vendor_site" RENAME CONSTRAINT "vendor_sites_uuid_unique" TO "vendor_site_uuid_unique";--> statement-breakpoint
ALTER TABLE public."vendor_site" RENAME CONSTRAINT "vendor_sites_vendor_id_vendor_owners_vendor_id_fk" TO "vendor_site_vendor_id_vendor_owner_vendor_id_fk";--> statement-breakpoint
ALTER TABLE public."vendor_template" RENAME CONSTRAINT "vendor_templates_uuid_unique" TO "vendor_template_uuid_unique";--> statement-breakpoint
ALTER TABLE public."vendor" RENAME CONSTRAINT "vendors_uuid_unique" TO "vendor_uuid_unique";--> statement-breakpoint
ALTER TABLE public."vendor" RENAME CONSTRAINT "vendors_runtime_role_unique" TO "vendor_runtime_role_unique";--> statement-breakpoint
ALTER TABLE public."vendor" RENAME CONSTRAINT "vendors_plan_id_plans_id_fk" TO "vendor_plan_id_plan_id_fk";--> statement-breakpoint
DO $$
DECLARE
  table_name text;
  sequence_id regclass;
  primary_key_name name;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['user', 'plan', 'vendor', 'vendor_database_credential', 'vendor_owner', 'vendor_site', 'owner_activation', 'subscription_payment', 'vendor_lifecycle_event', 'purge_receipt', 'vendor_template']
  LOOP
    sequence_id := pg_get_serial_sequence(format('public.%I', table_name), 'id')::regclass;
    IF sequence_id IS NOT NULL AND
       (SELECT relname FROM pg_class WHERE oid = sequence_id) <> table_name || '_id_seq' THEN
      EXECUTE format('ALTER SEQUENCE %s RENAME TO %I', sequence_id, table_name || '_id_seq');
    END IF;
    SELECT conname INTO primary_key_name FROM pg_constraint
      WHERE conrelid = format('public.%I', table_name)::regclass AND contype = 'p';
    IF primary_key_name IS NOT NULL AND primary_key_name <> table_name || '_pkey' THEN
      EXECUTE format('ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I',
                     table_name, primary_key_name, table_name || '_pkey');
    END IF;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE public."user" RENAME COLUMN "password_hash" TO "password";--> statement-breakpoint
CREATE TABLE "site" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" varchar(24) NOT NULL,
	"name" varchar(150) NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "site_code_unique" UNIQUE("code"),
	CONSTRAINT "site_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "site_platform_code_check" CHECK ("site"."code" = 'platform')
);--> statement-breakpoint
ALTER TABLE public."site" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO public."site" ("code", "name") VALUES ('platform', 'Bizly Platform');--> statement-breakpoint
ALTER TABLE public."user" ADD COLUMN "site_id" integer;--> statement-breakpoint
UPDATE public."user" SET "site_id" = (SELECT "id" FROM public."site" WHERE "code" = 'platform');--> statement-breakpoint
ALTER TABLE public."user" ALTER COLUMN "site_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE public."user" ADD CONSTRAINT "user_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES public."site" ("id");--> statement-breakpoint
ALTER TABLE public."user" ADD COLUMN "role_id" integer GENERATED ALWAYS AS (case "role_code" when 'SUPER_ADMIN' then 1 when 'VENDOR_OWNER' then 2 when 'VENDOR_STAFF' then 3 end) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE public."user" ADD COLUMN "role_name" text GENERATED ALWAYS AS (case "role_code" when 'SUPER_ADMIN' then 'Super Admin' when 'VENDOR_OWNER' then 'Vendor Owner' when 'VENDOR_STAFF' then 'Vendor Staff' end) STORED NOT NULL;
