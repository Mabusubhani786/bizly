import { and, eq, inArray, or, sql } from "drizzle-orm";
import RestController, { isObject, isRecordReference, RequestError } from "@/helper/rest.controller.ts";
import type { AuthedRequest } from "@/helper/auth.guard.ts";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { recordCatalogCreation } from "../db/catalog-notifications.ts";
import { validateSellableSize } from "../db/product-units.ts";
import { recordConnectedStock } from "../db/sync-stock.ts";
import { auditEvents, products } from "../../drizzle/schema.ts";
import { locations, stockBalances } from "../../drizzle/workflow-schema.ts";
import { tenantAccount } from "../router/tenant-access.ts";

export default new RestController(products, {
  resource: "products",
  searchable: ["name", "description", "sku", "variant_name"],
  order: ["name"],
  writable: ["name", "description", "image_url", "sku", "variant_name", "stock_unit", "units_per_sale", "price_minor", "categories",
    "is_available", "is_taxable", "track_inventory", "stock", "low_stock_threshold"],
  softDelete: products.is_deleted,
  summary: {
    available: sql<number>`count(*) filter (where ${products.is_available})::integer`,
    tracked: sql<number>`count(*) filter (where ${products.track_inventory})::integer`,
  },
  readColumns(request) {
    const account = tenantAccount(request);
    const staffLocations = account?.role_code === "VENDOR_STAFF" ? account.locations.map(({ id }) => String(id)) : undefined;
    const balance = getTradingDatabase().select({ quantity: sql`sum(${stockBalances.quantity})` })
      .from(stockBalances).innerJoin(locations, eq(locations.uuid, stockBalances.location_id))
      .where(and(eq(stockBalances.product_id, sql`"product"."uuid"`),
        staffLocations ? or(inArray(sql`${locations.uuid}::text`, staffLocations),
          inArray(sql`${locations.id}::text`, staffLocations)) : undefined));
    return { stock_on_hand: sql<number | null>`case when ${products.track_inventory}
      then coalesce((${balance}), 0)::double precision end` };
  },
  preSave(values, _operation, { existing }) {
    validateSellableSize(values, existing);
    if (values.categories !== undefined &&
        (!Array.isArray(values.categories) || !values.categories.every((ref) =>
          isObject(ref) && isRecordReference(ref.id) && typeof ref.name === "string",
        ))) throw new RequestError("Invalid product categories");
    return values;
  },
  async postSave(product, operation, { tx, request, existing }) {
    const actor = tenantAccount(request);
    if (operation === "update" && existing && existing.price_minor !== product.price_minor && actor) {
      await tx.insert(auditEvents).values({
        actor: { id: actor.uuid, role: actor.role_code, name: (request as AuthedRequest).auth?.email ?? "" },
        action: "product.price_updated", entity: { type: "product", id: product.uuid },
        before: { price_minor: existing.price_minor }, after: { price_minor: product.price_minor }, created_by: actor.uuid,
      });
    }
    if (operation !== "create") return;
    if (product.track_inventory && product.stock > 0) {
      const [location] = await tx.select({ uuid: locations.uuid }).from(locations)
        .where(and(eq(locations.is_default, true), eq(locations.is_active, true)));
      if (!location || !actor) throw new RequestError("An active default location is required for opening stock.");
      await recordConnectedStock(tx, { location: location.uuid, actor: actor.uuid, product: product.uuid,
        counted: product.stock, reason: "product opening stock" });
    }
    await recordCatalogCreation(tx, "product", product);
  },
});
