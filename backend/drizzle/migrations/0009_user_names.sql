ALTER TABLE "user" ADD COLUMN "user_name" text DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_user_name_unique" UNIQUE("user_name");