ALTER TABLE "platform_admins" RENAME TO "users";--> statement-breakpoint
ALTER TABLE "users" RENAME CONSTRAINT "platform_admins_uuid_unique" TO "users_uuid_unique";--> statement-breakpoint
ALTER TABLE "users" RENAME CONSTRAINT "platform_admins_email_unique" TO "users_email_unique";--> statement-breakpoint
ALTER TABLE "vendors" DROP CONSTRAINT "vendors_database_name_check";--> statement-breakpoint
ALTER TABLE "vendors" DROP CONSTRAINT "vendors_runtime_role_check";--> statement-breakpoint
ALTER TABLE "vendors" DROP CONSTRAINT "vendors_code_check";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_code_unique" UNIQUE("role_code");--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_database_name_check" CHECK ((
    "vendors"."vendor_name" in ('bizly_vendor_' || "vendors"."organization_code", 'bizly_vendor_' || replace("vendors"."uuid"::text, '-', ''))
    or (
      "vendors"."vendor_name" ~ '^[a-z][a-z0-9_]{2,47}$' and "vendors"."vendor_name" !~ '^(pg_|bizly_)'
      and "vendors"."vendor_name" not in ('bizly', 'postgres', 'template0', 'template1', 'rdsadmin', 'supabase_admin')
    )
  ));--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_runtime_role_check" CHECK ("vendors"."runtime_role" = 'bizly_app_' ||
    case when "vendors"."vendor_name" ~ '^bizly_vendor_' then "vendors"."organization_code" else "vendors"."vendor_name" end);--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_code_check" CHECK (case when "vendors"."vendor_name" ~ '^bizly_vendor_'
    then "vendors"."organization_code" ~ '^[a-z][a-z0-9_]{2,23}$'
    else "vendors"."organization_code" ~ '^[a-z][a-z0-9_]{7}$'
      and "vendors"."organization_code" ~ '[0-9]' and position('_' in "vendors"."organization_code") > 0
    end);
