import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { FastifyInstance } from "fastify";
import { importContracts, maxImportBytes } from "../db/catalog-import-file.ts";

const record = { type: "object", additionalProperties: true };
const errorEnvelope = {
  type: "object", required: ["status", "message", "data"],
  properties: { status: { type: "string", enum: ["fail"] }, message: { type: "string" }, data: { type: "array", items: {} } },
};
const successEnvelope = {
  type: "object", required: ["status", "message", "data"],
  properties: {
    status: { type: "string", enum: ["success"] }, message: { type: "string" }, data: { type: "array", items: record },
    pagination: {
      type: "object", required: ["count", "current_page", "total_page_count", "total_record_count"],
      properties: { count: { type: "integer" }, current_page: { type: "integer" },
        total_page_count: { type: "integer" }, total_record_count: { type: "integer" } },
    }, key_value: record,
  },
};

const collectionNames = new Set(["categories", "products", "menus", "pricing_rules", "orders", "users", "stock_ledger",
  "audit_events", "notifications", "devices", "stock_balances", "cash_sessions", "import_batches", "reconciliation_exceptions",
  "locations", "analytics", "roles"]);
const pagedRoutes = new Set(["/platform/vendors", "/platform/plans", "/platform/countries", "/platform/vendors/:id/images",
  "/vendor/images", "/vendor/images/targets", "/vendor/templates", "/vendor/held-uploads", "/public/menus/:token", "/import_batches/:id/rows"]);
const text = { type: "string" };
const amount = { type: "integer", minimum: 0 };
const flag = { type: "boolean" };
const uuid = { ...text, format: "uuid" };
const dateTime = { ...text, format: "date-time" };
const vendorIdentityResponse = {
  ...successEnvelope,
  properties: {
    ...successEnvelope.properties,
    data: { type: "array", items: { ...record, properties: {
      vendor_id: { ...uuid, description: "Vendor UUID. Use as X-Client-Id." },
      vendor_name: { ...text, description: "Vendor business display name." },
    } } },
  },
};
const vendorIdentityRoutes = new Set(["/auth/sign-in", "/auth/refresh", "/auth/me", "/jwt_user/token", "/jwt_user/refresh"]);

const jsonObject = (properties: Record<string, object>, required: string[] = []) => ({
  type: "object", properties, ...(required.length ? { required } : {}),
});
const confirmation = jsonObject({ idempotency_key: { ...text, maxLength: 128 }, discount: {
  ...jsonObject({ type: { ...text, enum: ["fixed", "percent"] }, value: amount }, ["type", "value"]), nullable: true,
} });
const credentials = jsonObject({ email: { ...text, format: "email" }, user_name: text, password: { ...text, format: "password" } }, ["password"]);
const listOf = (items: object) => ({ type: "array", items });
const reference = jsonObject({ id: { oneOf: [uuid, { type: "integer", minimum: 1 }] }, name: text }, ["id", "name"]);
const importUpload = jsonObject({
  entity: { ...text, enum: Object.keys(importContracts) },
  filename: { ...text, minLength: 1, maxLength: 255, description: "CSV, Excel XLS/XLSX, or JSON." },
  content: { ...text, format: "byte", maxLength: Math.ceil(maxImportBytes / 3) * 4 },
  location_uuid: uuid,
}, ["entity", "filename", "content"]);
const importPreview = {
  ...successEnvelope,
  properties: { ...successEnvelope.properties, data: listOf(jsonObject({
    total: amount, failed: amount, absent: flag, bundle: flag,
    rows: listOf(jsonObject({ row_number: amount, natural_key: { ...text, nullable: true }, error: { ...text, nullable: true } })),
  }, ["total", "failed", "rows", "absent", "bundle"])) },
};
const catalogFields = { name: text, description: { ...text, nullable: true }, is_active: flag };
const workspaceRecordBodies: Record<string, { properties: Record<string, object>; createRequired?: string[] }> = {
  categories: { properties: { ...catalogFields, display_order: amount }, createRequired: ["name"] },
  products: { properties: { name: text, description: { ...text, nullable: true }, sku: { ...text, nullable: true },
    variant_name: { ...text, maxLength: 80, nullable: true }, units_per_sale: { type: "integer", minimum: 1, maximum: 1000000 },
    stock_unit: { ...text, enum: ["unit", "piece", "portion", "gram", "millilitre"] },
    price_minor: amount, categories: listOf(reference), is_available: flag, is_taxable: flag,
    track_inventory: flag, stock: amount, low_stock_threshold: amount }, createRequired: ["name", "price_minor"] },
  menus: { properties: { ...catalogFields, items: listOf(record) }, createRequired: ["name"] },
  orders: { properties: { order_type: { ...text, enum: ["dine_in", "take_away"] }, location: reference,
    currency_code: { ...text, minLength: 3, maxLength: 3 }, currency_exponent: amount,
    customer_name: { ...text, nullable: true }, customer_phone: { ...text, nullable: true }, note: { ...text, nullable: true },
    items: listOf(jsonObject({ id: uuid, product_id: { oneOf: [uuid, { type: "integer", minimum: 1 }] }, name: text,
      qty: { type: "integer", minimum: 1 }, unit_price_minor: amount }, ["product_id", "name", "qty", "unit_price_minor"])) },
    createRequired: ["order_type", "location"] },
  pricing_rules: { properties: { ...catalogFields, kind: { ...text, enum: ["discount", "tax", "charge"] },
    value_type: { ...text, enum: ["fixed", "percent"] }, value: amount, is_inclusive: flag, is_auto_apply: flag },
    createRequired: ["name", "kind", "value_type", "value"] },
  locations: { properties: { name: text, code: text, address: { ...text, nullable: true }, is_active: flag, is_default: flag },
    createRequired: ["name"] },
};
const bodySchemas: Record<string, object> = {
  "/orders/preview": jsonObject({ ...workspaceRecordBodies.orders!.properties, draft_id: uuid, discount: confirmation.properties.discount! },
    ["order_type", "location", "items"]),
  "/import_batches": importUpload,
  "/import_batches/preview": importUpload,
  "/auth/verify-customer-code": jsonObject({ customer_code: text }, ["customer_code"]),
  "/auth/sign-in": jsonObject({ ...credentials.properties, customer_code: text }, ["password", "customer_code"]),
  "/platform/auth/sign-in": credentials,
  "/auth/refresh": jsonObject({ refresh_token: text }, ["refresh_token"]),
  "/platform/auth/refresh": jsonObject({ refresh_token: text }, ["refresh_token"]),
  "/orders/:id/confirm": confirmation,
  "/orders/:id/payments": jsonObject({ method: { ...text, enum: ["Cash", "UPI", "Card"] } }, ["method"]),
  "/orders/:id/cancel": jsonObject({ reason_code: text, reason_note: text }, ["reason_code"]),
  "/orders/:id/returns": jsonObject({ items: { type: "array", minItems: 1, items: jsonObject({
    item_id: { ...text, format: "uuid" }, qty: { type: "integer", minimum: 1 }, restock: { type: "boolean" },
  }, ["item_id", "qty"]) }, reason_note: text }, ["items"]),
  "/devices/:id/approve": jsonObject({ user_uuids: listOf(uuid), offline_until: dateTime }, ["user_uuids", "offline_until"]),
  "/workspace/snapshots": jsonObject({ location_uuid: uuid }, ["location_uuid"]),
  "/devices/:id/snapshot/acknowledge": jsonObject({ snapshot_uuid: uuid }, ["snapshot_uuid"]),
  "/device/receipts": jsonObject({ reference: text, sequence: { type: "integer", minimum: 1 }, version: { type: "integer", enum: [1] },
    kind: text, occurredAt: { ...text, format: "date-time" }, payload: record,
  }, ["reference", "sequence", "version", "kind", "occurredAt", "payload"]),
};

