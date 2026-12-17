ALTER TABLE "user" ADD COLUMN "passkey" jsonb;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "passkey_challenge" jsonb;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "passkey_bootstrap_digest" varchar(64);--> statement-breakpoint
ALTER TABLE "platform_session" ADD COLUMN "mfa_verified_at" timestamp with time zone;