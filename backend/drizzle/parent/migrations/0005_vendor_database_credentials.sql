CREATE TABLE "vendor_database_credentials" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"vendor_id" integer NOT NULL,
	"password_encrypted" text NOT NULL,
	CONSTRAINT "vendor_database_credentials_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "vendor_database_credentials_vendor_id_unique" UNIQUE("vendor_id")
);
--> statement-breakpoint
ALTER TABLE "vendor_database_credentials" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE "vendor_database_credentials" FROM PUBLIC;--> statement-breakpoint
ALTER TABLE "vendors" DROP CONSTRAINT "vendors_database_name_check";--> statement-breakpoint
ALTER TABLE "vendors" RENAME COLUMN "database_name" TO "vendor_name";--> statement-breakpoint
ALTER TABLE "vendor_database_credentials" ADD CONSTRAINT "vendor_database_credentials_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_database_name_check" CHECK ("vendors"."vendor_name" in (
    'bizly_vendor_' || "vendors"."organization_code",
    'bizly_vendor_' || replace("vendors"."uuid"::text, '-', '')
  ));
