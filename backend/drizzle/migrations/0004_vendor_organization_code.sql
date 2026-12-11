ALTER TABLE "business" ADD COLUMN "organization_code" varchar(24);--> statement-breakpoint
ALTER TABLE "business" ADD CONSTRAINT "business_organization_code_unique" UNIQUE("organization_code");--> statement-breakpoint
ALTER TABLE "business" ADD CONSTRAINT "business_organization_code_check" CHECK ("business"."organization_code" ~ '^[a-z][a-z0-9_]{2,23}$');