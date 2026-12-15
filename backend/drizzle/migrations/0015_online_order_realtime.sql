ALTER TABLE "realtime_outbox" ALTER COLUMN "receipt_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ALTER COLUMN "status" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD COLUMN "order_id" uuid;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD CONSTRAINT "realtime_outbox_order_id_order_uuid_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("uuid") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "realtime_outbox" ADD CONSTRAINT "realtime_outbox_source_check" CHECK (("realtime_outbox"."receipt_id" is not null and "realtime_outbox"."status" is not null and "realtime_outbox"."order_id" is null) or
    ("realtime_outbox"."receipt_id" is null and "realtime_outbox"."status" is null and "realtime_outbox"."order_id" is not null));