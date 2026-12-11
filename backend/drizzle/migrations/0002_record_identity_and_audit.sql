-- Preserve existing UUIDs, serial user IDs, and business and counter keys.
ALTER TABLE public.stock_ledger DROP CONSTRAINT stock_ledger_order_id_orders__id_fk;
--> statement-breakpoint
ALTER TABLE public.users RENAME COLUMN "_id" TO uuid;
--> statement-breakpoint
ALTER TABLE public.users RENAME CONSTRAINT users__id_unique TO users_uuid_unique;
--> statement-breakpoint
ALTER TABLE public.notifications RENAME CONSTRAINT notifications_user_id_users__id_fk TO notifications_user_id_users_uuid_fk;
--> statement-breakpoint
ALTER TABLE public.user_auth_tokens RENAME CONSTRAINT user_auth_tokens_user_id_users__id_fk TO user_auth_tokens_user_id_users_uuid_fk;
--> statement-breakpoint
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'audit_events', 'categories', 'menus', 'notifications', 'orders',
    'pricing_rules', 'products', 'stock_ledger', 'user_auth_tokens'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I RENAME COLUMN "_id" TO uuid', table_name);
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', table_name, table_name || '_pkey');
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN id serial PRIMARY KEY', table_name);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I UNIQUE (uuid)', table_name, table_name || '_uuid_unique');
  END LOOP;
END;
$$;
--> statement-breakpoint
ALTER TABLE public.stock_ledger ADD CONSTRAINT stock_ledger_order_id_orders_uuid_fk FOREIGN KEY (order_id) REFERENCES public.orders(uuid);
--> statement-breakpoint
ALTER TABLE public.business RENAME COLUMN "_id" TO business_key;
--> statement-breakpoint
ALTER TABLE public.counters RENAME COLUMN "_id" TO counter_key;
--> statement-breakpoint
ALTER TABLE public.business
  DROP CONSTRAINT business_pkey,
  ADD COLUMN id serial PRIMARY KEY,
  ADD COLUMN uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  ADD CONSTRAINT business_uuid_unique UNIQUE (uuid),
  ADD CONSTRAINT business_business_key_unique UNIQUE (business_key);
--> statement-breakpoint
ALTER TABLE public.counters
  DROP CONSTRAINT counters_pkey,
  ADD COLUMN id serial PRIMARY KEY,
  ADD COLUMN uuid uuid DEFAULT gen_random_uuid() NOT NULL,
  ADD CONSTRAINT counters_uuid_unique UNIQUE (uuid),
  ADD CONSTRAINT counters_counter_key_unique UNIQUE (counter_key);
--> statement-breakpoint
ALTER TABLE public.orders RENAME COLUMN created_by TO creator;
--> statement-breakpoint
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'business', 'categories', 'menus', 'notifications', 'orders',
    'pricing_rules', 'products', 'user_auth_tokens', 'users'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I RENAME COLUMN created_date TO created_time', table_name);
    EXECUTE format('ALTER TABLE public.%I RENAME COLUMN updated_date TO updated_time', table_name);
  END LOOP;
  FOREACH table_name IN ARRAY ARRAY['audit_events', 'stock_ledger'] LOOP
    EXECUTE format('ALTER TABLE public.%I RENAME COLUMN created_date TO created_time', table_name);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN updated_time timestamp with time zone DEFAULT now() NOT NULL', table_name);
    EXECUTE format('UPDATE public.%I SET updated_time = created_time', table_name);
  END LOOP;
  FOREACH table_name IN ARRAY ARRAY[
    'audit_events', 'business', 'categories', 'counters', 'menus', 'notifications',
    'orders', 'pricing_rules', 'products', 'stock_ledger', 'user_auth_tokens', 'users'
  ] LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN created_by text DEFAULT %L NOT NULL, ADD COLUMN updated_by text DEFAULT %L NOT NULL',
      table_name, 'system', 'system'
    );
  END LOOP;
