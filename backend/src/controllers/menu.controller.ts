import RestController, { auditActor, isObject, isRecordReference, RequestError } from "@/helper/rest.controller.ts";
import { sql } from "drizzle-orm";
import { menus } from "../../drizzle/schema.ts";
import { recordCatalogCreation } from "../db/catalog-notifications.ts";
import { requireAvailableMenuItem, unpublishMenu } from "../db/menu-catalog.ts";

export default new RestController(menus, {
  resource: "menus",
  searchable: ["name", "description"],
  order: ["name"],
  writable: ["name", "description", "is_active", "is_published", "public_token", "items", "schedule"],
  softDelete: menus.is_deleted,
  summary: {
    published: sql<number>`count(*) filter (where ${menus.is_published})::integer`,
    drafts: sql<number>`count(*) filter (where not ${menus.is_published})::integer`,
  },
  preSave(values) {
    const schedule = values.schedule;
    const isTime = (value: unknown) => typeof value === "string" && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);
    if (schedule != null && (!isObject(schedule) || !Array.isArray(schedule.days) || !schedule.days.length ||
        schedule.days.length > 7 || new Set(schedule.days).size !== schedule.days.length ||
        schedule.days.some(day => !Number.isInteger(day) || day < 0 || day > 6) ||
        !isTime(schedule.start) || !isTime(schedule.end) || schedule.start === schedule.end)) {
      throw new RequestError("Choose days and different start and end times for the menu schedule.", 422);
    }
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
  async postSave(menu, operation, { request, existing, tx }) {
    if (operation !== "delete" && menu.is_active &&
        (!existing?.is_active || Object.hasOwn(request.body as object, "items"))) {
      await requireAvailableMenuItem(tx, menu.items);
    }
    if (operation === "create") await recordCatalogCreation(tx, "menu", menu);
    if (menu.is_active && !menu.is_deleted && menu.is_published) return;
    await unpublishMenu(tx, menu.uuid, auditActor(request));
    menu.is_published = false;
    menu.public_token = null;
  },
});
