import type { FastifyInstance } from "fastify";
import { organizationDatabases } from "../../drizzle/index.ts";
import { routeToOrganization, verifyCustomerCode } from "./organization-routing.ts";
import { databaseErrorCode } from "../db/database-address.ts";
import { registerApiDocumentation } from "./openapi.ts";

import { requireAuth } from "@/helper/auth.guard.ts";

/**
 * A controller handler as Fastify receives it. Controllers narrow `request` to
 * their own generics (`Params`, `Body`), which Fastify's route overloads accept;
 * naming it once here keeps `mountRest`/`mountReadOnly` readable.
 */
type Handler = (request: any, reply: any) => unknown;
import authController from "@/controllers/auth.controller.ts";
import { platformRefresh, platformSignIn } from "@/controllers/platform-auth.controller.ts";
import { activateOwner, requestVendorDeletion, registerPlatformRoutes, observePlatformRequest } from "@/controllers/platform.controller.ts";
import {
  acknowledgeWorkspaceSnapshot, approveWorkspaceDevice, deviceLifecycleStatus, downloadWorkspaceSnapshot, issueDeviceLifecycleGrant,
  listHeldReceipts, publishWorkspaceSnapshot, readDeviceReceiptStatus, registerWorkspaceDevice, retryHeldReceipt,
  syncDeviceReceipt, updateWorkspaceDeviceStatus,
} from "@/controllers/device-lifecycle.controller.ts";
import { healthCheckHandler } from "@/controllers/health.controller.ts";
import jwtUserController from "@/controllers/jwt_user.controller.ts";
import roleController from "@/controllers/role.controller.ts";

import auditEventController from "@/controllers/audit-event.controller.ts";
import businessController from "@/controllers/business.controller.ts";
import { readOwnerVendorImages, readVendorImageTargets, signOwnerVendorImage, updateOwnerVendorProfile, uploadOwnerVendorImage } from "@/controllers/vendor-media.controller.ts";
import { imageBodyLimit } from "@/db/vendor-images.ts";
import categoryController from "@/controllers/category.controller.ts";
import menuController from "@/controllers/menu.controller.ts";
import { readPublicMenu, saveMenuPublication } from "@/controllers/menu-publication.controller.ts";
import { issueRealtimeToken } from "@/controllers/realtime.controller.ts";
import { importReport, previewImport, submitImport } from "@/controllers/import.controller.ts";
import { importBodyLimit } from "@/db/catalog-import-file.ts";
import { activateStaff, changeVendorPassword, confirmPasswordReset, requestPasswordReset, sendStaffInvite } from "@/controllers/account-recovery.controller.ts";
import { applyVendorTemplate, completeVendorSetup, listVendorTemplates } from "@/controllers/vendor-setup.controller.ts";
import notificationController from "@/controllers/notification.controller.ts";
import orderController from "@/controllers/order.controller.ts";
import pricingRuleController from "@/controllers/pricing-rule.controller.ts";
import productController from "@/controllers/product.controller.ts";
import stockLedgerController from "@/controllers/stock-ledger.controller.ts";
import userController from "@/controllers/user.controller.ts";
import {
  adjustWorkspaceStock, workspaceAnalytics, workspaceCashReview, workspaceCashSessions, workspaceDevices, workspaceExceptions,
  resolveWorkspaceException, saveWorkspaceLocation, workspaceImports, workspaceLocations, workspaceReceipt, workspaceStockBalances,
} from "@/controllers/workspace.controller.ts";

/**
 * Every route is mounted under this one prefix. Change it here and the whole
 * API moves with it.
 */
const API_PREFIX = "/api/v1";

const route = (path: string): string => `${API_PREFIX}${path}`;

const pingHandler = async () => {
  return "pong\n";
};

/**
 * The five standard REST verbs for one collection.
 *
 * ponytail: DELETE is registered as-is and the controller decides what it means.
 * `RestController.remove` soft-deletes when the collection has `is_deleted` and
 * hard-deletes otherwise, so one registration covers both without a per-route
 * decision that could drift from the schema.
 */
const mountRest = (
  server: FastifyInstance,
  base: string,
  // Typed loosely on purpose. The handlers take narrowed generics like
  // `FastifyRequest<{ Params: Record<string,string> }>`, and a hand-written
  // signature here is *wider* than what Fastify actually passes at runtime —
  // under `exactOptionalPropertyTypes` that is a type error, not a safe
  // contract. Fastify's own overloads accept these, so inference is enough.
  controller: {
    getAll: Handler;
    getById: Handler;
    create: Handler;
    update: Handler;
    remove: Handler;
  }
) => {
  server.get(route(base), controller.getAll);
  server.get(route(`${base}/:id`), controller.getById);
  server.post(route(base), controller.create);
  server.put(route(`${base}/:id`), controller.update);
  server.patch(route(`${base}/:id`), controller.update);
  server.delete(route(`${base}/:id`), controller.remove);
};

