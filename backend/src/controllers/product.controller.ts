import RestController, { isObject, isRecordReference, RequestError } from "@/helper/rest.controller.ts";
import { recordCatalogCreation } from "../db/catalog-notifications.ts";
import { products } from "../../drizzle/schema.ts";

export default new RestController(products, {
  resource: "products",
  searchable: ["name", "description", "sku"],
  order: ["name"],
  writable: ["name", "description", "image_url", "sku", "price_minor", "categories",
    "is_available", "is_taxable", "track_inventory", "stock", "low_stock_threshold"],
  softDelete: products.is_deleted,
  preSave(values) {
    if (values.categories !== undefined &&
        (!Array.isArray(values.categories) || !values.categories.every((ref) =>
          isObject(ref) && isRecordReference(ref.id) && typeof ref.name === "string",
        ))) throw new RequestError("Invalid product categories");
    return values;
  },
  async postSave(product, operation, { tx }) {
    if (operation === "create") await recordCatalogCreation(tx, "product", product);
  },
});
