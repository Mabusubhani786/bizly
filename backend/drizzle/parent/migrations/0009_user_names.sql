ALTER TABLE "user" ADD COLUMN "user_name" text DEFAULT 'super_admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_owner" ADD COLUMN "user_name" text DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_user_name_unique" UNIQUE("user_name");--> statement-breakpoint
ALTER TABLE "vendor_owner" ADD CONSTRAINT "vendor_owner_user_name_unique" UNIQUE("user_name");