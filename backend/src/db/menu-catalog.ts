import { and, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { menus, products } from "../../drizzle/schema.ts";
import { menuPublications } from "../../drizzle/workflow-schema.ts";
import { isSequentialId, isUuid, RequestError } from "../helper/rest.controller.ts";
import type { TradingTransaction } from "./workflow-connections.ts";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function menuAvailableAt(schedule: typeof menus.$inferSelect["schedule"], timezone: string, now = new Date()) {
  if (!schedule) return true;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const day = weekdays.indexOf(parts.find(part => part.type === "weekday")?.value ?? "");
  const time = parts.find(part => part.type === "hour")?.value + ":" + parts.find(part => part.type === "minute")?.value;
  if (schedule.start <= schedule.end) {
    return schedule.days.includes(day) && schedule.start <= time && time < schedule.end;
  }
  return (schedule.days.includes(day) && schedule.start <= time) ||
    (schedule.days.includes((day + 6) % 7) && time < schedule.end);
}

export async function availableMenuProducts(tx: TradingTransaction, items: typeof menus.$inferSelect["items"]) {
  const references = items.map(item => item.product_id);
  const catalog = await tx.select({
    id: products.id, uuid: products.uuid, name: products.name, description: products.description,
    variant_name: products.variant_name, price: products.price_minor, image: products.image_url,
  }).from(products).where(and(eq(products.is_deleted, false), eq(products.is_available, true),
    or(inArray(products.id, references.filter(isSequentialId)), inArray(products.uuid, references.filter(isUuid)))));
  return new Map(catalog.flatMap(product => [[String(product.id), product], [product.uuid, product]] as const));
}

export async function requireAvailableMenuItem(tx: TradingTransaction, items: typeof menus.$inferSelect["items"]) {
  if (!items.length || !(await availableMenuProducts(tx, items)).size) {
    throw new RequestError("Add an available item before activating the menu.", 409);
  }
}

export async function revokeMenuPublications(tx: TradingTransaction, menuId: string, actor: string) {
  await tx.update(menuPublications).set({ revoked_at: new Date(), updated_by: actor })
    .where(and(eq(menuPublications.menu_id, menuId), isNull(menuPublications.revoked_at)));
}

export async function unpublishMenu(tx: TradingTransaction, menuId: string, actor: string) {
  await revokeMenuPublications(tx, menuId, actor);
  await tx.update(menus).set({ is_published: false, public_token: null, updated_by: actor, updated_time: new Date() })
    .where(and(eq(menus.uuid, menuId), or(eq(menus.is_published, true), isNotNull(menus.public_token))));
}
