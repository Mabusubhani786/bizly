ALTER TABLE "plan" ADD COLUMN "monthly_price_minor" bigint;--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "quarterly_price_minor" bigint;--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "yearly_price_minor" bigint;--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "rate_currency" varchar(3);--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "discount_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plan" ADD COLUMN "tax_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plans_period_prices_check" CHECK (
    "plan"."monthly_price_minor" >= 0 and
    "plan"."quarterly_price_minor" >= 0 and
    "plan"."yearly_price_minor" >= 0
  );--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plans_rate_currency_check" CHECK (
    (num_nonnulls("plan"."monthly_price_minor", "plan"."quarterly_price_minor", "plan"."yearly_price_minor") = 0 and "plan"."rate_currency" is null)
    or (num_nonnulls("plan"."monthly_price_minor", "plan"."quarterly_price_minor", "plan"."yearly_price_minor") > 0
      and "plan"."rate_currency" is not null and "plan"."rate_currency" ~ '^[A-Z]{3}$')
  );--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plans_discount_bps_check" CHECK ("plan"."discount_bps" between 0 and 10000);--> statement-breakpoint
ALTER TABLE "plan" ADD CONSTRAINT "plans_tax_bps_check" CHECK ("plan"."tax_bps" between 0 and 10000);
--> statement-breakpoint
UPDATE public.plan
SET monthly_price_minor = CASE WHEN billing_period = 'monthly' THEN price_minor END,
    yearly_price_minor = CASE WHEN billing_period = 'yearly' THEN price_minor END,
    rate_currency = price_currency
WHERE price_minor IS NOT NULL;