/**
 * GET only. For the append-only collections (`stock_ledger`, `audit_events`).
 *
 * The route simply isn't registered — the controller's `readOnly` flag returning
 * 405 is the backstop for anyone who mounts it later by mistake.
 */
const mountReadOnly = (
  server: FastifyInstance,
  base: string,
  controller: { getAll: Handler; getById: Handler }
) => {
  server.get(route(base), controller.getAll);
  server.get(route(`${base}/:id`), controller.getById);
};

const registerRoutes = async (server: FastifyInstance) => {
  await registerApiDocumentation(server);
  server.addHook("onResponse", async (_request, reply) => observePlatformRequest(reply.statusCode, reply.elapsedTime));
  server.get(route("/ping"), pingHandler);
  server.get(route("/health"), async (request, reply) => {
    if (!organizationDatabases) return healthCheckHandler();
    try {
      await organizationDatabases.ping();
      return { health: "ok" };
    } catch (error) {
      request.log.warn({ event: "db.registry.unavailable", databaseCode: databaseErrorCode(error) }, "Parent database health check failed");
      return reply.code(503).send({ health: "unavailable" });
    }
  });

  // Auth: sign-in / refresh / revoke / validate.
  server.post(route("/auth/verify-customer-code"), verifyCustomerCode);
  const mountAuth = (path: string, selection: "sign-in" | "refresh" | "revoke", handler: Handler) =>
    server.post(route(path), (request, reply) => routeToOrganization(request, reply, selection, () => handler(request, reply)));
  mountAuth("/auth/sign-in", "sign-in", authController.signIn);
  mountAuth("/auth/refresh", "refresh", authController.refresh);
  mountAuth("/auth/revoke", "revoke", authController.revoke);
  mountAuth("/jwt_user/token", "sign-in", jwtUserController.createToken);
  mountAuth("/jwt_user/refresh", "refresh", jwtUserController.refreshToken);
  mountAuth("/jwt_user/revoke", "revoke", jwtUserController.revokeToken);
  mountAuth("/auth/password-reset/request", "sign-in", requestPasswordReset);
  mountAuth("/auth/password-reset/confirm", "sign-in", confirmPasswordReset);
  mountAuth("/auth/activate-staff", "sign-in", activateStaff);
  server.post(route("/platform/auth/sign-in"), platformSignIn);
  server.post(route("/platform/auth/refresh"), platformRefresh);
  server.post(route("/auth/activate-owner"), activateOwner);
  server.get(route("/device/lifecycle"), deviceLifecycleStatus);
  server.post(route("/device/receipts"), syncDeviceReceipt);
  server.get(route("/device/receipts/:reference"), readDeviceReceiptStatus);
  await registerPlatformRoutes(server, route("/platform"));

  // Public role labels come from the fixed application definitions.
  server.get(route("/roles"), roleController.getAll);
  server.get(route("/roles/:role_code"), roleController.getByCode);
  server.get(route("/public/menus/:token"), readPublicMenu);

  // ---- Everything below requires a valid access token ----
  //
  // A plugin scope, not a per-route flag: one hook covers every route added
  // inside, so a new collection mounted here cannot be accidentally public.
  // Anything added after this `register` lands back on the parent instance and
  // is unprotected — that ordering is the whole mechanism, so keep it explicit.
  await server.register(async (api) => {
    api.addHook("preHandler", requireAuth);
    api.addHook("onRoute", (options) => {
      const handler = options.handler;
      options.handler = function (request, reply) {
        return routeToOrganization(request, reply, "protected", () => handler.call(this, request, reply));
      };
    });

    // Already parses the token itself and needs `request.auth` to be unset only to
    // produce its own 401, so it would work either way — registered here so "who am
    // I" cannot be asked anonymously.
    api.get(route("/auth/me"), authController.me);
    api.post(route("/auth/change-password"), changeVendorPassword);
    api.get(route("/locations"), workspaceLocations);
    api.get(route("/vendor/templates"), listVendorTemplates);
    api.post(route("/vendor/templates/:code/apply"), applyVendorTemplate);
    api.post(route("/vendor/setup/complete"), completeVendorSetup);
    api.post(route("/locations"), saveWorkspaceLocation);
    api.patch(route("/locations/:id"), saveWorkspaceLocation);
    api.get(route("/analytics"), workspaceAnalytics);
    api.post(route("/vendor/deletion-requests"), requestVendorDeletion);
    api.post(route("/vendor/device-grants"), issueDeviceLifecycleGrant);
    api.post(route("/realtime/token"), issueRealtimeToken);
    api.post(route("/devices"), registerWorkspaceDevice);
    api.post(route("/devices/:id/approve"), approveWorkspaceDevice);
    api.patch(route("/devices/:id/status"), updateWorkspaceDeviceStatus);
    api.post(route("/workspace/snapshots"), publishWorkspaceSnapshot);
    api.get(route("/devices/:id/snapshot"), downloadWorkspaceSnapshot);
    api.post(route("/devices/:id/snapshot/acknowledge"), acknowledgeWorkspaceSnapshot);
    api.get(route("/receipts/:bill_code"), workspaceReceipt);
    api.get(route("/stock_balances"), workspaceStockBalances);
    api.post(route("/stock_balances/adjust"), adjustWorkspaceStock);
    api.get(route("/cash_sessions/:id/review"), workspaceCashReview);
    api.get(route("/vendor/held-uploads"), listHeldReceipts);
    api.post(route("/vendor/held-uploads/:id/retry"), retryHeldReceipt);

    // Business is a singleton (SCHEMA.md §2). No list, no create, no delete —
    // the document is seeded once with a fixed business key and only settings editable.
    api.get(route("/business"), businessController.getById);
    api.put(route("/business"), businessController.update);
    api.patch(route("/business"), businessController.update);
    api.patch(route("/vendor/profile"), { bodyLimit: imageBodyLimit }, updateOwnerVendorProfile);
    api.get(route("/vendor/images"), readOwnerVendorImages);
    api.get(route("/vendor/images/targets"), readVendorImageTargets);
    api.get(route("/vendor/images/:imageId/url"), signOwnerVendorImage);
    api.post(route("/vendor/images"), { bodyLimit: imageBodyLimit }, uploadOwnerVendorImage);

    // Users. No DELETE: FR-014 deactivates via `status: "deactivated"` so the
    // account stays resolvable for its audit history.
    api.get(route("/users"), userController.getAll);
    api.get(route("/users/:id"), userController.getById);
    api.post(route("/users"), userController.create);
    api.post(route("/users/:id/invite"), sendStaffInvite);
    api.put(route("/users/:id"), userController.update);
    api.patch(route("/users/:id"), userController.update);

    mountRest(api, "/categories", categoryController);
    mountRest(api, "/products", productController);
    mountRest(api, "/menus", menuController);
    api.post(route("/menus/:id/publish"), saveMenuPublication);
    api.delete(route("/menus/:id/publication"), saveMenuPublication);
    mountRest(api, "/pricing_rules", pricingRuleController);
    api.get(route("/orders/menus"), orderController.availableMenus);
    api.get(route("/orders/activity"), orderController.activity);
    mountRest(api, "/orders", orderController);

    // Order lifecycle. NOT `mountRest` — a generic update cannot do
    // any of this: confirming assigns a counter-allocated number, decrements
    // guarded stock and freezes RULE-03 totals in one atomic unit, so it needs
    // the PostgreSQL transaction engine. These are declared after `mountRest` on
    // purpose so `/orders/:id` (the CRUD wildcard) cannot shadow them.
    api.post(route("/orders/:id/confirm"), orderController.confirm);
    api.post(route("/orders/preview"), orderController.preview);
    api.patch(route("/orders/:id/revision"), orderController.revise);
    api.post(route("/orders/:id/complete"), orderController.complete);
    api.post(route("/orders/:id/payments"), orderController.recordPayment);
    api.post(route("/orders/:id/cancel"), orderController.cancel);
    api.post(route("/orders/:id/returns"), orderController.returnItems);
    api.post(route("/orders/:id/refunds/:refund_id/settle"), orderController.settleRefund);

    // Append-only history. GET only — see mountReadOnly.
    mountReadOnly(api, "/stock_ledger", stockLedgerController);
    mountReadOnly(api, "/audit_events", auditEventController);
    mountReadOnly(api, "/devices", workspaceDevices);
    mountReadOnly(api, "/import_batches", workspaceImports);
    api.post(route("/import_batches/preview"), { bodyLimit: importBodyLimit }, previewImport);
    api.post(route("/import_batches"), { bodyLimit: importBodyLimit }, submitImport);
    api.get(route("/import_batches/:id/rows"), importReport);
    mountReadOnly(api, "/reconciliation_exceptions", workspaceExceptions);
    api.post(route("/reconciliation_exceptions/:id/resolve"), resolveWorkspaceException);
    mountReadOnly(api, "/cash_sessions", workspaceCashSessions);

    // Notifications: list + mark read. POST is refused by the controller — the
    // write comes from whichever action raised the notification, not a client.
    api.get(route("/notifications"), notificationController.getAll);
    api.get(route("/notifications/:id"), notificationController.getById);
    api.patch(route("/notifications/read-all"), notificationController.markAllRead);
    api.patch(route("/notifications/:id/read"), notificationController.markRead);
  });
};

export default registerRoutes;
