ALTER TABLE "vendors" ADD COLUMN "organization_details" jsonb;--> statement-breakpoint
UPDATE "vendors" SET "organization_details" = jsonb_build_object(
  'country', "country",
  'timezone', "timezone",
  'currency_code', "currency_code",
  'currency_exponent', "currency_exponent"
);--> statement-breakpoint
ALTER TABLE "vendors" ALTER COLUMN "organization_details" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" DROP CONSTRAINT "vendors_currency_exponent_check";--> statement-breakpoint
ALTER TABLE "vendors" DROP COLUMN "country";--> statement-breakpoint
ALTER TABLE "vendors" DROP COLUMN "timezone";--> statement-breakpoint
ALTER TABLE "vendors" DROP COLUMN "currency_code";--> statement-breakpoint
ALTER TABLE "vendors" DROP COLUMN "currency_exponent";--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_organization_details_check" CHECK ((
    jsonb_typeof("vendors"."organization_details") = 'object'
    and jsonb_typeof("vendors"."organization_details"->'country') = 'string'
    and length("vendors"."organization_details"->>'country') <= 2
    and jsonb_typeof("vendors"."organization_details"->'timezone') = 'string'
    and length("vendors"."organization_details"->>'timezone') <= 64
    and jsonb_typeof("vendors"."organization_details"->'currency_code') = 'string'
    and length("vendors"."organization_details"->>'currency_code') <= 3
    and jsonb_typeof("vendors"."organization_details"->'currency_exponent') = 'number'
    and ("vendors"."organization_details"->>'currency_exponent') ~ '^[0-4]$'
  ) is true);
