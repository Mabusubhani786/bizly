CREATE TABLE "vendor_sites" (
	"id" serial PRIMARY KEY NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"vendor_id" integer NOT NULL,
	"location_uuid" uuid NOT NULL,
	"code" varchar(32) NOT NULL,
	"name" varchar(200) NOT NULL,
	"is_default" boolean NOT NULL,
	"is_active" boolean NOT NULL,
	CONSTRAINT "vendor_sites_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "vendor_sites" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_sites" ADD CONSTRAINT "vendor_sites_vendor_id_vendor_owners_vendor_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendor_owners"("vendor_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_sites_location_key" ON "vendor_sites" USING btree ("vendor_id","location_uuid");