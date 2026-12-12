import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fastify from "fastify";
import { eq, getTableColumns, getTableName, is, sql, Table } from "drizzle-orm";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import { platformAdmins, vendorOwners, vendors, vendorLifecycleEvents } from "../../drizzle/parent/schema.ts";
import { business, categories, products, orders, users } from "../../drizzle/schema.ts";
import { cashSessions, dailySales, locations, notificationOutbox, paymentRecords, realtimeOutbox, reconciliationExceptions, reversals, stockBalances, stockMovements, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { hashPassword } from "../helper/password.helper.ts";
import { hashToken } from "../helper/token.helper.ts";
import { approveDevice, confirmDeviceSnapshot, createWorkspaceSnapshot, registerDevice } from "./device-setup.ts";
import { cashReview } from "./sync-cash.ts";
import { findVendorReceipt } from "./receipt-lookup.ts";
import { ClusterConnections } from "./database-address.ts";
import { connectOrganizationDatabases } from "./organization-connections.ts";
import { processVendorReceipt, receiveVendorReceipt } from "./sync-receipts.ts";
import { activateVendorOwner, changeVendorStatus, issueOwnerActivation } from "./vendor-lifecycle.ts";
import { connectParent, tradingSchema, withVendorDatabase, type ParentDb } from "./workflow-connections.ts";

async function assertPhysicalLayout(db: Pick<ParentDb, "execute">, schema: Record<string, unknown>) {
  const rows = await db.execute<{ table_name: string; column_name: string }>(sql`
    select c.relname::text as table_name, a.attname::text as column_name
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    where c.relnamespace = 'public'::regnamespace and a.attnum > 0 and not a.attisdropped
    order by c.relname, a.attnum
  `);
  for (const table of Object.values(schema).filter((value) => is(value, Table))) {
    const name = getTableName(table);
    assert.deepEqual(rows.filter((row) => row.table_name === name).map((row) => row.column_name),
      Object.values(getTableColumns(table)).map((column) => column.name), name + " physical column order");
  }
}

const testUrl = new URL(process.env.BIZLY_TEST_CLUSTER_URL ?? "postgresql://unconfigured.invalid/postgres");
assert.equal(testUrl.hostname, "127.0.0.1", "Use a disposable local fixture cluster with alpha and bravo vendors.");
const url = (name: string, role?: string) => {
  const result = new URL(testUrl);
  result.pathname = "/" + name;
  if (role) result.username = role;
  return result.toString();
};
const parent = connectParent(url("bizly"));
try {
  const db = parent.db;
  await assertPhysicalLayout(db, parentSchema);
  const [vendor] = await db.select().from(vendors).where(eq(vendors.database_name, "alpha_coffee"));
  const [bravo] = await db.select().from(vendors).where(eq(vendors.database_name, "bravo_coffee"));
  assert.ok(vendor && bravo && vendor.status === "pending");
  const organizationDatabases = connectOrganizationDatabases(new ClusterConnections(testUrl.toString()));
  try {
    const profiles = await Promise.all([vendor, bravo].map((entry) =>
      organizationDatabases.withOrganization(entry.organization_code, async (tenant) => {
        const [profile] = await tenant.select({ code: business.organization_code }).from(business);
        return profile?.code;
      })));
    assert.deepEqual(profiles, [vendor.organization_code, bravo.organization_code]);
    const results = [];
    for await (const entry of organizationDatabases.checkConnections()) results.push(entry);
    assert.deepEqual(results.map(({ databaseName, connection }) => [databaseName, connection]).sort(),
      [["alpha_coffee", "ok"], ["bravo_coffee", "ok"]]);
    await assert.rejects(organizationDatabases.withOrganization("unknown_org", async () => true), /unavailable/);
  } finally {
    await organizationDatabases.close();
  }
  const [owner] = await db.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, vendor.id));
  const [admin] = await db.select().from(platformAdmins).where(eq(platformAdmins.email, "admin@example.test"));
  assert.ok(owner && admin);
  const credentials = async (target: { database_name: string; runtime_role: string }) => url(target.database_name, target.runtime_role);
  await assert.rejects(withVendorDatabase(db, vendor.uuid, async () => credentials(bravo), async () => true), /Unexpected/);
  await assert.rejects(withVendorDatabase(db, vendor.uuid, async () => url(vendor.database_name), async () => true), /identity/);

  const token = randomUUID();
  await issueOwnerActivation(db, admin.uuid, owner.uuid, hashToken(token));
  const password = await hashPassword("local-fixture-only");
  await activateVendorOwner(db, token, password, credentials);
  await assert.rejects(activateVendorOwner(db, token, password, credentials), /Activation link/);

  const [bravoOwner] = await db.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, bravo.id));
  assert.ok(bravoOwner);

  process.env.JWT_SECRET = "disposable-db-organization-fixture";
  process.env.BIZLY_DATABASE_MODE = "registry";
  const { initializeTradingDatabase, withTradingDatabase } = await import("../../drizzle/index.ts");
  const { default: registerRoutes } = await import("../router/index.ts");
  const api = fastify();
  const apiDatabases = await initializeTradingDatabase();
  try {
    assert.equal(apiDatabases.results.filter((result) => result.connected).length, 2);
    await registerRoutes(api);
    const missingOrganization = await api.inject({
      method: "POST", url: "/api/v1/auth/sign-in", payload: { email: owner.email, password: "local-fixture-only" },
    });
    assert.equal(missingOrganization.statusCode, 400);
    const verifyCode = (customer_code: string) => api.inject({
      method: "POST", url: "/api/v1/auth/verify-customer-code", payload: { customer_code },
    });
    const verifiedCode = await verifyCode(vendor.organization_code.toUpperCase());
    assert.equal(verifiedCode.statusCode, 200, verifiedCode.body);
    assert.deepEqual(verifiedCode.json().data, [{ customer_code: vendor.organization_code }]);
    assert.equal((await verifyCode("unknown_customer")).statusCode, 404);
    const pendingCode = await verifyCode(bravo.organization_code);
    assert.equal(pendingCode.statusCode, 409, pendingCode.body);
    assert.match(pendingCode.json().message, /must activate/);
    const bravoToken = randomUUID();
    await issueOwnerActivation(db, admin.uuid, bravoOwner.uuid, hashToken(bravoToken));
    await activateVendorOwner(db, bravoToken, password, credentials);
    assert.equal((await verifyCode(bravo.organization_code)).statusCode, 200);
    const signIn = (organizationCode: string, email: string) => api.inject({
      method: "POST", url: "/api/v1/auth/sign-in",
      payload: { organization_code: organizationCode, email, password: "local-fixture-only" },
    });
    const [alphaLogin, bravoLogin] = await Promise.all([
      signIn(vendor.organization_code, owner.email), signIn(bravo.organization_code, bravoOwner.email),
    ]);
    assert.equal(alphaLogin.statusCode, 200, alphaLogin.body);
    assert.equal(bravoLogin.statusCode, 200, bravoLogin.body);
    await db.update(platformAdmins).set({ user_name: "Bizly" }).where(eq(platformAdmins.uuid, admin.uuid));
    const platformSignIn = (identifier: { user_name: string } | { email: string }) => api.inject({
      method: "POST", url: "/api/v1/platform/auth/sign-in",
      payload: { ...identifier, password: process.env.SUPER_ADMIN_PASSWORD },
    });
    const [adminByUsername, adminByEmail] = await Promise.all([
      platformSignIn({ user_name: "BIZLY" }), platformSignIn({ email: admin.email }),
    ]);
    assert.equal(adminByUsername.statusCode, 200, adminByUsername.body);
    assert.equal(adminByEmail.statusCode, 200, adminByEmail.body);
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/platform/auth/sign-in", payload: {
      user_name: "Bizly", password: process.env.SUPER_ADMIN_PASSWORD, customer_code: vendor.organization_code,
    } })).statusCode, 400);
    const [adminSession] = adminByUsername.json().data;
    const adminAccess = adminSession.access_token;
    const { verifyJwt } = await import("../helper/jwtTokenGenerater.ts");
    const platformClaims = verifyJwt(adminAccess, "access", "bizly-platform");
    assert.equal(platformClaims?.sub, admin.uuid);
    assert.equal(platformClaims?.organization_code, undefined);
    assert.equal(Math.floor(Date.parse(adminSession.logged_in_at) / 1000), platformClaims?.iat);
    assert.equal(Date.parse(adminSession.access_expires_at) / 1000, platformClaims?.exp);
    const platformProfile = (token: string) => api.inject({
      url: "/api/v1/platform/auth/me", headers: { authorization: `Bearer ${token}` },
    });
    const adminProfile = await platformProfile(adminAccess);
    assert.equal(adminProfile.statusCode, 200, adminProfile.body);
    const adminUser = adminProfile.json().data[0].user;
    assert.equal(adminUser.uuid, admin.uuid);
    assert.equal(adminUser.site_id, admin.site_id);
    assert.deepEqual(platformClaims?.user_data, adminUser);
    assert.equal(Object.hasOwn(adminUser, "password"), false);
    assert.equal((await platformProfile(alphaLogin.json().data[0].access_token)).statusCode, 401);
    assert.equal((await signIn(bravo.organization_code, owner.email)).statusCode, 401);
    const signInWithUsername = (organizationCode: string) => api.inject({
      method: "POST", url: "/api/v1/auth/sign-in",
      payload: { customer_code: organizationCode, user_name: owner.user_name.toUpperCase(), password: "local-fixture-only" },
    });
    const usernameLogin = await signInWithUsername(vendor.organization_code);
    assert.equal(usernameLogin.statusCode, 200, usernameLogin.body);
    const [usernameTokens] = usernameLogin.json().data;
    const vendorClaims = verifyJwt(usernameTokens.access_token, "access");
    assert.equal(vendorClaims?.organization_code, vendor.organization_code);
    assert.equal(vendorClaims?.user_data?.uuid, owner.uuid);
    assert.equal(vendorClaims?.user_data?.role_code, "VENDOR_OWNER");
    assert.equal(vendorClaims?.user_data?.password, undefined);
    assert.equal(vendorClaims?.user_data?.one_time_token, undefined);
    const refreshClaims = verifyJwt(usernameTokens.refresh_token, "refresh");
    assert.equal(refreshClaims?.organization_code, vendor.organization_code);
    assert.equal(refreshClaims?.user_data, undefined);
    assert.equal((await signInWithUsername(bravo.organization_code)).statusCode, 401);
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/auth/sign-in", payload: {
      customer_code: vendor.organization_code, organization_code: bravo.organization_code,
      email: owner.email, password: "local-fixture-only",
    } })).statusCode, 403);
    const [alphaSession] = alphaLogin.json().data;
    const [bravoSession] = bravoLogin.json().data;
    const profile = (token: string, hint?: string) => api.inject({
      url: "/api/v1/business",
      headers: { authorization: `Bearer ${token}`, ...(hint ? { "x-organization-code": hint } : {}) },
    });
    assert.equal((await profile(adminAccess)).statusCode, 401);
    const settings = await api.inject({ method: "PATCH", url: "/api/v1/business",
      headers: { authorization: `Bearer ${alphaSession.access_token}` }, payload: { currency_code: "inr" } });
    assert.equal(settings.statusCode, 200, settings.body);
    assert.equal(settings.json().message, "Business updated successfully");
    assert.equal(settings.json().data[0].currency_code, "INR");
    assert.equal(settings.json().pagination, undefined);
    const [alphaProfile, bravoProfile] = await Promise.all([
      profile(alphaSession.access_token), profile(bravoSession.access_token),
    ]);
    assert.equal(alphaProfile.json().data[0].organization_code, vendor.organization_code);
    assert.equal(bravoProfile.json().data[0].organization_code, bravo.organization_code);
    assert.equal((await profile(alphaSession.access_token, bravo.organization_code)).statusCode, 403);
    const rotated = await api.inject({ method: "POST", url: "/api/v1/auth/refresh", payload: { refresh_token: bravoSession.refresh_token } });
    assert.equal(rotated.statusCode, 200, rotated.body);
    const [rotatedSession] = rotated.json().data;
    assert.equal(rotatedSession.logged_in_at, bravoSession.logged_in_at);
    assert.equal(Date.parse(rotatedSession.access_expires_at) / 1000, verifyJwt(rotatedSession.access_token, "access")?.exp);
    assert.equal((await profile(rotatedSession.access_token)).json().data[0].organization_code, bravo.organization_code);
  } finally {
    await api.close();
    await apiDatabases.close();
  }

  const { default: RestController, RequestError } = await import("../helper/rest.controller.ts");
  await withVendorDatabase(db, vendor.uuid, credentials, async (trading) => {
    const calls: string[] = [];
    const controller = new RestController(categories, {
      resource: "categories", writable: ["name"], softDelete: categories.is_deleted,
      filter: () => eq(categories.is_active, true),
      preSave(values, operation, { existing }) {
        calls.push(`pre:${operation}`);
        if (operation !== "create") assert.equal(existing?.name, "Hooks: initial");
        if (values.name) values.name = "Hooks: " + values.name;
      },
      postSave(row, operation, { tx }) {
        calls.push(`post:${operation}`);
        if (operation === "delete") assert.equal(row.is_deleted, true);
        if (row.name === "Hooks: rollback") throw new RequestError("Rollback test", 409);
        return tx.select().from(categories).where(eq(categories.uuid, row.uuid)).then(([stored]) => {
          assert.equal(stored?.name, row.name);
        });
      },
    });
    const app = fastify();
    app.post("/", controller.create);
    app.patch("/:id", controller.update);
    app.delete("/:id", controller.remove);
    try {
      await withTradingDatabase(trading, vendor.organization_code, async () => {
        const created = await app.inject({ method: "POST", url: "/", payload: { name: "initial" } });
        assert.equal(created.statusCode, 201, created.body);
        const { uuid } = created.json().data[0];
        const failed = await app.inject({ method: "PATCH", url: `/${uuid}`, payload: { name: "rollback" } });
        assert.equal(failed.statusCode, 409, failed.body);
        await trading.update(categories).set({ is_active: false }).where(eq(categories.uuid, uuid));
        assert.equal((await app.inject({ method: "DELETE", url: `/${uuid}` })).statusCode, 404);
        await trading.update(categories).set({ is_active: true }).where(eq(categories.uuid, uuid));
        const removed = await app.inject({ method: "DELETE", url: `/${uuid}` });
        assert.equal(removed.statusCode, 200, removed.body);
        assert.equal((await app.inject({ method: "DELETE", url: `/${uuid}` })).statusCode, 404);
        assert.deepEqual(calls, ["pre:create", "post:create", "pre:update", "post:update", "pre:delete", "post:delete"]);
      });
    } finally {
      await app.close();
    }
  });

  const { location, product, staff } = await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    await assertPhysicalLayout(tenant, tradingSchema);
    const [location] = await tenant.select().from(locations).where(eq(locations.is_default, true));
    assert.ok(location);
    const [product] = await tenant.insert(products).values({ name: "Coffee", price_minor: 100, track_inventory: true })
      .returning();
    const [staff] = await tenant.insert(users).values({
      name: "Cashier", email: "staff@example.test", role_code: "VENDOR_STAFF", status: "active",
      locations: [{ id: location.uuid, name: location.name }],
    }).returning();
    assert.ok(product && staff);
    return { location, product, staff };
  });

  const [a, b] = await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    const a = await registerDevice(tenant, owner.uuid, location.uuid, "Till One");
    const b = await registerDevice(tenant, staff.uuid, location.uuid, "Till Two");
    const until = new Date(Date.now() + 86400000);
    await approveDevice(tenant, owner.uuid, a.uuid, [owner.uuid], until);
    await approveDevice(tenant, owner.uuid, b.uuid, [staff.uuid], until);
    const snapshot = await createWorkspaceSnapshot(tenant, owner.uuid, location.uuid);
    assert.deepEqual((snapshot.payload.settings as { payment_methods: string[] }).payment_methods, ["Cash", "UPI", "Card"]);
    await assert.rejects(confirmDeviceSnapshot(tenant, a.uuid, owner.uuid, randomUUID()), /current snapshot/);
    await confirmDeviceSnapshot(tenant, a.uuid, owner.uuid, snapshot.uuid);
    await confirmDeviceSnapshot(tenant, b.uuid, staff.uuid, snapshot.uuid);
    return [a, b];
  });

  const base = Date.now() + 1000;
  const ownerTill = { deviceUuid: a!.uuid, userUuid: owner.uuid };
  const staffTill = { deviceUuid: b!.uuid, userUuid: staff.uuid };
  type Kind = Parameters<typeof receiveVendorReceipt>[4]["kind"];
  const event = (reference: string, sequence: number, time: number, kind: Kind, payload: Record<string, unknown>) => ({
    reference, sequence, version: 1, occurredAt: new Date(base + time * 1000).toISOString(), kind, payload,
  });
  const receive = (binding: typeof ownerTill, record: ReturnType<typeof event>) => receiveVendorReceipt(db, vendor.uuid, credentials, binding, record);
  const processReceipt = (binding: typeof ownerTill) => processVendorReceipt(db, vendor.uuid, credentials, binding.deviceUuid);
  async function upload(binding: typeof ownerTill, record: ReturnType<typeof event>) {
    assert.equal((await receive(binding, record)).status, "received");
    assert.equal((await processReceipt(binding))?.status, "applied", record.reference);
  }
  const sale = (number: string, qty: number) => ({
    orderUuid: randomUUID(), number, orderType: "take_away", currencyCode: "INR", currencyExponent: 2,
    items: [{ uuid: randomUUID(), productUuid: product.uuid, name: "Coffee", quantity: qty, unitPriceMinor: 100, totalMinor: 100 * qty }],
    totals: { subtotal: 100 * qty, discount: 0, taxableBase: 100 * qty, tax: 0, charges: 0, grand: 100 * qty },
  });
  const stock = () => withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    const [balance] = await tenant.select().from(stockBalances);
    return balance?.quantity;
  });

  await upload(ownerTill, event("opening-stock", 1, 1, "stock_count", { productUuid: product.uuid, counted: 10, reason: "Opening" }));
  const ownerSale = sale("TILL-A-1", 7);
  const staffSale = sale("TILL-B-1", 7);
  const offlineSale = event("sale-b", 1, 3, "sale", staffSale);
  assert.equal(await findVendorReceipt(db, vendor.uuid, credentials, staff.uuid, staffSale.orderUuid), undefined);
  await upload(staffTill, offlineSale);
  assert.equal((await findVendorReceipt(db, vendor.uuid, credentials, staff.uuid, staffSale.orderUuid))?.number, staffSale.number);
  assert.equal(await findVendorReceipt(db, bravo.uuid, credentials, staff.uuid, staffSale.orderUuid), undefined);
  assert.equal(await findVendorReceipt(db, vendor.uuid, credentials, admin.uuid, staffSale.orderUuid), undefined);
  await upload(ownerTill, event("sale-a", 2, 2, "sale", ownerSale));
  assert.equal(await stock(), -4);
  assert.deepEqual(await receive(staffTill, offlineSale), { reference: "sale-b", status: "applied", duplicate: true });

  await upload(ownerTill, event("new-count", 3, 8, "stock_count", { productUuid: product.uuid, counted: 6, reason: "Count" }));
  await upload(ownerTill, event("late-stock", 4, 7, "stock_movement", { productUuid: product.uuid, delta: 2, reason: "Late delivery already counted" }));
  assert.equal(await stock(), 6);
  await upload(ownerTill, event("later-stock", 5, 9, "stock_movement", { productUuid: product.uuid, delta: 1, reason: "Delivery after count" }));
  assert.equal(await stock(), 7);

  await upload(staffTill, event("drawer-b", 2, 10, "cash_open", { drawer: "B", openingMinor: 100 }));
  await upload(staffTill, event("pay-b", 3, 11, "payment", {
    orderUuid: staffSale.orderUuid, method: "Cash", amountMinor: 800, changeMinor: 100, cashSession: "drawer-b",
  }));
  await upload(staffTill, event("complete-b", 4, 12, "complete", { orderUuid: staffSale.orderUuid }));
  await upload(staffTill, event("close-b", 5, 13, "cash_close", { session: "drawer-b", countedMinor: 790 }));
  await upload(ownerTill, event("cancel-a", 6, 14, "cancel", { orderUuid: ownerSale.orderUuid, reason: "Cancelled", restock: true }));
  assert.equal(await stock(), 14);

  const returned = event("return-b", 6, 15, "return", {
    orderUuid: staffSale.orderUuid, reason: "Refund request",
    items: [{ lineUuid: staffSale.items[0]!.uuid, quantity: 1, restock: true }],
  });
  // A real receipt must remain available even when review is required.
  assert.equal((await receive(staffTill, returned)).status, "received");
  assert.equal((await processReceipt(staffTill))?.status, "needs_attention");

  const ownerPaid = sale("TILL-A-2", 2);
  await upload(ownerTill, event("sale-paid", 7, 16, "sale", ownerPaid));
  await upload(ownerTill, event("pay-a", 8, 17, "settlement", { orderUuid: ownerPaid.orderUuid, method: "upi" }));
  const paidBill = await findVendorReceipt(db, vendor.uuid, credentials, owner.uuid, ownerPaid.orderUuid);
  assert.equal(paidBill?.settlementStatus, "paid");
  assert.deepEqual(paidBill?.paymentMethods, ["UPI"]);
  await upload(ownerTill, event("complete-a", 9, 18, "complete", { orderUuid: ownerPaid.orderUuid }));
  await upload(ownerTill, event("return-a", 10, 19, "return", {
    orderUuid: ownerPaid.orderUuid, reason: "One returned", items: [{ lineUuid: ownerPaid.items[0]!.uuid, quantity: 1, restock: true }],
  }));
  assert.equal(await stock(), 13);
  const excessive = event("return-over", 11, 20, "return", {
    orderUuid: ownerPaid.orderUuid, reason: "Too many",
    items: [{ lineUuid: ownerPaid.items[0]!.uuid, quantity: 2, restock: true }],
  });
  await receive(ownerTill, excessive);
  assert.equal((await processReceipt(ownerTill))?.status, "needs_attention");
  assert.equal(await stock(), 13);
  const conflict = event("sale-a", 12, 21, "sale", ownerSale);
  assert.equal((await receive(ownerTill, conflict)).status, "needs_attention");
  assert.equal((await processReceipt(ownerTill))?.status, "needs_attention");
  await upload(ownerTill, event("after-conflict", 13, 22, "stock_movement", { productUuid: product.uuid, delta: 1, reason: "Correction" }));
  assert.equal(await stock(), 14);

  await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    const [session] = await tenant.select().from(cashSessions).where(eq(cashSessions.reference, "drawer-b"));
    const blind = await cashReview(tenant, session!.uuid, staff.uuid);
    const full = await cashReview(tenant, session!.uuid, owner.uuid);
    assert.equal(Object.hasOwn(blind, "expectedMinor"), false);
    assert.equal("expectedMinor" in full ? full.expectedMinor : null, 800);
    assert.equal("differenceMinor" in full ? full.differenceMinor : null, -10);
    const refundRows = await tenant.select().from(reversals);
    assert.deepEqual(refundRows.map((row) => row.refund_due_minor).sort((a, b) => a - b), [0, 100]);
    const paymentRows = await tenant.select().from(paymentRecords);
    assert.equal(paymentRows.length, 2);
    assert.equal(paymentRows.find((row) => row.order_id === ownerPaid.orderUuid)?.method, "UPI");
    assert.equal(paymentRows.find((row) => row.order_id === staffSale.orderUuid)?.method, "Cash");
    const liveUpdates = await tenant.select({ status: realtimeOutbox.status, location: realtimeOutbox.location_id })
      .from(realtimeOutbox).innerJoin(syncReceipts, eq(syncReceipts.uuid, realtimeOutbox.receipt_id))
      .where(eq(syncReceipts.reference, offlineSale.reference)).orderBy(realtimeOutbox.id);
    assert.deepEqual(liveUpdates, [{ status: "received", location: location.uuid }, { status: "applied", location: location.uuid }]);
    const [failedEmail] = await tenant.insert(notificationOutbox).values({
      recipient_id: owner.uuid, event_key: "test.failed-mail", channel: "email", payload: {},
      attempts: 3, failed_at: new Date(), last_error_code: "ETIMEDOUT",
    }).returning();
    await assert.rejects(tenant.update(notificationOutbox).set({ delivered_at: new Date() })
      .where(eq(notificationOutbox.id, failedEmail!.id)), (error: unknown) =>
      error instanceof Error && error.cause instanceof Error && "constraint_name" in error.cause &&
      error.cause.constraint_name === "notification_outbox_terminal_check");
    assert.equal((await tenant.select().from(reconciliationExceptions).where(eq(reconciliationExceptions.kind, "negative_stock"))).length, 1);
    const [cancelled] = await tenant.select().from(orders).where(eq(orders.uuid, ownerSale.orderUuid));
    assert.equal(cancelled?.status, "cancelled");
    const [summary] = await tenant.select().from(dailySales);
    assert.deepEqual([summary?.sales_minor, summary?.reversed_minor], [1600, 800]);
    assert.ok((await tenant.select().from(stockMovements)).length >= 6);
  });

  await changeVendorStatus(db, vendor.uuid, admin.uuid, "suspend", "Pilot test");
  const held = event("held-after-suspension", 14, 23, "stock_movement", { productUuid: product.uuid, delta: 20, reason: "Waiting movement" });
  assert.equal((await receive(ownerTill, held)).status, "needs_attention");
  await processReceipt(ownerTill);
  assert.equal(await stock(), 14);
  const now = new Date();
  await changeVendorStatus(db, vendor.uuid, admin.uuid, "delete", "Pilot delete", now);
  await assert.rejects(changeVendorStatus(db, vendor.uuid, admin.uuid, "restore", "Too late",
    new Date(now.getTime() + 31 * 86400000)), /current state/);
  assert.equal(await changeVendorStatus(db, vendor.uuid, admin.uuid, "restore", "Restore within window", now), "suspended");
  assert.equal((await db.select().from(vendorLifecycleEvents).where(eq(vendorLifecycleEvents.vendor_id, vendor.id))).length, 4);
  console.log("Database E2E passed: activation, device readiness, ordered receipts, stock, reversal, blind cash close, reporting, and lifecycle holds.");
} finally {
  await parent.close();
}
