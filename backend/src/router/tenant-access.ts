import { inArray, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { orders, users } from "../../drizzle/schema.ts";

export type TenantAccount = Pick<typeof users.$inferSelect, "uuid" | "role_code" | "permissions" | "locations" | "revenue_visible" | "discount_limit_bps" | "discount_max_minor">;
const accounts = new WeakMap<FastifyRequest, TenantAccount>();
export const setTenantAccount = (request: FastifyRequest, account: TenantAccount) => accounts.set(request, account);
export const tenantAccount = (request: FastifyRequest) => accounts.get(request);

export function staffHas(account: TenantAccount, grant: string) {
  return account.permissions.includes(grant) || account.permissions.includes("tenant." + grant);
}

export function staffOrderLocation(request: FastifyRequest) {
  const account = tenantAccount(request);
  if (account?.role_code !== "VENDOR_STAFF") return undefined;
  const locationIds = account.locations.map(location => String(location.id));
  return inArray(sql`${orders.location}->>'id'`, locationIds);
}

export function tenantRouteAllowed(request: FastifyRequest, account: TenantAccount) {
  if (account.role_code === "VENDOR_OWNER") return true;
  if (account.role_code !== "VENDOR_STAFF") return false;
  const path = request.routeOptions.url?.replace(/^\/api\/v1/, "");
  const read = request.method === "GET" || request.method === "HEAD";
  if (path === "/auth/me") return read;
  if (path === "/auth/change-password") return request.method === "POST";
  if (path === "/users/:id") {
    return read && (request.params as { id?: string }).id === account.uuid;
  }
  if (path === "/analytics") return read && account.revenue_visible;
  if (path === "/realtime/token") return request.method === "POST";
  if (path === "/receipts/:bill_code" || path === "/devices/:id/snapshot") return read;
  if (path === "/devices" || path === "/devices/:id/snapshot/acknowledge" || path === "/vendor/device-grants") {
    return request.method === "POST";
  }
  if (path?.startsWith("/cash_sessions")) return read;
  if (path === "/stock_balances" || path?.startsWith("/stock_ledger")) return read && staffHas(account, "inventory.adjust");
  if (path?.startsWith("/notifications")) return read || request.method === "PATCH";
  if (path === "/stock_balances/adjust") return request.method === "POST" && staffHas(account, "inventory.adjust");
  if (path === "/locations" || path === "/business" || path?.startsWith("/categories") || path?.startsWith("/menus")) return read;
  if (path?.startsWith("/products")) {
    if (read) return true;
    return path === "/products/:id" && ["PATCH", "PUT"].includes(request.method) &&
      staffHas(account, "catalog.edit") && !!request.body && typeof request.body === "object" &&
      Object.keys(request.body).every(key => key === "is_available");
  }
  if (!path?.startsWith("/orders")) return false;
  if (read || ["/orders", "/orders/preview", "/orders/:id/confirm", "/orders/:id/complete", "/orders/:id/payments"].includes(path) && request.method === "POST") return true;
  if (path === "/orders/:id/cancel") return staffHas(account, "order.cancel");
  if (path === "/orders/:id/returns") return staffHas(account, "order.return");
  return ["PUT", "PATCH"].includes(request.method) && staffHas(account, "order.edit");
}
