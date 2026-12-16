import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { currentOrganizationCode, getTradingDatabase, organizationDatabases } from "../../drizzle/index.ts";
import { business, menus, products } from "../../drizzle/schema.ts";
import { menuPublications } from "../../drizzle/workflow-schema.ts";
import { DatabaseSetupError } from "../db/database-address.ts";
import { sellableName } from "../db/product-units.ts";
import { formatSuccessResponse, pageCollection } from "../helper/response-formatter.ts";
import { isSequentialId, isUuid, recordIdentity, RequestError, respondToError } from "../helper/rest.controller.ts";
import { hashToken } from "../helper/token.helper.ts";
import { tenantAccount } from "../router/tenant-access.ts";

function publicImage(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return value;
  } catch { /* An internal path cannot be displayed on a public menu. */ }
  return null;
}

export async function saveMenuPublication(request: FastifyRequest, reply: FastifyReply) {
  try {
    const actor = tenantAccount(request);
    const code = currentOrganizationCode();
    if (actor?.role_code !== "VENDOR_OWNER" || !code) throw new RequestError("Owner workspace required.", 403);
    const { id } = request.params as { id?: string };
    const publishing = request.method === "POST";
    const data = await getTradingDatabase().transaction(async tx => {
      const [menu] = await tx.select().from(menus).where(and(recordIdentity(menus, id), eq(menus.is_deleted, false)))
        .for("update");
      if (!menu) throw new RequestError("Menu not found.", 404);
      if (publishing && !menu.is_active) throw new RequestError("Activate the menu before publishing.", 409);
      await tx.update(menuPublications).set({ revoked_at: new Date(), updated_by: actor.uuid })
        .where(and(eq(menuPublications.menu_id, menu.uuid), isNull(menuPublications.revoked_at)));
      await tx.update(menus).set({ is_published: publishing, public_token: null, updated_by: actor.uuid, updated_time: new Date() })
        .where(eq(menus.id, menu.id));
      if (!publishing) return { published: false };
      const references = menu.items.map(item => item.product_id);
      const catalog = await tx.select({
        id: products.id, uuid: products.uuid, name: products.name, description: products.description, variant_name: products.variant_name,
        price: products.price_minor, image: products.image_url,
      }).from(products).where(and(eq(products.is_deleted, false), eq(products.is_available, true),
        or(inArray(products.id, references.filter(isSequentialId)), inArray(products.uuid, references.filter(isUuid)))));
      const byId = new Map(catalog.flatMap(product => [[String(product.id), product], [product.uuid, product]] as const));
      const items = [...menu.items].sort((a, b) => a.display_order - b.display_order).flatMap(item => {
        const product = byId.get(String(item.product_id));
        return product ? [{ name: sellableName(product), description: product.description,
          price_minor: item.price_minor ?? product.price, image_url: publicImage(product.image) }] : [];
      });
      if (!items.length) throw new RequestError("Add an available item before publishing.", 409);
      const [currency] = await tx.select({ currency_code: business.currency_code, currency_exponent: business.currency_exponent })
        .from(business).where(eq(business.business_key, "business"));
      if (!currency) throw new RequestError("Business currency is unavailable.", 409);
      const token = code + "." + randomBytes(32).toString("base64url");
      await tx.insert(menuPublications).values({ menu_id: menu.uuid, token_hash: hashToken(token), items, ...currency, created_by: actor.uuid });
      return { published: true, public_path: "/api/v1/public/menus/" + token };
    });
    return reply.send(formatSuccessResponse({ message: "Menu publication saved.", data }));
  } catch (error) {
    return respondToError(reply, "menu publication", error);
  }
}

export async function readPublicMenu(request: FastifyRequest, reply: FastifyReply) {
  try {
    const { token } = request.params as { token?: string };
    const code = token?.match(/^([a-z][a-z0-9_]{2,23})\.[A-Za-z0-9_-]{43}$/)?.[1];
    if (!token || !code || !organizationDatabases) throw new RequestError("Menu not found.", 404);
    const db = await organizationDatabases.activeDatabase(code);
    const [publication] = await db.select({ items: menuPublications.items, name: menus.name, description: menus.description,
      currency_code: menuPublications.currency_code, currency_exponent: menuPublications.currency_exponent })
      .from(menuPublications)
      .innerJoin(menus, eq(menus.uuid, menuPublications.menu_id))
      .where(and(eq(menuPublications.token_hash, hashToken(token)), isNull(menuPublications.revoked_at),
        eq(menus.is_deleted, false), eq(menus.is_active, true), eq(menus.is_published, true)));
    if (!publication) throw new RequestError("Menu not found.", 404);
    const [legacyCurrency] = publication.currency_code === null ? await db.select({
      currency_code: business.currency_code, currency_exponent: business.currency_exponent,
    }).from(business).where(eq(business.business_key, "business")) : [];
    return reply.header("Cache-Control", "no-store").send(formatSuccessResponse({
      message: "Menu fetched.", ...pageCollection(publication.items.map(({ name, description, price_minor, image_url }) =>
        ({ name, description, price_minor, image_url })), request.query),
      keyValue: { name: publication.name, description: publication.description,
        currency_code: publication.currency_code ?? legacyCurrency?.currency_code,
        currency_exponent: publication.currency_exponent ?? legacyCurrency?.currency_exponent },
    }));
  } catch (error) {
    return respondToError(reply, "public menu", error instanceof DatabaseSetupError ? new RequestError("Menu not found.", 404) : error);
  }
}
