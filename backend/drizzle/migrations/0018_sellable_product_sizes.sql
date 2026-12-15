ALTER TABLE "product" ADD COLUMN "variant_name" varchar(80);--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "stock_unit" text DEFAULT 'unit' NOT NULL;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "units_per_sale" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_stock_unit_check" CHECK ("product"."stock_unit" in ('unit', 'piece', 'portion', 'gram', 'millilitre'));--> statement-breakpoint
ALTER TABLE "product" ADD CONSTRAINT "product_units_per_sale_check" CHECK ("product"."units_per_sale" between 1 and 1000000);