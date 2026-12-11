import RestController from "@/helper/rest.controller.ts";
import { categories } from "../../drizzle/schema.ts";

export default new RestController(categories, {
  resource: "categories",
  searchable: ["name", "description"],
  order: ["display_order"],
  writable: ["name", "description", "display_order", "is_active"],
  softDelete: categories.is_deleted,
});
