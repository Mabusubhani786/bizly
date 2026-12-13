ALTER TABLE "platform_session" ADD COLUMN "refresh_token_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "platform_session" ADD COLUMN "refresh_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "platform_session" ADD CONSTRAINT "platform_session_refresh_token_hash_unique" UNIQUE("refresh_token_hash");