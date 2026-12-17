import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, verify } from "node:crypto";
import fastify from "fastify";
import ExcelJS from "exceljs";
import { eq, getTableColumns, getTableName, is, sql, Table } from "drizzle-orm";
import * as parentSchema from "../../drizzle/parent/schema.ts";
import { platformAdmins, vendorOwners, vendors, vendorLifecycleEvents } from "../../drizzle/parent/schema.ts";
import { auditEvents, business, categories, menus, notifications, pricingRules, products, orders, userAuthTokens, users } from "../../drizzle/schema.ts";
import { cashSessions, dailySales, devices, deviceUsers, locations, notificationOutbox, paymentRecords, realtimeOutbox, reconciliationExceptions, reversals, stockBalances, stockMovements, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { hashPassword } from "../helper/password.helper.ts";
import { hashToken } from "../helper/token.helper.ts";
import { approveDevice, confirmDeviceSnapshot, createWorkspaceSnapshot, readDeviceSnapshot, refreshDeviceSnapshots, registerDevice } from "./device-setup.ts";
import { cashReview } from "./sync-cash.ts";
import { findVendorReceipt } from "./receipt-lookup.ts";
import { deliverAccountLinks, deliverInboxNotifications, publishReceiptUpdates } from "./workflow-delivery.ts";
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
    const bearerHeaders = (token: string) => {
      const claims = verifyJwt(token, "access");
      return {
        authorization: `Bearer ${token}`,
        ...(claims?.vendor_id ? { "x-user-id": claims.sub, "x-client-id": claims.vendor_id } : {}),
      };
    };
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
    assert.equal(vendorClaims?.vendor_id, vendor.uuid);
    assert.equal(vendorClaims?.vendor_name, "Alpha Coffee");
    assert.equal(usernameTokens.vendor_id, vendor.uuid);
    assert.equal(usernameTokens.vendor_name, "Alpha Coffee");
    assert.equal(vendorClaims?.user_data?.uuid, owner.uuid);
    assert.equal(vendorClaims?.user_data?.role_code, "VENDOR_OWNER");
    assert.equal(vendorClaims?.user_data?.password, undefined);
    assert.equal(vendorClaims?.user_data?.one_time_token, undefined);
    const refreshClaims = verifyJwt(usernameTokens.refresh_token, "refresh");
    assert.equal(refreshClaims?.organization_code, vendor.organization_code);
    assert.equal(refreshClaims?.user_data, undefined);
    assert.equal(refreshClaims?.vendor_name, undefined);
    await withVendorDatabase(db, vendor.uuid, credentials, trading => trading.update(userAuthTokens)
      .set({ last_activity_at: new Date(Date.now() - 31 * 60_000) })
      .where(eq(userAuthTokens.refresh_token_hash, hashToken(usernameTokens.refresh_token))));
    assert.equal((await api.inject({ url: "/api/v1/business", headers: bearerHeaders(usernameTokens.access_token) })).statusCode, 401);
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/auth/refresh",
      payload: { refresh_token: usernameTokens.refresh_token },
    })).statusCode, 401);
    const [legacy] = (await signInWithUsername(vendor.organization_code)).json().data;
    await withVendorDatabase(db, vendor.uuid, credentials, trading => trading.update(userAuthTokens)
      .set({ last_activity_at: null })
      .where(eq(userAuthTokens.refresh_token_hash, hashToken(legacy.refresh_token))));
    assert.equal((await api.inject({ url: "/api/v1/business", headers: bearerHeaders(legacy.access_token) })).statusCode, 401);
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/auth/refresh",
      payload: { refresh_token: legacy.refresh_token },
    })).statusCode, 401);
    const [revoked] = (await signInWithUsername(vendor.organization_code)).json().data;
    const revoke = (all_sessions = false) => api.inject({ method: "POST", url: "/api/v1/auth/revoke",
      payload: { access_token: revoked.access_token, all_sessions },
    });
    assert.equal((await revoke()).statusCode, 200);
    assert.equal((await revoke(true)).statusCode, 401);
    assert.equal((await api.inject({ url: "/api/v1/business", headers: bearerHeaders(revoked.access_token) })).statusCode, 401);
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/auth/refresh",
      payload: { refresh_token: revoked.refresh_token },
    })).statusCode, 401);
    assert.equal((await signInWithUsername(bravo.organization_code)).statusCode, 401);
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/auth/sign-in", payload: {
      customer_code: vendor.organization_code, organization_code: bravo.organization_code,
      email: owner.email, password: "local-fixture-only",
    } })).statusCode, 403);
    const [alphaSession] = alphaLogin.json().data;
    const [bravoSession] = bravoLogin.json().data;
    const profile = (token: string, hint?: string) => api.inject({
      url: "/api/v1/business",
      headers: { ...bearerHeaders(token), ...(hint ? { "x-organization-code": hint } : {}) },
    });
    assert.equal((await profile(adminAccess)).statusCode, 401);
    const settings = await api.inject({ method: "PATCH", url: "/api/v1/business",
      headers: bearerHeaders(alphaSession.access_token), payload: { currency_code: "inr" } });
    assert.equal(settings.statusCode, 200, settings.body);
    assert.equal(settings.json().message, "Business updated successfully");
    assert.equal(settings.json().data[0].currency_code, "INR");
    assert.equal(settings.json().pagination, undefined);
    const headers = bearerHeaders(alphaSession.access_token);
    for (const mismatched of [
      { "x-user-id": undefined }, { "x-client-id": undefined },
      { "x-user-id": randomUUID() }, { "x-client-id": bravo.uuid },
    ]) {
      const identity = Object.fromEntries(Object.entries({ ...headers, ...mismatched }).filter(([, value]) => value !== undefined));
      const denied = await api.inject({ url: "/api/v1/business", headers: identity });
      assert.equal(denied.statusCode, 401, denied.body);
    }
    const listSites = await api.inject({ url: "/api/v1/locations", headers });
    const [existingSite] = listSites.json().data;
    const renamed = await api.inject({ method: "PATCH", url: "/api/v1/locations/" + existingSite.uuid,
      headers, payload: { name: "Main Counter" } });
    assert.equal(renamed.statusCode, 200, renamed.body);
    assert.equal((await db.select().from(parentSchema.vendorSites)
      .where(eq(parentSchema.vendorSites.location_uuid, existingSite.uuid)))[0]?.name, "Main Counter");
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/locations", headers,
      payload: { name: "Second counter", code: "LOC02" } })).statusCode, 409);
    const analytics = await api.inject({ url: "/api/v1/analytics", headers });
    assert.equal(analytics.statusCode, 200, analytics.body);
    assert.deepEqual(analytics.json().data, []);
    await withVendorDatabase(db, vendor.uuid, credentials, async trading => {
      const event = { actor: { id: owner.uuid, name: "Fixture Auditor", role: "VENDOR_OWNER" },
        action: "fixture.audit", entity: { type: "test", id: randomUUID() } };
      await trading.insert(auditEvents).values([
        { ...event, created_time: new Date("2026-01-02T00:00:00Z") },
        { ...event, created_time: new Date("2026-01-02T23:59:59Z") },
        { ...event, created_time: new Date("2026-01-03T00:00:00Z") },
        { ...event, action: "fixture.unrelated", created_time: new Date("2026-01-02T10:00:00Z") },
      ]);
    });
    const auditUrl = "/api/v1/audit_events?from=2026-01-02&through=2026-01-02&actor=auditor&action=fixture.audit&limit=1";
    const firstAuditPage = await api.inject({ url: auditUrl, headers });
    const secondAuditPage = await api.inject({ url: auditUrl + "&page=2", headers });
    assert.equal(firstAuditPage.statusCode, 200, firstAuditPage.body);
    assert.equal(secondAuditPage.statusCode, 200, secondAuditPage.body);
    assert.equal(firstAuditPage.json().data[0]?.created_time, "2026-01-02T23:59:59.000Z");
    assert.equal(secondAuditPage.json().data[0]?.created_time, "2026-01-02T00:00:00.000Z");
    const bravoAudit = await api.inject({ url: auditUrl, headers: bearerHeaders(bravoSession.access_token) });
    assert.equal(bravoAudit.statusCode, 200, bravoAudit.body);
    assert.deepEqual(bravoAudit.json().data, []);
    assert.equal((await api.inject({ url: "/api/v1/audit_events?from=2026-02-30", headers })).statusCode, 400);
    const device = await api.inject({ method: "POST", url: "/api/v1/devices", headers,
      payload: { name: "API Test Till", location_uuid: existingSite.uuid } });
    assert.equal(device.statusCode, 200, device.body);
    const [apiTill] = device.json().data;
    const tooLong = await api.inject({ method: "POST", url: `/api/v1/devices/${apiTill.uuid}/approve`, headers,
      payload: { user_uuids: [owner.uuid], offline_until: new Date(Date.now() + 8 * 86400000).toISOString() } });
    assert.equal(tooLong.statusCode, 409, tooLong.body);
    const approved = await api.inject({ method: "POST", url: `/api/v1/devices/${apiTill.uuid}/approve`, headers,
      payload: { user_uuids: [owner.uuid], offline_until: new Date(Date.now() + 86400000).toISOString() } });
    assert.equal(approved.statusCode, 200, approved.body);
    const published = await api.inject({ method: "POST", url: "/api/v1/workspace/snapshots", headers,
      payload: { location_uuid: existingSite.uuid } });
    assert.equal(published.statusCode, 200, published.body);
    const downloaded = await api.inject({ url: `/api/v1/devices/${apiTill.uuid}/snapshot`, headers });
    assert.equal(downloaded.statusCode, 200, downloaded.body);
    const [snapshot] = downloaded.json().data;
    const mintDeviceGrant = () => api.inject({ method: "POST", url: "/api/v1/vendor/device-grants", headers,
      payload: { device_uuid: apiTill.uuid } });
    assert.equal((await mintDeviceGrant()).statusCode, 403);
    const acknowledge = () => api.inject({ method: "POST", url: `/api/v1/devices/${apiTill.uuid}/snapshot/acknowledge`,
      headers, payload: { snapshot_uuid: snapshot.uuid } });
    assert.equal((await acknowledge()).statusCode, 200);
    const readyAt = await withVendorDatabase(db, vendor.uuid, credentials, async tx =>
      (await tx.select().from(devices).where(eq(devices.uuid, apiTill.uuid)))[0]?.ready_at);
    assert.equal((await acknowledge()).statusCode, 200);
    assert.deepEqual(await withVendorDatabase(db, vendor.uuid, credentials, async tx =>
      (await tx.select().from(devices).where(eq(devices.uuid, apiTill.uuid)))[0]?.ready_at), readyAt);
    const deniedDevice = await api.inject({ url: `/api/v1/devices/${apiTill.uuid}/snapshot`,
      headers: bearerHeaders(bravoSession.access_token) });
    assert.equal(deniedDevice.statusCode, 404);
    const grant = await mintDeviceGrant();
    assert.equal(grant.statusCode, 200, grant.body);
    const deviceHeaders = { "x-device-grant": grant.json().data[0].device_grant };
    const lifecycleHeaders = { "x-device-grant": grant.json().data[0].lifecycle_grant };
    assert.equal((await api.inject({ url: "/api/v1/device/lifecycle", headers: lifecycleHeaders })).json().data[0].status, "active");
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/device/receipts", headers: lifecycleHeaders, payload: {} })).statusCode, 401);
    const uploadAt = new Date().toISOString();
    const uploadReceipt = (reference: string, sequence: number, kind: string, payload: object) =>
      api.inject({ method: "POST", url: "/api/v1/device/receipts", headers: deviceHeaders,
        payload: { reference, sequence, kind, version: 1, occurredAt: uploadAt, payload } });
    assert.equal((await uploadReceipt("api-float", 2, "cash_movement", { session: "api-drawer",
      direction: "in", amountMinor: 50, reason: "Float top-up" })).json().data[0].status, "received");
    assert.equal((await uploadReceipt("api-drawer", 1, "cash_open", {
      drawer: "API", openingMinor: 300 })).json().data[0].status, "applied");
    const acknowledgement = await api.inject({ url: "/api/v1/device/receipts/api-float", headers: deviceHeaders });
    assert.equal(acknowledgement.statusCode, 200, acknowledgement.body);
    assert.equal(acknowledgement.json().data[0].status, "applied");
    await withVendorDatabase(db, vendor.uuid, credentials, trading => trading.update(deviceUsers)
      .set({ offline_until: new Date(Date.now() - 1000) }).where(eq(deviceUsers.device_id, apiTill.uuid)));
    assert.equal((await api.inject({ url: "/api/v1/device/lifecycle", headers: lifecycleHeaders })).json().data[0].status, "read_only");
    assert.equal((await api.inject({ url: `/api/v1/devices/${apiTill.uuid}/snapshot`, headers })).statusCode, 404);
    const expiredUpload = await api.inject({
      method: "POST", url: "/api/v1/device/receipts", headers: deviceHeaders,
      payload: { reference: "expired-drawer", sequence: 3, kind: "cash_open", version: 1,
        occurredAt: new Date().toISOString(), payload: { drawer: "Expired", openingMinor: 300 } },
    });
    assert.equal(expiredUpload.json().data[0].status, "needs_attention");
    await withVendorDatabase(db, vendor.uuid, credentials, trading => trading.update(deviceUsers)
      .set({ revoked_at: new Date() }).where(eq(deviceUsers.device_id, apiTill.uuid)));
    assert.equal((await api.inject({ url: "/api/v1/device/lifecycle", headers: lifecycleHeaders })).json().data[0].status, "suspended");
    assert.equal((await api.inject({ url: "/api/v1/device/receipts/api-float", headers: deviceHeaders })).statusCode, 404);
    assert.equal((await mintDeviceGrant()).statusCode, 404);
    assert.equal((await api.inject({ method: "PATCH", url: `/api/v1/devices/${apiTill.uuid}/status`,
      headers, payload: { status: "suspended" } })).statusCode, 200);
    assert.equal((await api.inject({ url: "/api/v1/device/lifecycle", headers: deviceHeaders })).json().data[0].status, "suspended");
    const signing = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    process.env.SUPABASE_REALTIME_URL = "https://realtime.example.test";
    process.env.SUPABASE_REALTIME_PUBLISHABLE_KEY = "sb_publishable_fixture";
    process.env.SUPABASE_REALTIME_SIGNING_JWK = JSON.stringify({ ...signing.privateKey.export({ format: "jwk" }), kid: "fixture" });
    const realtimeAccess = (token: string) => api.inject({ method: "POST", url: "/api/v1/realtime/token",
      headers: bearerHeaders(token), payload: { location_uuid: existingSite.uuid } });
    const realtime = await realtimeAccess(alphaSession.access_token);
    assert.equal(realtime.statusCode, 200, realtime.body);
    const [realtimeGrant] = realtime.json().data;
    const [header, claims, signature] = (realtimeGrant.token as string).split(".");
    assert.ok(verify("sha256", Buffer.from(header + "." + claims), { key: signing.publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(signature!, "base64url")));
    const decoded = JSON.parse(Buffer.from(claims!, "base64url").toString());
    assert.equal(decoded.exp - decoded.iat, 300);
    assert.deepEqual(decoded.bizly_topics, [`vendor:${vendor.uuid}:location:${existingSite.uuid}`]);
    assert.equal((await realtimeAccess(bravoSession.access_token)).statusCode, 404);
    delete process.env.SUPABASE_REALTIME_SIGNING_JWK;
    delete process.env.SUPABASE_REALTIME_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_REALTIME_URL;
    const product = await api.inject({ method: "POST", url: "/api/v1/products", headers,
      payload: { name: "Public menu fixture", price_minor: 450, sku: "PRIVATE-MENU-SKU" } });
    assert.equal(product.statusCode, 201, product.body);
    const [menuProduct] = product.json().data;
    const menu = await api.inject({ method: "POST", url: "/api/v1/menus", headers,
      payload: { name: "Public fixture", items: [{ product_id: menuProduct.uuid, name: menuProduct.name, price_minor: 400 }] } });
    assert.equal(menu.statusCode, 201, menu.body);
    const [menuRow] = menu.json().data;
    const menuPath = `/api/v1/menus/${menuRow.uuid}`;
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/menus", headers,
      payload: { name: "Empty active menu", is_active: true, items: [] } })).statusCode, 409);
    assert.equal((await api.inject({ method: "PATCH", url: menuPath, headers,
      payload: { items: [] } })).statusCode, 409);
    assert.equal((await api.inject({ method: "PATCH", url: menuPath, headers,
      payload: { description: "Edited fixture" } })).statusCode, 200);
    assert.equal((await api.inject({ method: "POST", url: "/api/v1/products", headers,
      payload: { name: "Rejected fixture", price_minor: 450, categories: "invalid" } })).statusCode, 400);
    const inbox = await api.inject({ url: "/api/v1/notifications", headers });
    assert.equal(inbox.statusCode, 200, inbox.body);
    const catalogNotices = (inbox.json().data as Array<typeof notifications.$inferSelect>)
      .filter(notice => notice.type === "menu_created" || notice.type === "product_created");
    assert.deepEqual(catalogNotices.sort((a, b) => a.type.localeCompare(b.type))
      .map(({ text, ref, created_by, read_at }) => ({ text, ref, created_by, read_at })), [
      { text: "You created menu “Public fixture”.", ref: { kind: "menu", id: menuRow.uuid }, created_by: owner.uuid, read_at: null },
      { text: "You created product “Public menu fixture”.", ref: { kind: "product", id: menuProduct.uuid }, created_by: owner.uuid, read_at: null },
    ]);
    assert.equal((await api.inject({ url: `/api/v1/notifications/${catalogNotices[0]!.uuid}`,
      headers: bearerHeaders(bravoSession.access_token) })).statusCode, 404);
    const publication = await api.inject({ method: "POST", url: menuPath + "/publish", headers });
    assert.equal(publication.statusCode, 200, publication.body);
    const [publicLink] = publication.json().data;
    const publicMenu = await api.inject(publicLink.public_path);
    assert.equal(publicMenu.statusCode, 200, publicMenu.body);
    assert.deepEqual(publicMenu.json().data, [{ name: "Public menu fixture", description: null, price_minor: 400, image_url: null }]);
    assert.equal((await api.inject({ method: "DELETE", url: menuPath + "/publication", headers })).statusCode, 200);
    assert.equal((await api.inject(publicLink.public_path)).statusCode, 404);
    const replacement = await api.inject({ method: "POST", url: menuPath + "/publish", headers });
    assert.equal(replacement.statusCode, 200, replacement.body);
    const deactivate = await api.inject({ method: "PATCH", url: menuPath, headers, payload: { is_active: false } });
    assert.equal(deactivate.statusCode, 200, deactivate.body);
    assert.equal(deactivate.json().data[0].is_published, false);
    assert.equal((await api.inject(replacement.json().data[0].public_path)).statusCode, 404);
    const reactivate = await api.inject({ method: "PATCH", url: menuPath, headers, payload: { is_active: true } });
    assert.equal(reactivate.statusCode, 200, reactivate.body);
    assert.equal(reactivate.json().data[0].is_published, false);
    const submitFile = (filename: string, entity: string, file: Buffer) => api.inject({
      method: "POST", url: "/api/v1/import_batches", headers,
      payload: { filename, entity, content: file.toString("base64") },
    });
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Categories");
    sheet.addRow(["name", "active"]);
    sheet.addRow(["Imported snacks", "true"]);
    sheet.addRow(["Broken category", "maybe"]);
    const workbookFile = Buffer.from(await workbook.xlsx.writeBuffer());
    const result = await submitFile("categories.xlsx", "categories", workbookFile);
    assert.equal(result.statusCode, 201, result.body);
    const [batch] = result.json().data;
    assert.deepEqual([batch.total, batch.failed], [2, 1]);
    assert.equal(batch.rows[1].error, "Invalid active.");
    const report = await api.inject({ url: `/api/v1/import_batches/${batch.uuid}/rows`, headers });
    assert.equal(report.json().data.length, 2);
    assert.equal((await submitFile("categories.xlsx", "categories", workbookFile)).json().data[0].uuid, batch.uuid);
    const invalid = await submitFile("categories.csv", "categories", Buffer.from("description\nInvalid header\n"));
    assert.equal(invalid.statusCode, 400, invalid.body);
    const catalogImport = await submitFile("products.csv", "products",
      Buffer.from('name,price,sku,category\n"Snack, salted",12.34,IMPORT-SNACK,Imported snacks\nToo precise,12.345,IMPORT-BAD,Imported snacks\n'));
    assert.equal(catalogImport.statusCode, 201, catalogImport.body);
    assert.equal(catalogImport.json().data[0].failed, 1);
    const imported = await api.inject({ url: "/api/v1/products?q=IMPORT-SNACK", headers });
    assert.equal(imported.json().data[0].price_minor, 1234);

    const invitedEmail = "invited-workflow@example.test";
    const invitedStaff = await api.inject({ method: "POST", url: "/api/v1/users", headers,
      payload: { name: "Invited staff", email: invitedEmail, user_name: "invited_workflow", role_code: "VENDOR_STAFF",
        status: "invited", locations: [{ id: existingSite.uuid, name: existingSite.name }] } });
    assert.equal(invitedStaff.statusCode, 201, invitedStaff.body);
    const invitedUuid = invitedStaff.json().data[0].uuid;
    assert.equal((await api.inject({ method: "POST", url: `/api/v1/users/${invitedUuid}/invite`, headers })).statusCode, 200);
    const accountLinks: string[] = [];
    const deliverLinks = () => withVendorDatabase(db, vendor.uuid, credentials, tenant =>
      deliverAccountLinks(tenant, new Date(), "https://example.test", async mail => {
        assert.equal(mail.to, invitedEmail);
        accountLinks.push(mail.text.match(/https:\/\/\S+/)![0]);
      }));
    await deliverLinks();
    const finish = (path: string, link: string, password: string, customer_code = vendor.organization_code) =>
      api.inject({ method: "POST", url: "/api/v1/auth/" + path,
        payload: { customer_code, token: new URL(link).hash.slice(1), password } });
    const accepted = await finish("activate-staff", accountLinks[0]!, "LocalInviteFixture!26");
    assert.equal(accepted.statusCode, 200, accepted.body);
    assert.equal((await finish("activate-staff", accountLinks[0]!, "LocalInviteFixture!26")).statusCode, 400);
    const staffLogin = await api.inject({ method: "POST", url: "/api/v1/auth/sign-in",
      payload: { customer_code: vendor.organization_code, email: invitedEmail, password: "LocalInviteFixture!26" } });
    assert.equal(staffLogin.statusCode, 200, staffLogin.body);
    const [invitedSession] = staffLogin.json().data;
    const requestReset = (email: string) => api.inject({ method: "POST", url: "/api/v1/auth/password-reset/request",
      payload: { customer_code: vendor.organization_code, email } });
    assert.deepEqual((await requestReset(invitedEmail)).json(), (await requestReset("unknown@example.test")).json());
    await deliverLinks();
    assert.equal((await finish("password-reset/confirm", accountLinks[1]!, "LocalResetFixture!26", bravo.organization_code)).statusCode, 400);
    const reset = await finish("password-reset/confirm", accountLinks[1]!, "LocalResetFixture!26");
    assert.equal(reset.statusCode, 200, reset.body);
    assert.equal((await api.inject({ url: "/api/v1/products", headers: bearerHeaders(invitedSession.access_token) })).statusCode, 401);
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
    assert.equal(rotatedSession.vendor_id, bravo.uuid);
    assert.equal(rotatedSession.vendor_name, "Bravo Coffee");
    assert.equal(Date.parse(rotatedSession.access_expires_at) / 1000, verifyJwt(rotatedSession.access_token, "access")?.exp);
    assert.equal((await profile(rotatedSession.access_token)).json().data[0].organization_code, bravo.organization_code);
    const failedSignIn = () => api.inject({ method: "POST", url: "/api/v1/auth/sign-in",
      payload: { customer_code: vendor.organization_code, email: owner.email, password: "incorrect-fixture-password" } });
    const failures = await Promise.all(Array.from({ length: 5 }, failedSignIn));
    assert.ok(failures.every(response => response.statusCode === 401));
    assert.equal((await signIn(vendor.organization_code, owner.email)).statusCode, 401);
    await withVendorDatabase(db, vendor.uuid, credentials, async tenant => {
      const [account] = await tenant.select().from(users).where(eq(users.uuid, owner.uuid));
      assert.equal(account?.failed_login_count, 5);
      assert.ok((account?.locked_until?.getTime() ?? 0) > Date.now());
      await tenant.update(users).set({ locked_until: new Date(Date.now() - 1000) }).where(eq(users.uuid, owner.uuid));
    });
    assert.equal((await signIn(vendor.organization_code, owner.email)).statusCode, 200);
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

  const { location, product, staff, rule } = await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    await assertPhysicalLayout(tenant, tradingSchema);
    const [location] = await tenant.select().from(locations).where(eq(locations.is_default, true));
    assert.ok(location);
    const [product] = await tenant.insert(products).values({ name: "Coffee", price_minor: 100, track_inventory: true })
      .returning();
    const [rule] = await tenant.insert(pricingRules).values({ kind: "tax", name: "Fixture tax", value_type: "fixed", value: 10 }).returning();
    const [staff] = await tenant.insert(users).values({
      name: "Cashier", email: "staff@example.test", role_code: "VENDOR_STAFF", status: "active",
      locations: [{ id: location.uuid, name: location.name }],
    }).returning();
    assert.ok(product && staff && rule);
    return { location, product, staff, rule };
  });

  const [a, b] = await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    const a = await registerDevice(tenant, owner.uuid, location.uuid, "Till One");
    const b = await registerDevice(tenant, staff.uuid, location.uuid, "Till Two");
    const until = new Date(Date.now() + 86400000);
    await approveDevice(tenant, owner.uuid, a.uuid, [owner.uuid], until);
    await approveDevice(tenant, owner.uuid, b.uuid, [staff.uuid], until);
    const snapshot = await createWorkspaceSnapshot(tenant, owner.uuid, location.uuid);
    assert.deepEqual((snapshot.payload.settings as { payment_methods: string[] }).payment_methods, ["Cash", "UPI", "Card"]);
    await refreshDeviceSnapshots(tenant);
    assert.equal((await readDeviceSnapshot(tenant, a.uuid, owner.uuid))?.uuid, snapshot.uuid);
    const [newProduct] = await tenant.insert(products).values({ name: "Snapshot fixture", price_minor: 250 }).returning();
    await Promise.all([refreshDeviceSnapshots(tenant), refreshDeviceSnapshots(tenant)]);
    const updated = await readDeviceSnapshot(tenant, a.uuid, owner.uuid);
    assert.ok(updated?.payload.products && newProduct);
    assert.equal(updated.version, snapshot.version + 1);
    assert.ok((updated.payload.products as { uuid: string }[]).some(entry => entry.uuid === newProduct.uuid));
    await assert.rejects(confirmDeviceSnapshot(tenant, a.uuid, owner.uuid, randomUUID()), /current snapshot/);
    await assert.rejects(confirmDeviceSnapshot(tenant, a.uuid, owner.uuid, snapshot.uuid), /current snapshot/);
    await confirmDeviceSnapshot(tenant, a.uuid, owner.uuid, updated.uuid);
    await confirmDeviceSnapshot(tenant, b.uuid, staff.uuid, updated.uuid);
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
  const offlineSale = event("sale-b", 1, 3, "sale", { ...staffSale, rules: [
    { uuid: rule.uuid, name: rule.name, version: rule.version, kind: rule.kind, valueType: rule.value_type,
      inclusive: rule.is_inclusive, value: 0, amountMinor: 0 },
  ] });
  assert.equal(await findVendorReceipt(db, vendor.uuid, credentials, staff.uuid, staffSale.orderUuid), undefined);
  await upload(staffTill, offlineSale);
  assert.equal((await findVendorReceipt(db, vendor.uuid, credentials, staff.uuid, staffSale.orderUuid))?.number, staffSale.number);
  assert.equal(await findVendorReceipt(db, bravo.uuid, credentials, staff.uuid, staffSale.orderUuid), undefined);
  assert.equal(await findVendorReceipt(db, vendor.uuid, credentials, admin.uuid, staffSale.orderUuid), undefined);
  await upload(ownerTill, event("sale-a", 2, 2, "sale", ownerSale));
  assert.equal(await stock(), -4);
  assert.deepEqual(await receive(staffTill, offlineSale), { reference: "sale-b", status: "applied", duplicate: true });
  await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    const [storedSale] = await tenant.select().from(syncReceipts).where(eq(syncReceipts.reference, offlineSale.reference));
    assert.ok(storedSale);
    const review = await tenant.select().from(reconciliationExceptions).where(eq(reconciliationExceptions.kind, "rule_snapshot_mismatch"));
    assert.equal(review.length, 1);
    assert.equal(review[0]?.receipt_id, storedSale.uuid);
    assert.deepEqual(review[0]?.detail, { ruleUuid: rule.uuid, version: rule.version });
  });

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

  // Cross-day attribution: a return reduces revenue on its own day, a cancellation corrects the sale day.
  const dayMs = 86400000;
  const at = (offsetMs: number) => new Date(Date.now() - offsetMs).toISOString();
  const localDay = (date: Date) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
  // Backdate the device so receipts from earlier days pass the offline grant check.
  await withVendorDatabase(db, vendor.uuid, credentials, (tenant) =>
    tenant.update(devices).set({ ready_at: new Date(Date.now() - 8 * dayMs) }).where(eq(devices.uuid, a!.uuid)));
  const crossSale = sale("TILL-A-CROSS", 1);
  await upload(ownerTill, { ...event("cross-sale", 14, 0, "sale", crossSale), occurredAt: at(5 * dayMs) });
  await upload(ownerTill, { ...event("cross-pay", 15, 0, "settlement", { orderUuid: crossSale.orderUuid, method: "UPI" }),
    occurredAt: at(5 * dayMs - 7200000) });
  await upload(ownerTill, { ...event("cross-complete", 16, 0, "complete", { orderUuid: crossSale.orderUuid }),
    occurredAt: at(5 * dayMs - 3600000) });
  await upload(ownerTill, { ...event("cross-return", 17, 0, "return", {
    orderUuid: crossSale.orderUuid, reason: "Cross-day return",
    items: [{ lineUuid: crossSale.items[0]!.uuid, quantity: 1, restock: false }],
  }), occurredAt: at(1 * dayMs) });
  const crossCancelled = sale("TILL-A-CROSS-CANCEL", 2);
  await upload(ownerTill, { ...event("cross-cancel-sale", 18, 0, "sale", crossCancelled), occurredAt: at(4 * dayMs) });
  await upload(ownerTill, { ...event("cross-cancel", 19, 0, "cancel", {
    orderUuid: crossCancelled.orderUuid, reason: "Cross-day cancellation", restock: false,
  }), occurredAt: at(2 * dayMs) });
  await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    const rows = await tenant.select().from(dailySales);
    const row = (offsetMs: number) => rows.find((entry) => entry.day === localDay(new Date(at(offsetMs))));
    assert.equal(row(5 * dayMs)?.sales_minor, 100, "sale value on the sale day");
    assert.equal(row(4 * dayMs)?.sales_minor, 0, "cancelled sale removed from its day");
    assert.equal(row(4 * dayMs)?.sales_count, 0, "cancelled sale removed from its count");
    assert.equal(row(2 * dayMs), undefined, "no row on the cancellation day");
    assert.equal(row(1 * dayMs)?.reversed_minor, 100, "return value on the return day");
  });

  // A shortage that recovers and happens again raises a second exception; one shortage stays deduplicated.
  await upload(ownerTill, event("shortage-2", 20, 23, "sale", sale("TILL-A-SHORT", 20)));
  await upload(ownerTill, event("shortage-2-more", 21, 24, "sale", sale("TILL-A-SHORT-MORE", 1)));

  // Two devices racing with the same bill number: one applies, the other is held, and neither sequence stalls.
  const duplicateNumber = "TILL-DUP-1";
  assert.equal((await receive(ownerTill, event("dup-a", 22, 25, "sale", sale(duplicateNumber, 1)))).status, "received");
  assert.equal((await receive(staffTill, event("dup-b", 7, 25, "sale", sale(duplicateNumber, 1)))).status, "received");
  const raced = await Promise.all([processReceipt(ownerTill), processReceipt(staffTill)]);
  assert.deepEqual(raced.map((result) => result?.status).sort(), ["applied", "needs_attention"]);
  await upload(ownerTill, event("after-dup-a", 23, 26, "stock_movement", { productUuid: product.uuid, delta: 1, reason: "After duplicate A" }));
  await withVendorDatabase(db, vendor.uuid, credentials, tenant =>
    tenant.update(users).set({ permissions: ["tenant.inventory.adjust"] }).where(eq(users.uuid, staff.uuid)));
  await upload(staffTill, event("after-dup-b", 8, 26, "stock_movement", { productUuid: product.uuid, delta: 1, reason: "After duplicate B" }));

  await withVendorDatabase(db, vendor.uuid, credentials, async (tenant) => {
    const [session] = await tenant.select().from(cashSessions).where(eq(cashSessions.reference, "drawer-b"));
    const blind = await cashReview(tenant, session!.uuid, staff.uuid);
    const full = await cashReview(tenant, session!.uuid, owner.uuid);
    assert.equal(Object.hasOwn(blind, "expectedMinor"), false);
    assert.equal("expectedMinor" in full ? full.expectedMinor : null, 800);
    assert.equal("differenceMinor" in full ? full.differenceMinor : null, -10);
    const refundRows = await tenant.select().from(reversals);
    assert.deepEqual(refundRows.map((row) => row.refund_due_minor).sort((a, b) => a - b), [0, 0, 100, 100]);
    const paymentRows = await tenant.select().from(paymentRecords);
    assert.equal(paymentRows.length, 3);
    assert.equal(paymentRows.find((row) => row.order_id === ownerPaid.orderUuid)?.method, "UPI");
    assert.equal(paymentRows.find((row) => row.order_id === staffSale.orderUuid)?.method, "Cash");
    const liveUpdates = await tenant.select({ status: realtimeOutbox.status, location: realtimeOutbox.location_id })
      .from(realtimeOutbox).innerJoin(syncReceipts, eq(syncReceipts.uuid, realtimeOutbox.receipt_id))
      .where(eq(syncReceipts.reference, offlineSale.reference)).orderBy(realtimeOutbox.id);
    assert.deepEqual(liveUpdates, [{ status: "received", location: location.uuid }, { status: "applied", location: location.uuid }]);
    const [source] = await tenant.select().from(syncReceipts).where(eq(syncReceipts.reference, offlineSale.reference));
    assert.ok(source);
    await tenant.update(syncReceipts).set({ status: source.status }).where(eq(syncReceipts.uuid, source.uuid));
    await tenant.insert(realtimeOutbox).values({ receipt_id: source.uuid, location_id: source.location_id, status: source.status })
      .onConflictDoNothing();
    assert.equal(await tenant.$count(realtimeOutbox, eq(realtimeOutbox.receipt_id, source.uuid)), 2);

    const probe = randomUUID();
    const rollback = new Error("Rollback receipt trigger fixture");
    await assert.rejects(tenant.transaction(async tx => {
      await tx.insert(syncReceipts).values({
        uuid: probe, reference: `rollback-${probe}`, device_id: source.device_id, user_id: source.user_id,
        location_id: source.location_id, sequence: 100000, kind: source.kind, payload: source.payload,
        content_hash: source.content_hash, occurred_at: source.occurred_at, status: "received",
      });
      const [queued] = await tx.select().from(realtimeOutbox).where(eq(realtimeOutbox.receipt_id, probe));
      assert.equal(queued?.status, "received");
      assert.equal(queued?.created_by, source.user_id);
      throw rollback;
    }), error => error === rollback);
    assert.equal(await tenant.$count(syncReceipts, eq(syncReceipts.uuid, probe)), 0);
    assert.equal(await tenant.$count(realtimeOutbox, eq(realtimeOutbox.receipt_id, probe)), 0);
    const deliveryTime = new Date();
    const publishedIds = new Set<string>();
    await Promise.all([1, 2].map(() => publishReceiptUpdates(tenant, vendor.uuid, async event => {
      assert.equal(event.topic, `vendor:${vendor.uuid}:location:${location.uuid}`);
      assert.equal(publishedIds.has(event.event_id), false, "concurrent workers must not claim the same row");
      publishedIds.add(event.event_id);
    }, deliveryTime)));
    assert.equal(publishedIds.size, 16);
    await publishReceiptUpdates(tenant, vendor.uuid, async () => { throw new Error("Fixture upstream failure"); }, deliveryTime);
    assert.equal(await tenant.$count(realtimeOutbox, sql`${realtimeOutbox.attempts} = 1 and ${realtimeOutbox.published_at} is null
      and ${realtimeOutbox.available_at} > ${deliveryTime.toISOString()}::timestamptz`), 8);
    const delivered = await deliverInboxNotifications(tenant, deliveryTime);
    assert.ok(delivered > 0);
    assert.equal(await deliverInboxNotifications(tenant, deliveryTime), 0);
    const inbox = await tenant.select().from(notifications).where(eq(notifications.user_id, owner.uuid));
    assert.equal(inbox.filter(notice => notice.type === "stock_shortage").length, 2);
    assert.ok(inbox.some(notice => notice.type === "refund_due" && notice.ref?.id === ownerPaid.orderUuid));
    const [failedEmail] = await tenant.insert(notificationOutbox).values({
      recipient_id: owner.uuid, event_key: "test.failed-mail", channel: "email", payload: {},
      attempts: 3, failed_at: new Date(), last_error_code: "ETIMEDOUT",
    }).returning();
    await assert.rejects(tenant.update(notificationOutbox).set({ delivered_at: new Date() })
      .where(eq(notificationOutbox.id, failedEmail!.id)), (error: unknown) =>
      error instanceof Error && error.cause instanceof Error && "constraint_name" in error.cause &&
      error.cause.constraint_name === "notification_outbox_terminal_check");
    const shortages = await tenant.select().from(reconciliationExceptions).where(eq(reconciliationExceptions.kind, "negative_stock"));
    assert.equal(shortages.length, 2);
    assert.equal(shortages.filter((row) => row.resolved_at === null).length, 1);
    const [cancelled] = await tenant.select().from(orders).where(eq(orders.uuid, ownerSale.orderUuid));
    assert.equal(cancelled?.status, "cancelled");
    const [summary] = await tenant.select().from(dailySales).where(eq(dailySales.day, localDay(new Date())));
    assert.deepEqual([summary?.sales_minor, summary?.reversed_minor, summary?.sales_count], [3100, 100, 5]);
    assert.ok((await tenant.select().from(stockMovements)).length >= 6);
  });

  const fixture = await withVendorDatabase(db, vendor.uuid, credentials, async tenant => {
    const [menu] = await tenant.insert(menus).values({ name: "Device menu", is_active: true,
      items: [{ product_id: product.id, name: product.name, price_minor: 80, display_order: 1 }],
    }).returning();
    assert.ok(menu);
    return { menu, snapshot: await createWorkspaceSnapshot(tenant, owner.uuid, location.uuid) };
  });
  const menuSale = sale("TILL-A-MENU", 1);
  const menuQuote = { ...menuSale, menuUuid: fixture.menu.uuid, snapshotUuid: fixture.snapshot.uuid,
    items: menuSale.items.map(item => ({ ...item, unitPriceMinor: 80, totalMinor: 80 })),
    totals: { ...menuSale.totals, subtotal: 80, taxableBase: 80, grand: 80 } };
  const atMenuTime = new Date().toISOString();
  await upload(ownerTill, { ...event("device-menu-sale", 24, 27, "sale", menuQuote), occurredAt: atMenuTime });
  const wrongPrice = { ...sale("TILL-A-MENU-MISMATCH", 1), menuUuid: fixture.menu.uuid, snapshotUuid: fixture.snapshot.uuid };
  const mismatched = { ...event("device-menu-mismatch", 25, 28, "sale", wrongPrice), occurredAt: atMenuTime };
  assert.equal((await receive(ownerTill, mismatched)).status, "received");
  assert.equal((await processReceipt(ownerTill))?.status, "needs_attention");
  await withVendorDatabase(db, vendor.uuid, credentials, async tenant => {
    const [order] = await tenant.select().from(orders).where(eq(orders.uuid, menuSale.orderUuid));
    assert.equal(order?.menu?.id, fixture.menu.uuid);
    assert.equal(order?.totals?.grand_minor, 80);
    assert.equal(await tenant.$count(orders, eq(orders.uuid, wrongPrice.orderUuid)), 0);
  });

  const stockBeforeSuspension = await stock();
  await changeVendorStatus(db, vendor.uuid, admin.uuid, "suspend", "Pilot test");
  const held = event("held-after-suspension", 26, 29, "stock_movement", { productUuid: product.uuid, delta: 20, reason: "Waiting movement" });
  assert.equal((await receive(ownerTill, held)).status, "needs_attention");
  await processReceipt(ownerTill);
  assert.equal(await stock(), stockBeforeSuspension);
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
