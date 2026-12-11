ALTER TYPE "public"."sync_receipt_kind" ADD VALUE 'settlement';--> statement-breakpoint
CREATE TABLE "realtime_outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"receipt_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"status" "sync_receipt_status" NOT NULL,
	"published_at" timestamp with time zone,
	"created_time" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_time" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text DEFAULT 'system' NOT NULL,
	"updated_by" text DEFAULT 'system' NOT NULL,
	"uuid" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "realtime_outbox_uuid_unique" UNIQUE("uuid")
);
--> statement-breakpoint
ALTER TABLE "realtime_outbox" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "notification_outbox_pending_idx";--> statement-breakpoint
ALTER TABLE "payment_record" ALTER COLUMN "method" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "order" ADD COLUMN "receipt_code" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD COLUMN "last_error_code" varchar(100);--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD CONSTRAINT "realtime_outbox_receipt_id_sync_receipt_uuid_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."sync_receipt"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD CONSTRAINT "realtime_outbox_location_id_location_uuid_fk" FOREIGN KEY ("location_id") REFERENCES "public"."location"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "realtime_outbox_receipt_status_key" ON "realtime_outbox" USING btree ("receipt_id","status");--> statement-breakpoint
CREATE INDEX "realtime_outbox_pending_idx" ON "realtime_outbox" USING btree ("id") WHERE "realtime_outbox"."published_at" is null;--> statement-breakpoint
CREATE INDEX "notification_outbox_pending_idx" ON "notification_outbox" USING btree ("deliver_after") WHERE "notification_outbox"."delivered_at" is null and "notification_outbox"."failed_at" is null;--> statement-breakpoint
ALTER TABLE "business" DROP COLUMN "payment_methods";--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_receipt_code_unique" UNIQUE("receipt_code");--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_terminal_check" CHECK ("notification_outbox"."delivered_at" is null or "notification_outbox"."failed_at" is null);