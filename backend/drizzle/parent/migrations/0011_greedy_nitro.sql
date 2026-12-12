CREATE TABLE "images" (
	"id" serial PRIMARY KEY NOT NULL,
	"vendor_id" integer NOT NULL,
	"kind" text NOT NULL,
	"entity_uuid" uuid NOT NULL,
	"bucket" text NOT NULL,
	"object_path" text NOT NULL,
	"url" text NOT NULL,
	"content_type" text NOT NULL,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "images_uuid_unique" UNIQUE("uuid"),
	CONSTRAINT "images_kind_check" CHECK ("images"."kind" in ('logo', 'owner', 'background', 'staff', 'product'))
);
--> statement-breakpoint
ALTER TABLE "images" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_vendor_id_vendor_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "images_storage_key" ON "images" USING btree ("bucket","object_path");--> statement-breakpoint
CREATE INDEX "images_vendor_entity_idx" ON "images" USING btree ("vendor_id","kind","entity_uuid");