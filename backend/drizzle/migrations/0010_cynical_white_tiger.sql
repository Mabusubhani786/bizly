ALTER TABLE "business" ADD COLUMN "business_type" varchar(32);--> statement-breakpoint
ALTER TABLE "business" ADD COLUMN "business_type_label" varchar(100);--> statement-breakpoint
ALTER TABLE "business" ADD COLUMN "owner_image_url" text;--> statement-breakpoint
ALTER TABLE "business" ADD COLUMN "background_image_url" text;--> statement-breakpoint
ALTER TABLE "business" ADD COLUMN "profile_sync_token" uuid;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "avatar_url" text;