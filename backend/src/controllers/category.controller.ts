import RestController from "@/helper/rest.controller.ts";
import { sql } from "drizzle-orm";
import { categories, products } from "../../drizzle/schema.ts";

export default new RestController(categories, {
  resource: "categories",
  searchable: ["name", "description"],
  order: ["display_order"],
  writable: ["name", "description", "display_order", "is_active"],
  softDelete: categories.is_deleted,
  summary: {
    active: sql<number>`count(*) filter (where ${categories.is_active})::integer`,
    linked: sql<number>`(select count(*)::integer from ${products} where not ${products.is_deleted}
      and exists (select 1 from jsonb_array_elements(${products.categories}) ref join ${categories}
        on (ref->>'id' in (${categories.id}::text, ${categories.uuid}::text)) where not ${categories.is_deleted}))`,
  },
});
