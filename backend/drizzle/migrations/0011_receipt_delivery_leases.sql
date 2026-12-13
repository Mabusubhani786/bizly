DROP INDEX "realtime_outbox_pending_idx";--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD COLUMN "available_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD COLUMN "failed_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "realtime_outbox_pending_idx" ON "realtime_outbox" USING btree ("available_at","id") WHERE "realtime_outbox"."published_at" is null and "realtime_outbox"."failed_at" is null;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD CONSTRAINT "realtime_outbox_delivery_check" CHECK ("realtime_outbox"."attempts" >= 0 and ("realtime_outbox"."published_at" is null or "realtime_outbox"."failed_at" is null));