END;
$$;
--> statement-breakpoint
ALTER TABLE public.counters
  ADD COLUMN created_time timestamp with time zone DEFAULT now() NOT NULL,
  ADD COLUMN updated_time timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
-- Normalize typed references while retaining historical IDs and array ordering.
CREATE FUNCTION drizzle.bizly_rename_json_id(data jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE
  result jsonb;
BEGIN
  IF jsonb_typeof(data) = 'object' THEN
    SELECT coalesce(jsonb_object_agg(
      CASE WHEN entry.key = '_id' THEN 'id' ELSE entry.key END,
      drizzle.bizly_rename_json_id(entry.value)
    ), '{}'::jsonb) INTO result
    FROM jsonb_each(data) AS entry(key, value)
    WHERE entry.key <> '_id' OR NOT (data ? 'id');
    RETURN result;
  END IF;
  IF jsonb_typeof(data) = 'array' THEN
    SELECT coalesce(jsonb_agg(drizzle.bizly_rename_json_id(item.value) ORDER BY item.position), '[]'::jsonb)
      INTO result FROM jsonb_array_elements(data) WITH ORDINALITY AS item(value, position);
    RETURN result;
  END IF;
  RETURN data;
END;
$$;
--> statement-breakpoint
UPDATE public.business SET locations = drizzle.bizly_rename_json_id(locations);
--> statement-breakpoint
UPDATE public.users SET locations = drizzle.bizly_rename_json_id(locations);
--> statement-breakpoint
UPDATE public.products SET categories = drizzle.bizly_rename_json_id(categories);
--> statement-breakpoint
UPDATE public.pricing_rules SET targets = drizzle.bizly_rename_json_id(targets);
--> statement-breakpoint
UPDATE public.orders SET
  created_by = coalesce(creator->>'id', creator->>'_id', 'system'),
  creator = drizzle.bizly_rename_json_id(creator),
  location = drizzle.bizly_rename_json_id(location),
  menu = drizzle.bizly_rename_json_id(menu),
  items = drizzle.bizly_rename_json_id(items),
  payments = drizzle.bizly_rename_json_id(payments),
  cancellation = drizzle.bizly_rename_json_id(cancellation),
  returns = drizzle.bizly_rename_json_id(returns);
--> statement-breakpoint
UPDATE public.stock_ledger SET
  created_by = coalesce(actor->>'id', actor->>'_id', 'system'),
  product = drizzle.bizly_rename_json_id(product), actor = drizzle.bizly_rename_json_id(actor);
--> statement-breakpoint
UPDATE public.audit_events SET
  created_by = coalesce(actor->>'id', actor->>'_id', 'system'),
  actor = drizzle.bizly_rename_json_id(actor);
--> statement-breakpoint
UPDATE public.user_auth_tokens SET created_by = user_id::text;
--> statement-breakpoint
DROP FUNCTION drizzle.bizly_rename_json_id(jsonb);
--> statement-breakpoint
ALTER INDEX public.audit_events_created_date_idx RENAME TO audit_events_created_time_idx;
--> statement-breakpoint
DROP INDEX public.orders_location_confirmed_idx;
--> statement-breakpoint
DROP INDEX public.stock_ledger_product_date_idx;
--> statement-breakpoint
CREATE INDEX orders_location_confirmed_idx ON public.orders ((location->>'id'), confirmed_at);
--> statement-breakpoint
CREATE INDEX stock_ledger_product_date_idx ON public.stock_ledger ((product->>'id'), created_time);
--> statement-breakpoint
CREATE FUNCTION public.bizly_set_updated_time() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_time := statement_timestamp();
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'audit_events', 'business', 'categories', 'counters', 'menus', 'notifications',
    'orders', 'pricing_rules', 'products', 'stock_ledger', 'user_auth_tokens', 'users'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER bizly_updated_time BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.bizly_set_updated_time()',
      table_name
    );
  END LOOP;
END;
$$;
