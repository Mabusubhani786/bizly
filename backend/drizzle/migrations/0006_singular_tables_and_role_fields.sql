ALTER TABLE public."users" RENAME TO "user";--> statement-breakpoint
ALTER TABLE public."user_auth_tokens" RENAME TO "user_auth_token";--> statement-breakpoint
ALTER TABLE public."categories" RENAME TO "category";--> statement-breakpoint
ALTER TABLE public."products" RENAME TO "product";--> statement-breakpoint
ALTER TABLE public."menus" RENAME TO "menu";--> statement-breakpoint
ALTER TABLE public."pricing_rules" RENAME TO "pricing_rule";--> statement-breakpoint
ALTER TABLE public."orders" RENAME TO "order";--> statement-breakpoint
ALTER TABLE public."audit_events" RENAME TO "audit_event";--> statement-breakpoint
ALTER TABLE public."notifications" RENAME TO "notification";--> statement-breakpoint
ALTER TABLE public."counters" RENAME TO "counter";--> statement-breakpoint
ALTER TABLE public."locations" RENAME TO "location";--> statement-breakpoint
ALTER TABLE public."workspace_snapshots" RENAME TO "workspace_snapshot";--> statement-breakpoint
ALTER TABLE public."devices" RENAME TO "device";--> statement-breakpoint
ALTER TABLE public."device_users" RENAME TO "device_user";--> statement-breakpoint
ALTER TABLE public."sync_receipts" RENAME TO "sync_receipt";--> statement-breakpoint
ALTER TABLE public."reconciliation_exceptions" RENAME TO "reconciliation_exception";--> statement-breakpoint
ALTER TABLE public."stock_movements" RENAME TO "stock_movement";--> statement-breakpoint
ALTER TABLE public."stock_balances" RENAME TO "stock_balance";--> statement-breakpoint
ALTER TABLE public."receipt_orders" RENAME TO "receipt_order";--> statement-breakpoint
ALTER TABLE public."cash_sessions" RENAME TO "cash_session";--> statement-breakpoint
ALTER TABLE public."payment_records" RENAME TO "payment_record";--> statement-breakpoint
ALTER TABLE public."order_reversals" RENAME TO "order_reversal";--> statement-breakpoint
ALTER TABLE public."cash_movements" RENAME TO "cash_movement";--> statement-breakpoint
ALTER TABLE public."daily_sales" RENAME TO "daily_sale";--> statement-breakpoint
ALTER TABLE public."import_batches" RENAME TO "import_batch";--> statement-breakpoint
ALTER TABLE public."import_rows" RENAME TO "import_row";--> statement-breakpoint
ALTER TABLE public."menu_publications" RENAME TO "menu_publication";--> statement-breakpoint
ALTER TABLE public."audit_event" RENAME CONSTRAINT "audit_events_uuid_unique" TO "audit_event_uuid_unique";--> statement-breakpoint
ALTER TABLE public."category" RENAME CONSTRAINT "categories_uuid_unique" TO "category_uuid_unique";--> statement-breakpoint
ALTER TABLE public."counter" RENAME CONSTRAINT "counters_uuid_unique" TO "counter_uuid_unique";--> statement-breakpoint
ALTER TABLE public."counter" RENAME CONSTRAINT "counters_counter_key_unique" TO "counter_counter_key_unique";--> statement-breakpoint
ALTER TABLE public."menu" RENAME CONSTRAINT "menus_uuid_unique" TO "menu_uuid_unique";--> statement-breakpoint
ALTER TABLE public."menu" RENAME CONSTRAINT "menus_public_token_unique" TO "menu_public_token_unique";--> statement-breakpoint
ALTER TABLE public."notification" RENAME CONSTRAINT "notifications_uuid_unique" TO "notification_uuid_unique";--> statement-breakpoint
ALTER TABLE public."notification" RENAME CONSTRAINT "notifications_user_id_users_uuid_fk" TO "notification_user_id_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."order" RENAME CONSTRAINT "orders_uuid_unique" TO "order_uuid_unique";--> statement-breakpoint
ALTER TABLE public."order" RENAME CONSTRAINT "orders_order_number_unique" TO "order_order_number_unique";--> statement-breakpoint
ALTER TABLE public."order" RENAME CONSTRAINT "orders_bill_code_unique" TO "order_bill_code_unique";--> statement-breakpoint
ALTER TABLE public."order" RENAME CONSTRAINT "orders_idempotency_key_unique" TO "order_idempotency_key_unique";--> statement-breakpoint
ALTER TABLE public."pricing_rule" RENAME CONSTRAINT "pricing_rules_uuid_unique" TO "pricing_rule_uuid_unique";--> statement-breakpoint
ALTER TABLE public."product" RENAME CONSTRAINT "products_uuid_unique" TO "product_uuid_unique";--> statement-breakpoint
ALTER TABLE public."stock_ledger" RENAME CONSTRAINT "stock_ledger_order_id_orders_uuid_fk" TO "stock_ledger_order_id_order_uuid_fk";--> statement-breakpoint
ALTER TABLE public."user_auth_token" RENAME CONSTRAINT "user_auth_tokens_uuid_unique" TO "user_auth_token_uuid_unique";--> statement-breakpoint
ALTER TABLE public."user_auth_token" RENAME CONSTRAINT "user_auth_tokens_refresh_token_hash_unique" TO "user_auth_token_refresh_token_hash_unique";--> statement-breakpoint
ALTER TABLE public."user_auth_token" RENAME CONSTRAINT "user_auth_tokens_user_id_users_uuid_fk" TO "user_auth_token_user_id_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."user" RENAME CONSTRAINT "users_uuid_unique" TO "user_uuid_unique";--> statement-breakpoint
ALTER TABLE public."user" RENAME CONSTRAINT "users_email_unique" TO "user_email_unique";--> statement-breakpoint
ALTER TABLE public."cash_movement" RENAME CONSTRAINT "cash_movements_uuid_unique" TO "cash_movement_uuid_unique";--> statement-breakpoint
ALTER TABLE public."cash_movement" RENAME CONSTRAINT "cash_movements_receipt_id_unique" TO "cash_movement_receipt_id_unique";--> statement-breakpoint
ALTER TABLE public."cash_movement" RENAME CONSTRAINT "cash_movements_receipt_id_sync_receipts_uuid_fk" TO "cash_movement_receipt_id_sync_receipt_uuid_fk";--> statement-breakpoint
ALTER TABLE public."cash_movement" RENAME CONSTRAINT "cash_movements_session_id_cash_sessions_uuid_fk" TO "cash_movement_session_id_cash_session_uuid_fk";--> statement-breakpoint
ALTER TABLE public."cash_session" RENAME CONSTRAINT "cash_sessions_uuid_unique" TO "cash_session_uuid_unique";--> statement-breakpoint
ALTER TABLE public."cash_session" RENAME CONSTRAINT "cash_sessions_reference_unique" TO "cash_session_reference_unique";--> statement-breakpoint
ALTER TABLE public."cash_session" RENAME CONSTRAINT "cash_sessions_location_id_locations_uuid_fk" TO "cash_session_location_id_location_uuid_fk";--> statement-breakpoint
ALTER TABLE public."cash_session" RENAME CONSTRAINT "cash_sessions_opened_by_users_uuid_fk" TO "cash_session_opened_by_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."cash_session" RENAME CONSTRAINT "cash_sessions_closed_by_users_uuid_fk" TO "cash_session_closed_by_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."cash_session" RENAME CONSTRAINT "cash_sessions_reviewed_by_users_uuid_fk" TO "cash_session_reviewed_by_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."daily_sale" RENAME CONSTRAINT "daily_sales_uuid_unique" TO "daily_sale_uuid_unique";--> statement-breakpoint
ALTER TABLE public."daily_sale" RENAME CONSTRAINT "daily_sales_location_id_locations_uuid_fk" TO "daily_sale_location_id_location_uuid_fk";--> statement-breakpoint
ALTER TABLE public."device_user" RENAME CONSTRAINT "device_users_uuid_unique" TO "device_user_uuid_unique";--> statement-breakpoint
ALTER TABLE public."device_user" RENAME CONSTRAINT "device_users_device_id_devices_uuid_fk" TO "device_user_device_id_device_uuid_fk";--> statement-breakpoint
ALTER TABLE public."device_user" RENAME CONSTRAINT "device_users_user_id_users_uuid_fk" TO "device_user_user_id_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."device" RENAME CONSTRAINT "devices_uuid_unique" TO "device_uuid_unique";--> statement-breakpoint
ALTER TABLE public."device" RENAME CONSTRAINT "devices_location_id_locations_uuid_fk" TO "device_location_id_location_uuid_fk";--> statement-breakpoint
ALTER TABLE public."device" RENAME CONSTRAINT "devices_approved_by_users_uuid_fk" TO "device_approved_by_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."device" RENAME CONSTRAINT "devices_snapshot_id_workspace_snapshots_uuid_fk" TO "device_snapshot_id_workspace_snapshot_uuid_fk";--> statement-breakpoint
ALTER TABLE public."import_batch" RENAME CONSTRAINT "import_batches_uuid_unique" TO "import_batch_uuid_unique";--> statement-breakpoint
ALTER TABLE public."import_batch" RENAME CONSTRAINT "import_batches_actor_id_users_uuid_fk" TO "import_batch_actor_id_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."import_row" RENAME CONSTRAINT "import_rows_uuid_unique" TO "import_row_uuid_unique";--> statement-breakpoint
ALTER TABLE public."import_row" RENAME CONSTRAINT "import_rows_batch_id_import_batches_uuid_fk" TO "import_row_batch_id_import_batch_uuid_fk";--> statement-breakpoint
ALTER TABLE public."location" RENAME CONSTRAINT "locations_uuid_unique" TO "location_uuid_unique";--> statement-breakpoint
ALTER TABLE public."location" RENAME CONSTRAINT "locations_code_unique" TO "location_code_unique";--> statement-breakpoint
ALTER TABLE public."location" RENAME CONSTRAINT "locations_business_id_business_uuid_fk" TO "location_business_id_business_uuid_fk";--> statement-breakpoint
ALTER TABLE public."menu_publication" RENAME CONSTRAINT "menu_publications_uuid_unique" TO "menu_publication_uuid_unique";--> statement-breakpoint
ALTER TABLE public."menu_publication" RENAME CONSTRAINT "menu_publications_token_hash_unique" TO "menu_publication_token_hash_unique";--> statement-breakpoint
ALTER TABLE public."menu_publication" RENAME CONSTRAINT "menu_publications_menu_id_menus_uuid_fk" TO "menu_publication_menu_id_menu_uuid_fk";--> statement-breakpoint
ALTER TABLE public."notification_outbox" RENAME CONSTRAINT "notification_outbox_recipient_id_users_uuid_fk" TO "notification_outbox_recipient_id_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."payment_record" RENAME CONSTRAINT "payment_records_uuid_unique" TO "payment_record_uuid_unique";--> statement-breakpoint
ALTER TABLE public."payment_record" RENAME CONSTRAINT "payment_records_receipt_id_unique" TO "payment_record_receipt_id_unique";--> statement-breakpoint
ALTER TABLE public."payment_record" RENAME CONSTRAINT "payment_records_receipt_id_sync_receipts_uuid_fk" TO "payment_record_receipt_id_sync_receipt_uuid_fk";--> statement-breakpoint
ALTER TABLE public."payment_record" RENAME CONSTRAINT "payment_records_order_id_orders_uuid_fk" TO "payment_record_order_id_order_uuid_fk";--> statement-breakpoint
ALTER TABLE public."receipt_order" RENAME CONSTRAINT "receipt_orders_uuid_unique" TO "receipt_order_uuid_unique";--> statement-breakpoint
ALTER TABLE public."receipt_order" RENAME CONSTRAINT "receipt_orders_receipt_id_unique" TO "receipt_order_receipt_id_unique";--> statement-breakpoint
ALTER TABLE public."receipt_order" RENAME CONSTRAINT "receipt_orders_order_id_unique" TO "receipt_order_order_id_unique";--> statement-breakpoint
ALTER TABLE public."receipt_order" RENAME CONSTRAINT "receipt_orders_receipt_id_sync_receipts_uuid_fk" TO "receipt_order_receipt_id_sync_receipt_uuid_fk";--> statement-breakpoint
ALTER TABLE public."receipt_order" RENAME CONSTRAINT "receipt_orders_order_id_orders_uuid_fk" TO "receipt_order_order_id_order_uuid_fk";--> statement-breakpoint
ALTER TABLE public."reconciliation_exception" RENAME CONSTRAINT "reconciliation_exceptions_uuid_unique" TO "reconciliation_exception_uuid_unique";--> statement-breakpoint
ALTER TABLE public."reconciliation_exception" RENAME CONSTRAINT "reconciliation_exceptions_receipt_id_sync_receipts_uuid_fk" TO "reconciliation_exception_receipt_id_sync_receipt_uuid_fk";--> statement-breakpoint
ALTER TABLE public."reconciliation_exception" RENAME CONSTRAINT "reconciliation_exceptions_resolved_by_users_uuid_fk" TO "reconciliation_exception_resolved_by_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."order_reversal" RENAME CONSTRAINT "order_reversals_uuid_unique" TO "order_reversal_uuid_unique";--> statement-breakpoint
ALTER TABLE public."order_reversal" RENAME CONSTRAINT "order_reversals_receipt_id_unique" TO "order_reversal_receipt_id_unique";--> statement-breakpoint
ALTER TABLE public."order_reversal" RENAME CONSTRAINT "order_reversals_receipt_id_sync_receipts_uuid_fk" TO "order_reversal_receipt_id_sync_receipt_uuid_fk";--> statement-breakpoint
ALTER TABLE public."order_reversal" RENAME CONSTRAINT "order_reversals_order_id_orders_uuid_fk" TO "order_reversal_order_id_order_uuid_fk";--> statement-breakpoint
ALTER TABLE public."stock_balance" RENAME CONSTRAINT "stock_balances_uuid_unique" TO "stock_balance_uuid_unique";--> statement-breakpoint
ALTER TABLE public."stock_balance" RENAME CONSTRAINT "stock_balances_location_id_locations_uuid_fk" TO "stock_balance_location_id_location_uuid_fk";--> statement-breakpoint
ALTER TABLE public."stock_balance" RENAME CONSTRAINT "stock_balances_product_id_products_uuid_fk" TO "stock_balance_product_id_product_uuid_fk";--> statement-breakpoint
ALTER TABLE public."stock_movement" RENAME CONSTRAINT "stock_movements_uuid_unique" TO "stock_movement_uuid_unique";--> statement-breakpoint
ALTER TABLE public."stock_movement" RENAME CONSTRAINT "stock_movements_location_id_locations_uuid_fk" TO "stock_movement_location_id_location_uuid_fk";--> statement-breakpoint
ALTER TABLE public."stock_movement" RENAME CONSTRAINT "stock_movements_product_id_products_uuid_fk" TO "stock_movement_product_id_product_uuid_fk";--> statement-breakpoint
ALTER TABLE public."stock_movement" RENAME CONSTRAINT "stock_movements_receipt_id_sync_receipts_uuid_fk" TO "stock_movement_receipt_id_sync_receipt_uuid_fk";--> statement-breakpoint
ALTER TABLE public."stock_movement" RENAME CONSTRAINT "stock_movements_device_id_devices_uuid_fk" TO "stock_movement_device_id_device_uuid_fk";--> statement-breakpoint
ALTER TABLE public."stock_movement" RENAME CONSTRAINT "stock_movements_actor_id_users_uuid_fk" TO "stock_movement_actor_id_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."sync_receipt" RENAME CONSTRAINT "sync_receipts_uuid_unique" TO "sync_receipt_uuid_unique";--> statement-breakpoint
ALTER TABLE public."sync_receipt" RENAME CONSTRAINT "sync_receipts_reference_unique" TO "sync_receipt_reference_unique";--> statement-breakpoint
ALTER TABLE public."sync_receipt" RENAME CONSTRAINT "sync_receipts_device_id_devices_uuid_fk" TO "sync_receipt_device_id_device_uuid_fk";--> statement-breakpoint
ALTER TABLE public."sync_receipt" RENAME CONSTRAINT "sync_receipts_user_id_users_uuid_fk" TO "sync_receipt_user_id_user_uuid_fk";--> statement-breakpoint
ALTER TABLE public."sync_receipt" RENAME CONSTRAINT "sync_receipts_location_id_locations_uuid_fk" TO "sync_receipt_location_id_location_uuid_fk";--> statement-breakpoint
ALTER TABLE public."workspace_snapshot" RENAME CONSTRAINT "workspace_snapshots_uuid_unique" TO "workspace_snapshot_uuid_unique";--> statement-breakpoint
ALTER TABLE public."workspace_snapshot" RENAME CONSTRAINT "workspace_snapshots_location_id_locations_uuid_fk" TO "workspace_snapshot_location_id_location_uuid_fk";--> statement-breakpoint
DO $$
DECLARE
  table_name text;
  sequence_id regclass;
  primary_key_name name;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['user', 'user_auth_token', 'category', 'product', 'menu', 'pricing_rule', 'order', 'audit_event', 'notification', 'counter', 'location', 'workspace_snapshot', 'device', 'device_user', 'sync_receipt', 'reconciliation_exception', 'stock_movement', 'stock_balance', 'receipt_order', 'cash_session', 'payment_record', 'order_reversal', 'cash_movement', 'daily_sale', 'import_batch', 'import_row', 'menu_publication']
  LOOP
    sequence_id := pg_get_serial_sequence(format('public.%I', table_name), 'id')::regclass;
    IF sequence_id IS NOT NULL AND
       (SELECT relname FROM pg_class WHERE oid = sequence_id) <> table_name || '_id_seq' THEN
      EXECUTE format('ALTER SEQUENCE %s RENAME TO %I', sequence_id, table_name || '_id_seq');
    END IF;
    SELECT conname INTO primary_key_name FROM pg_constraint
      WHERE conrelid = format('public.%I', table_name)::regclass AND contype = 'p';
    IF primary_key_name IS NOT NULL AND primary_key_name <> table_name || '_pkey' THEN
      EXECUTE format('ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I',
                     table_name, primary_key_name, table_name || '_pkey');
    END IF;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE public."user" ADD COLUMN "role_id" integer GENERATED ALWAYS AS (case "role_code" when 'SUPER_ADMIN' then 1 when 'VENDOR_OWNER' then 2 when 'VENDOR_STAFF' then 3 end) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE public."user" ADD COLUMN "role_name" text GENERATED ALWAYS AS (case "role_code" when 'SUPER_ADMIN' then 'Super Admin' when 'VENDOR_OWNER' then 'Vendor Owner' when 'VENDOR_STAFF' then 'Vendor Staff' end) STORED NOT NULL;
