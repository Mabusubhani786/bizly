CREATE FUNCTION public.bizly_enqueue_receipt_realtime()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
  INSERT INTO public.realtime_outbox (receipt_id, location_id, status, created_by)
  VALUES (NEW.uuid, NEW.location_id, NEW.status, NEW.user_id::text)
  ON CONFLICT (receipt_id, status) DO NOTHING;

  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER bizly_receipt_realtime_insert
AFTER INSERT ON public.sync_receipt
FOR EACH ROW
EXECUTE FUNCTION public.bizly_enqueue_receipt_realtime();
--> statement-breakpoint
CREATE TRIGGER bizly_receipt_realtime_status
AFTER UPDATE OF status ON public.sync_receipt
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION public.bizly_enqueue_receipt_realtime();
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.bizly_enqueue_receipt_realtime() FROM PUBLIC;