export async function registerApiDocumentation(server: FastifyInstance) {
  await server.register(swagger, {
    openapi: {
      openapi: "3.0.3",
      info: { title: "Bizly API", version: "1.0.0", description: "Platform administration, vendor trading, and device synchronisation." },
      components: { securitySchemes: {
        vendorSession: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        vendorUserId: { type: "apiKey", in: "header", name: "X-User-Id", description: "Vendor user UUID from the access token subject." },
        vendorClientId: { type: "apiKey", in: "header", name: "X-Client-Id", description: "Vendor UUID from the sign-in or refresh response." },
        platformSession: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        deviceGrant: { type: "apiKey", in: "header", name: "X-Device-Grant" },
      } },
    },
    transform: ({ schema, url, route }) => {
      if (!url.startsWith("/api/v1/")) return { schema: { hide: true }, url };
      const path = url.slice("/api/v1".length);
      const method = String(route.method).toLowerCase();
      const [resource, action] = path.slice(1).split("/");
      const platform = resource === "platform";
      const device = resource === "device";
      const publicRoute = ["ping", "health", "roles", "public", "jwt_user"].includes(resource ?? "") ||
        (resource === "auth" && !["me", "change-password"].includes(action ?? "")) ||
        (platform && ["/platform/auth/sign-in", "/platform/auth/refresh"].includes(path));
      const parameters = Array.from(path.matchAll(/:([a-zA-Z_][\w]*)/g), ([, name]) => name!);
      const success = path === "/ping" ? { type: "string" } : path === "/health" ? record : path === "/import_batches/preview" ? importPreview :
        vendorIdentityRoutes.has(path) ? vendorIdentityResponse : successEnvelope;
      const resourceBody = resource && (!action || action === ":id") ? workspaceRecordBodies[resource] : undefined;
      const body = bodySchemas[path] ?? (resourceBody
        ? jsonObject(resourceBody.properties, method === "post" ? resourceBody.createRequired : undefined)
        : record);
      const response = {
        200: success,
        ...(method === "post" ? { 201: success, 202: success } : {}),
        default: path === "/health" ? record : errorEnvelope,
      };
      return { url, schema: {
        tags: [platform ? "Platform" : device ? "Device sync" : publicRoute ? "Public and account access" : "Vendor workspace"],
        operationId: method + path.replace(/[:/\-]+/g, "_"),
        summary: `${method.toUpperCase()} ${path.replace(/:([\w]+)/g, "{$1}")}`,
        security: publicRoute ? [] : [device ? { deviceGrant: [] } : platform ? { platformSession: [] } : { vendorSession: [], vendorUserId: [], vendorClientId: [] }],
        ...(parameters.length ? { params: jsonObject(Object.fromEntries(parameters.map(name => [name, text])), parameters) } : {}),
        ...(method === "get" && ((!action && collectionNames.has(resource ?? "")) || pagedRoutes.has(path)) ? { querystring: jsonObject({
          page: { type: "integer", minimum: 1, default: 1 }, limit: { type: "integer", minimum: 1, maximum: 100, default: 10 }, q: text,
        }) } : {}),
        ...(method === "post" || method === "patch" || method === "put" ? { body } : {}),
        response,
        ...schema,
      } };
    },
  });
  if (process.env.NODE_ENV !== "production" || process.env.ENABLE_API_DOCS === "1") {
    await server.register(swaggerUi, { routePrefix: "/docs", staticCSP: true });
  }
}
