import { and, eq, isNull } from "drizzle-orm";
import RestController, { auditActor, isObject, isRecordReference, RequestError } from "@/helper/rest.controller.ts";
import { menus } from "../../drizzle/schema.ts";
import { menuPublications } from "../../drizzle/workflow-schema.ts";
import { recordCatalogCreation } from "../db/catalog-notifications.ts";

export default new RestController(menus, {
  resource: "menus",
  searchable: ["name", "description"],
  order: ["name"],
  writable: ["name", "description", "is_active", "is_published", "public_token", "items"],
  softDelete: menus.is_deleted,
  preSave(values) {
    if (values.items === undefined) return values;
    if (!Array.isArray(values.items)) throw new RequestError("Invalid menu items");
    return { ...values, items: values.items.map((item) => {
      if (!isObject(item) || !isRecordReference(item.product_id) || typeof item.name !== "string" || !item.name.trim() ||
          (item.price_minor != null && (!Number.isSafeInteger(item.price_minor) || item.price_minor < 0)) ||
          (item.display_order !== undefined && (!Number.isSafeInteger(item.display_order) || item.display_order < 0))) {
        throw new RequestError("Invalid menu item");
      }
      return { product_id: item.product_id, name: item.name.trim(), price_minor: item.price_minor ?? null, display_order: item.display_order ?? 0 };
    }) };
  },
  async postSave(menu, operation, { request, tx }) {
    if (operation === "create") await recordCatalogCreation(tx, "menu", menu);
    if (menu.is_active && !menu.is_deleted && menu.is_published) return;
    await tx.update(menuPublications).set({ revoked_at: new Date(), updated_by: auditActor(request) })
      .where(and(eq(menuPublications.menu_id, menu.uuid), isNull(menuPublications.revoked_at)));
  },
});
