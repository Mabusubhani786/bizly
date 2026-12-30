import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import fastify from "fastify";
import cors from "@fastify/cors";
import { and, eq, sql } from "drizzle-orm";
import postgres from "postgres";
import nodemailer from "nodemailer";
import { images, ownerActivations, plans, platformAdmins, platformHealth, platformJobs, platformSessions, purgeReceipts, vendorOwners, vendors } from "../../drizzle/parent/schema.ts";
import { auditEvents, categories, menus, notifications, orders, pricingRules, products, stockLedger, users } from "../../drizzle/schema.ts";
import { cashSessions, importBatches, locations, stockBalances } from "../../drizzle/workflow-schema.ts";
import { approveDevice, confirmDeviceSnapshot, createWorkspaceSnapshot, registerDevice } from "./device-setup.ts";
import { ClusterConnections, connectionUrlForLog } from "./database-address.ts";
import { platformLifecycle } from "./platform-operations.ts";
import { processPlatformJob, refreshPlatformHealth, schedulePlatformJobs } from "./platform-worker.ts";
import { verifyJwt } from "../helper/jwtTokenGenerater.ts";
import { hashToken } from "../helper/token.helper.ts";
import { hashPassword } from "../helper/password.helper.ts";
import { storedVendorConnection } from "./vendor-credentials.ts";
import { ensureVendorImageBucket, maxImageBytes } from "./vendor-storage.ts";
import { connectParent, withVendorDatabase } from "./workflow-connections.ts";
import { deliverInboxNotifications, publishReceiptUpdates, queueDailyRefundReminders } from "./workflow-delivery.ts";

const fixture = process.env.BIZLY_TEST_CLUSTER_URL;
assert.ok(fixture && fixture === process.env.DATABASE_URL && new URL(fixture).hostname === "127.0.0.1");
assert.equal(process.env.JWT_SECRET, "disposable-platform-jwt-secret");
assert.equal(connectionUrlForLog("postgres://operator:fixture-only@127.0.0.1/bizly?sslmode=require"), "postgres://operator@127.0.0.1/bizly");
const connections = new ClusterConnections(fixture);
const catalog = postgres(fixture, { max: 1 });
const parent = connectParent(connections.urlFor("bizly"));
const credentials = storedVendorConnection(parent.db, connections);
const api = fastify();
const { initializeTradingDatabase, client } = await import("../../drizzle/index.ts");
const { default: registerRoutes } = await import("../router/index.ts");
const managed = await initializeTradingDatabase();
const mail: { to: string; text: string }[] = [];
let rejectOnce = true;
const smtp = createServer(socket => {
  socket.setEncoding("utf8");
  socket.write("220 localhost Bizly capture\r\n");
  let buffer = "";
  let data = false;
  socket.on("data", chunk => {
    buffer += chunk;
    let end: number;
    while ((end = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (data) {
        if (line === ".") {
          data = false;
          socket.write(rejectOnce ? "451 4.3.0 Temporary fixture failure\r\n" : "250 2.0.0 Captured\r\n");
          rejectOnce = false;
        }
      } else if (line === "DATA") {
        data = true;
        socket.write("354 End with dot\r\n");
      } else if (line === "QUIT") {
        socket.end("221 Goodbye\r\n");
      } else {
        socket.write("250 OK\r\n");
      }
    }
  });
});
smtp.listen(0, "127.0.0.1");
await once(smtp, "listening");
const smtpAddress = smtp.address();
assert.ok(smtpAddress && typeof smtpAddress !== "string");
const transport = nodemailer.createTransport({ host: "127.0.0.1", port: smtpAddress.port, ignoreTLS: true });
const worker = { db: parent.db, connections, frontendOrigin: "http://127.0.0.1:4178", sendMail: async (data: { to: string; subject: string; text: string; messageId: string }) => {
  await transport.sendMail({ from: "platform@example.test", ...data });
  mail.push({ to: data.to, text: data.text });
} };
const adminPassword = process.env.SUPER_ADMIN_PASSWORD;
const ownerPassword = "FixtureOwner!2026";
const logoContent = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aXx0AAAAASUVORK5CYII=";
const vendorInput = { request_id: randomUUID(), business_name: "Platform Fixture", owner_name: "Fixture Owner",
  owner_email: "owner-platform@example.test", owner_phone: "+919876543210", country: "IN", timezone: "Asia/Kolkata", currency_code: "INR",
  business_description: "Independent café", business_type: "cafe", logo_upload: logoContent };
const planInput = { code: "fixture", name: "Fixture plan", staff_limit: 2, location_limit: 2, is_active: true,
  price_minor: 2500, price_currency: "INR", billing_period: "monthly" };
const browser = process.env.BIZLY_PLATFORM_BROWSER === "1";
const storageOrigin = "https://storage-fixture.example.test";
process.env.SUPABASE_URL = storageOrigin;
process.env.SUPABASE_STORAGE_SECRET_KEY = "sb_secret_disposable_fixture";
process.env.SUPABASE_S3_ACCESS_KEY_ID = "";
process.env.SUPABASE_S3_SECRET_ACCESS_KEY = "";
const buckets = new Set<string>();
const objects = new Set<string>();
let publicBucket = true;
let restBucketSettings: { public: boolean; file_size_limit: number | null; allowed_mime_types: string[] | null } = {
  public: false, file_size_limit: null, allowed_mime_types: null,
};
let restBucketUpdates = 0;
const s3Fixture = createHttpServer((request, reply) => {
  assert.match(request.headers.authorization ?? "", /^AWS4-HMAC-SHA256 /);
  const path = new URL(request.url!, "http://127.0.0.1").pathname;
  const bucketPath = "/storage/v1/s3/bizly/";
  if (path === bucketPath && request.method === "HEAD") {
    reply.writeHead(buckets.has("bizly") ? 200 : 404).end();
  } else if (path === bucketPath && request.method === "PUT") {
    buckets.add("bizly");
    reply.writeHead(200).end();
  } else if (path.startsWith(bucketPath) && buckets.has("bizly") && request.method === "PUT") {
    assert.equal(request.headers["content-type"], "image/png");
    request.resume();
    request.once("end", () => {
      objects.add(path.slice("/storage/v1/s3/".length));
      reply.writeHead(200).end();
    });
  } else {
    reply.writeHead(500).end();
  }
});
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  if (typeof input !== "string" || !input.startsWith(storageOrigin + "/storage/v1/")) return realFetch(input, options);
  const path = new URL(input).pathname.slice("/storage/v1/".length);
  const method = options?.method ?? "GET";
  const data = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
  if (method === "GET" && path.startsWith("object/info/public/bizly/")) {
    const error = publicBucket ? "Object not found" : "Bucket not found";
    return Response.json({ error, message: error }, { status: 400 });
  }
  assert.ok((options?.headers as Record<string, string>).apikey);
  if (method === "GET" && path.startsWith("bucket/")) {
    return Response.json(restBucketSettings, { status: buckets.has(path.slice(7)) ? 200 : 404 });
  }
  if (method === "POST" && path === "bucket") {
    assert.equal(data.public, false);
    buckets.add(data.id);
    return Response.json({ name: data.id });
  }
  if (method === "PUT" && path === "bucket/bizly") {
    assert.equal(data.public, false);
    restBucketSettings = data;
    restBucketUpdates++;
    return Response.json({ message: "Bucket updated." });
  }
  if (method === "POST" && path.startsWith("object/sign/")) {
    const key = path.slice("object/sign/".length);
    assert.ok(objects.has(key));
    return Response.json({ signedURL: `/object/sign/${key}?token=fixture` });
  }
  if (method === "POST" && path.startsWith("object/")) {
    const key = path.slice(7);
    assert.ok(buckets.has(key.split("/")[0]!));
    objects.add(key);
    return Response.json({ Key: key });
  }
  if (method === "DELETE" && path.startsWith("object/")) {
    for (const prefix of data.prefixes) objects.delete(`${path.slice(7)}/${prefix}`);
    return Response.json([]);
  }
  throw new Error("Unexpected Storage request.");
};

function bearerHeaders(token: string) {
  const claims = verifyJwt(token, "access");
  return {
    authorization: "Bearer " + token,
    ...(claims?.vendor_id ? { "x-user-id": claims.sub, "x-client-id": claims.vendor_id } : {}),
  };
}

async function check(status: number, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: Record<string, unknown>, bearer?: string, grant?: string) {
  const response = await api.inject({ method, url: "/api/v1" + url,
    ...(payload ? { payload } : {}),
    headers: { ...(bearer ? bearerHeaders(bearer) : {}), ...(grant ? { "x-device-grant": grant } : {}) },
  });
  assert.equal(response.statusCode, status, `${method} ${url}: ${response.body}`);
  return response.json().data[0];
}

async function runBrowser() {
  const frontend = fileURLToPath(new URL("../../../frontend/", import.meta.url));
  const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "4178", "--strictPort"], {
    cwd: frontend, env: { ...process.env, VITE_API_URL: "http://127.0.0.1:41097/api/v1" }, stdio: "inherit",
  });
  const serverExit = once(server, "exit");
  const timer = setInterval(() => { void processPlatformJob(worker).catch(error => console.error("Fixture worker failed", error)); }, 250);
  try {
    for (let attempt = 0; attempt < 80; attempt++) {
      try { if ((await fetch("http://127.0.0.1:4178/platform")).ok) break; } catch { /* Server is starting. */ }
      await delay(250);
    }
    const child = spawn("npm", ["run", "test:platform"], { cwd: frontend, env: process.env, stdio: "inherit" });
    const [exit] = await once(child, "exit");
    assert.equal(exit, 0, "browser workflow");
  } finally {
    clearInterval(timer);
    server.kill();
    await serverExit;
  }
}

try {
  await api.register(cors, { origin: ["http://127.0.0.1:4178", "http://localhost:4178"], methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] });
  if (browser) {
    api.post("/_fixture/enable-platform-passkey", async () => {
      const setupCode = randomUUID();
      process.env.PLATFORM_PASSKEY_BOOTSTRAP_EMAIL = process.env.SUPER_ADMIN_EMAIL!;
      process.env.PLATFORM_PASSKEY_BOOTSTRAP_HASH = await hashPassword(setupCode);
      process.env.PLATFORM_WEBAUTHN_ORIGIN = "http://localhost:4178";
      return { setupCode };
    });
    api.get("/_fixture/platform-mail", async (request) => {
      const { email } = request.query as { email: string };
      await refreshPlatformHealth(worker);
      return mail.filter(message => message.to === email).map(message => message.text);
    });
  }
  await registerRoutes(api);
  const openapi = await api.inject({ method: "GET", url: "/docs/json" });
  assert.equal(openapi.statusCode, 200, openapi.body);
  const contract = openapi.json();
  assert.equal(contract.openapi, "3.0.3");
  assert.deepEqual(contract.paths["/api/v1/orders/{id}/confirm"].post.security, [{ vendorSession: [], vendorUserId: [], vendorClientId: [] }]);
  assert.deepEqual(contract.paths["/api/v1/device/receipts"].post.security, [{ deviceGrant: [] }]);
  assert.deepEqual(contract.paths["/api/v1/platform/vendors"].get.security, [{ platformSession: [] }]);
  assert.deepEqual(contract.paths["/api/v1/public/menus/{token}"].get.security, []);
  assert.ok(contract.paths["/api/v1/orders/{id}/payments"].post.requestBody);
  assert.ok(contract.paths["/api/v1/import_batches/preview"].post.requestBody);
  if (browser) await api.listen({ host: "127.0.0.1", port: 41097 });
  const signin = "/platform/auth/sign-in";
  const adminEmail = process.env.SUPER_ADMIN_EMAIL!;
  const invalidPassword = "Wrong fixture password";
  const failures = await Promise.all(Array.from({ length: 5 }, (_, attempt) => check(401, "POST", signin,
    attempt % 2 ? { email: adminEmail, password: invalidPassword }
      : { user_name: "bizly", password: invalidPassword })));
  assert.equal(failures.length, 5);
  const [attemptedAdmin] = await parent.db.select().from(platformAdmins).where(eq(platformAdmins.email, adminEmail));
  assert.equal(attemptedAdmin?.failed_login_count, 5);
  assert.equal(attemptedAdmin?.locked_until, null);
  await parent.db.update(platformAdmins).set({ locked_until: new Date(Date.now() + 15 * 60_000) }).where(eq(platformAdmins.email, adminEmail));
  await check(401, "POST", signin, { email: adminEmail, password: invalidPassword });
  const admin = await check(200, "POST", "/platform/auth/sign-in", { email: process.env.SUPER_ADMIN_EMAIL, password: adminPassword });
  const [signedInAdmin] = await parent.db.select().from(platformAdmins).where(eq(platformAdmins.email, adminEmail));
  assert.equal(signedInAdmin?.failed_login_count, 0);
  assert.equal(signedInAdmin?.locked_until, null);
  const separate = await check(200, "POST", signin, { user_name: "BIZLY", password: adminPassword });
  const refreshed = await check(200, "POST", "/platform/auth/refresh", { refresh_token: separate.refresh_token });
  assert.equal(refreshed.logged_in_at, separate.logged_in_at);
  await check(401, "POST", "/platform/auth/refresh", { refresh_token: separate.refresh_token });
  await check(401, "GET", "/platform/auth/me", undefined, separate.access_token);
  await check(200, "GET", "/platform/auth/me", undefined, refreshed.access_token);
  await check(200, "POST", "/platform/auth/sign-out", undefined, refreshed.access_token);
  await check(401, "POST", "/platform/auth/refresh", { refresh_token: refreshed.refresh_token });
  const idle = await check(200, "POST", signin, { email: adminEmail, password: adminPassword });
  await parent.db.update(platformSessions).set({ updated_time: new Date(Date.now() - 31 * 60_000) })
    .where(eq(platformSessions.token_hash, hashToken(idle.access_token)));
  await check(401, "GET", "/platform/auth/me", undefined, idle.access_token);
  await check(401, "POST", "/platform/auth/refresh", { refresh_token: idle.refresh_token });
  await check(401, "GET", "/platform/vendors");
  await check(401, "GET", "/platform/countries");
  const directory = await check(200, "GET", "/platform/countries?page=1&limit=100", undefined, admin.access_token);
  assert.equal(directory.pagination.current_page, 1);
  assert.equal(directory.pagination.count, 100);
  const countries = [...directory.countries];
  for (let page = 2; page <= directory.pagination.total_page_count; page++) {
    const next = await check(200, "GET", `/platform/countries?page=${page}&limit=100`, undefined, admin.access_token);
    assert.equal(next.pagination.current_page, page);
    countries.push(...next.countries);
  }
  assert.equal(new Set(countries.map(item => item.code)).size, directory.pagination.total_record_count);
  assert.ok(countries.some((item: { code: string; currency: string }) => item.code === "IN" && item.currency === "INR"));
  assert.ok(countries.some((item: { code: string; currency: string }) => item.code === "JP" && item.currency === "JPY"));
  const plan = await check(201, "POST", "/platform/plans", planInput, admin.access_token);
  const request = { ...vendorInput, plan_id: plan.id, initial_sites: ["Main", "Patio"] };
  await check(400, "POST", "/platform/vendors", { ...request, currency_code: "USD" }, admin.access_token);
  await check(409, "POST", "/platform/vendors", { ...request, plan_id: 2147483647 }, admin.access_token);
  await check(409, "POST", "/platform/vendors", { ...request, initial_sites: ["Main", "Patio", "Annex"] }, admin.access_token);
  s3Fixture.listen(0, "127.0.0.1");
  await once(s3Fixture, "listening");
  const s3Address = s3Fixture.address();
  assert.ok(s3Address && typeof s3Address !== "string");
  process.env.SUPABASE_S3_ENDPOINT = `http://127.0.0.1:${s3Address.port}/storage/v1/s3`;
  process.env.SUPABASE_S3_REGION = "local";
  process.env.SUPABASE_S3_ACCESS_KEY_ID = "fixture-s3-key";
  process.env.SUPABASE_S3_SECRET_ACCESS_KEY = "disposable-fixture-s3-secret";
  process.env.SUPABASE_STORAGE_SECRET_KEY = "";
  await check(503, "POST", "/platform/vendors", request, admin.access_token);
  assert.equal(objects.size, 0);
  assert.equal(await parent.db.$count(vendors), 0);
  publicBucket = false;
  const [vendor, duplicate] = await Promise.all([
    check(202, "POST", "/platform/vendors", request, admin.access_token),
    check(202, "POST", "/platform/vendors", request, admin.access_token),
  ]);
  assert.equal(vendor.status, "pending");
  assert.equal(duplicate.uuid, vendor.uuid);
  assert.equal(vendor.jobs.filter((job: { kind: string }) => job.kind === "activation").length, 1);
  assert.equal((await check(202, "POST", "/platform/vendors", request, admin.access_token)).uuid, vendor.uuid);
  assert.equal(objects.size, 1);
  assert.match(vendor.organization_details.logo_url, /\/bizly\/parent\/platform_fixture\/profile_images\/logo\//);
  process.env.SUPABASE_S3_ACCESS_KEY_ID = "";
  process.env.SUPABASE_S3_SECRET_ACCESS_KEY = "";
  process.env.SUPABASE_STORAGE_SECRET_KEY = "sb_secret_disposable_fixture";
  restBucketSettings.public = true;
  await assert.rejects(ensureVendorImageBucket(true), /private Supabase bucket/);
  assert.equal(restBucketUpdates, 0);
  restBucketSettings = { public: false, file_size_limit: 1024, allowed_mime_types: null };
  await ensureVendorImageBucket(true);
  assert.deepEqual(restBucketSettings, {
    public: false, file_size_limit: 1024, allowed_mime_types: ["image/jpeg", "image/png", "image/webp"],
  });
  restBucketSettings = { ...restBucketSettings, file_size_limit: null };
  await ensureVendorImageBucket(true);
  assert.equal(restBucketSettings.file_size_limit, maxImageBytes);
  await ensureVendorImageBucket(true);
  assert.equal(restBucketUpdates, 2);
  await check(409, "POST", "/platform/vendors", { ...request, business_name: "Duplicate Fixture", request_id: randomUUID() }, admin.access_token);
  assert.equal(await parent.db.$count(vendors), 1);
  const [stored] = await parent.db.select().from(vendors).where(eq(vendors.uuid, vendor.uuid));
  await catalog`create role ${catalog(stored!.runtime_role)} nologin`;
  const startedAt = Date.now();
  for (const minutes of [0, 2, 8, 40]) await processPlatformJob(worker, new Date(startedAt + minutes * 60000));
  const failed = await check(200, "GET", `/platform/vendors/${vendor.uuid}`, undefined, admin.access_token);
  assert.equal(failed.database_status, "failed");
  assert.equal(failed.jobs.find((job: { kind: string }) => job.kind === "provision")?.status, "failed");
  const activateVendor = { action: "activate", reason: "Approved by platform admin" };
  const activationPath = `/platform/vendors/${vendor.uuid}/lifecycle`;
  await check(401, "POST", activationPath, activateVendor);
  await check(409, "POST", activationPath, activateVendor, admin.access_token);
  await catalog`drop role ${catalog(stored!.runtime_role)}`;
  await check(202, "POST", `/platform/vendors/${vendor.uuid}/retry`, undefined, admin.access_token);
  await processPlatformJob(worker);
  await processPlatformJob(worker);
  const ready = await check(200, "GET", `/platform/vendors/${vendor.uuid}`, undefined, admin.access_token);
  assert.equal(ready.database_status, "ready");
  assert.deepEqual(ready.database_connection, {
    database: stored!.database_name, role: stored!.runtime_role,
    host: new URL(fixture).hostname, port: Number(new URL(fixture).port || 5432),
  });
  assert.equal(ready.jobs.find((job: { kind: string }) => job.kind === "activation")?.attempts, 1);
  assert.equal(mail.length, 0);
  await processPlatformJob(worker, new Date(Date.now() + 62000));
  const activationToken = (message: string) => new URL(message.match(/http[^\s]+/)![0]).searchParams.get("token")!;
  const expiredToken = activationToken(mail[0]!.text);
  await parent.db.update(ownerActivations).set({ expires_at: new Date(Date.now() - 1000) }).where(eq(ownerActivations.token_hash, hashToken(expiredToken)));
  await check(400, "POST", "/auth/activate-owner", { token: expiredToken, password: ownerPassword });
  const activated = await check(200, "POST", activationPath, activateVendor, admin.access_token);
  assert.equal(activated.status, "active");
  assert.equal(activated.history[0]?.action, "vendor.activate");
  await check(409, "POST", activationPath, activateVendor, admin.access_token);
  await check(202, "POST", `/platform/vendors/${vendor.uuid}/invite`, undefined, admin.access_token);
  await processPlatformJob(worker);
  const token = activationToken(mail[1]!.text);
  assert.notEqual(token, expiredToken);
  await check(200, "POST", "/auth/activate-owner", { token, password: ownerPassword });
  await check(400, "POST", "/auth/activate-owner", { token, password: ownerPassword });
  await check(409, "POST", `/platform/vendors/${vendor.uuid}/invite`, undefined, admin.access_token);
  const ownerCredentials = { customer_code: vendor.customer_code, email: vendorInput.owner_email, password: ownerPassword };
  const owner = await check(200, "POST", "/auth/sign-in", ownerCredentials);
  assert.equal(owner.vendor_id, vendor.uuid);
  assert.equal(owner.vendor_name, vendorInput.business_name);
  const identity = await check(200, "GET", "/auth/me", undefined, owner.access_token);
  assert.equal(identity.vendor_id, vendor.uuid);
  assert.equal(identity.vendor_name, vendorInput.business_name);
  const vendorPath = `/platform/vendors/${vendor.uuid}`;
  const tenantProfile = await check(200, "GET", "/business", undefined, owner.access_token);
  assert.equal(tenantProfile.setup_required, true);
  assert.equal(tenantProfile.setup_completed, false);
  await check(409, "POST", "/orders", { order_type: "take_away" }, owner.access_token);
  const template = await check(200, "POST", "/vendor/templates/services/apply", {}, owner.access_token);
  assert.equal(template.categories_added, 1);
  assert.equal((await check(200, "POST", "/vendor/templates/services/apply", {}, owner.access_token)).categories_added, 0);
  assert.equal((await check(200, "POST", "/vendor/setup/complete", {}, owner.access_token)).setup_completed, true);
  assert.equal(tenantProfile.business_description, "Independent café");
  assert.equal(tenantProfile.business_type, "cafe");
  assert.equal(tenantProfile.logo_url, vendor.organization_details.logo_url);
  await check(400, "PATCH", vendorPath + "/profile", { logo_url: "javascript:alert(1)" }, admin.access_token);
  await check(400, "PATCH", vendorPath + "/profile", { business_type: "other" }, admin.access_token);
  await check(200, "PATCH", vendorPath + "/profile", { business_type: "other", business_type_label: "Coffee roaster" }, admin.access_token);
  const filtered = await check(200, "GET", "/platform/vendors?business_type=other", undefined, admin.access_token);
  assert.deepEqual(filtered.vendors.map((row: { uuid: string }) => row.uuid), [vendor.uuid]);
  assert.equal((await check(200, "GET", "/business", undefined, owner.access_token)).business_type_label, "Coffee roaster");
  await check(200, "PATCH", "/vendor/profile", { business_description: "Small-batch coffee roaster" }, owner.access_token);
  assert.equal((await check(200, "GET", vendorPath, undefined, admin.access_token)).organization_details.business_description, "Small-batch coffee roaster");
  const upload = { request_id: randomUUID(), kind: "logo",
    content: logoContent };
  const logo = await check(201, "POST", vendorPath + "/images", upload, admin.access_token);
  assert.match(logo.url, /\/bizly\/parent\/platform_fixture\/profile_images\/logo\//);
  assert.equal((await check(201, "POST", vendorPath + "/images", upload, admin.access_token)).uuid, logo.uuid);
  assert.equal((await check(200, "GET", "/business", undefined, owner.access_token)).logo_url, logo.url);
  await check(200, "PATCH", "/business", { business_description: "Small-batch coffee profile" }, owner.access_token);
  assert.match((await check(200, "GET", `/vendor/images/${logo.uuid}/url`, undefined, owner.access_token)).url, /\?token=fixture$/);
  await check(404, "GET", `/vendor/images/${randomUUID()}/url`, undefined, owner.access_token);
  await check(401, "GET", "/platform/overview", undefined, owner.access_token);
  await check(401, "GET", "/business", undefined, admin.access_token);
  const overview = await check(200, "GET", "/platform/overview", undefined, admin.access_token);
  assert.equal(overview.vendors.find((row: { status: string }) => row.status === "active").count, 1);
  assert.deepEqual(Object.keys(overview.trading ?? {}), []);
  await refreshPlatformHealth(worker);
  await parent.db.update(platformHealth).set({ metrics: sql`${JSON.stringify({ orderCount: 0, heldReceipts: 0, privateSample: "Tenant-only data" })}::jsonb` })
    .where(eq(platformHealth.key, "trading"));
  assert.equal((await check(200, "GET", vendorPath, undefined, admin.access_token)).organization_details.business_description, "Small-batch coffee profile");
  const healthy = await check(200, "GET", "/platform/overview", undefined, admin.access_token);
  assert.equal(healthy.worker_available, true);
  assert.deepEqual(healthy.trading, { orderCount: 0, heldReceipts: 0 });

  const [ownerRecord] = await parent.db.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, stored!.id));
  const deviceUuid = await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const sites = await trading.select().from(locations);
    assert.deepEqual(sites.map(site => [site.name, site.is_default]).sort(), [["Main", true], ["Patio", false]]);
    const site = sites.find(row => row.is_default);
    const device = await registerDevice(trading, ownerRecord!.uuid, site!.uuid, "Test device");
    await approveDevice(trading, ownerRecord!.uuid, device.uuid, [ownerRecord!.uuid], new Date(Date.now() + 86400000));
    const snapshot = await createWorkspaceSnapshot(trading, ownerRecord!.uuid, site!.uuid);
    await confirmDeviceSnapshot(trading, device.uuid, ownerRecord!.uuid, snapshot.uuid);
    return device.uuid;
  });
  const site = await check(200, "GET", "/locations", undefined, owner.access_token);
  const staffLogin = { email: "fixture-staff@example.test", password: "StaffFixture!2026", customer_code: vendor.customer_code };
  const staffRecord = await check(201, "POST", "/users", {
    name: "Fixture staff", user_name: "fixture_staff", email: staffLogin.email, password: staffLogin.password,
    role_code: "VENDOR_STAFF", status: "active", must_change_password: false, locations: [{ id: site.uuid, name: site.name }],
  }, owner.access_token);
  const contenders = await Promise.all(["one", "two"].map(identifier => api.inject({
    method: "POST", url: "/api/v1/users", headers: bearerHeaders(owner.access_token),
    payload: { name: "Concurrent staff " + identifier, user_name: "concurrent_" + identifier,
      email: "concurrent-" + identifier + "@example.test", role_code: "VENDOR_STAFF", status: "invited" },
  })));
  assert.deepEqual(contenders.map(result => result.statusCode).sort(), [201, 409]);
  const [createdContender] = contenders.find(result => result.statusCode === 201)!.json().data;
  await check(200, "PATCH", `/users/${createdContender.uuid}`, { status: "deactivated" }, owner.access_token);
  const staffSession = await check(200, "POST", "/auth/sign-in", staffLogin);
  await check(200, "GET", "/products", undefined, staffSession.access_token);
  const staffBusiness = await check(200, "GET", "/business", undefined, staffSession.access_token);
  assert.deepEqual(staffBusiness.locations.map(({ id }: { id: string }) => id), [site.uuid]);
  await check(200, "GET", "/locations", undefined, staffSession.access_token);
  await check(200, "GET", `/users/${staffRecord.uuid}`, undefined, staffSession.access_token);
  await check(404, "GET", `/users/${ownerRecord!.uuid}`, undefined, staffSession.access_token);
  await check(403, "GET", "/users", undefined, staffSession.access_token);
  await check(403, "GET", "/pricing_rules", undefined, staffSession.access_token);
  await check(403, "GET", "/audit_events", undefined, staffSession.access_token);
  await check(403, "GET", "/analytics", undefined, staffSession.access_token);
  await check(403, "PATCH", "/business", { name: "Unauthorized" }, staffSession.access_token);
  await check(403, "POST", "/categories", { name: "Unauthorized" }, staffSession.access_token);
  await check(404, "PATCH", `/users/${staffRecord.uuid}`, {
    locations: [{ id: randomUUID(), name: "Foreign site" }],
  }, owner.access_token);
  const [localLedger, otherLedger] = await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const sites = await trading.select().from(locations);
    return Promise.all([site.uuid, sites.find(location => location.uuid !== site.uuid)!.uuid].map(async locationUuid => {
      const actor = { id: ownerRecord!.uuid, name: "Fixture Owner" };
      const [order] = await trading.insert(orders).values({
        order_type: "take_away", location: { id: locationUuid, name: "Fixture site" }, creator: actor,
        currency_code: "INR", currency_exponent: 2,
      }).returning();
      const [entry] = await trading.insert(stockLedger).values({
        delta: 1, before: 0, after: 1, order_id: order!.uuid, actor,
        reason: "access-scope-fixture", product: { id: randomUUID(), name: "Fixture product" },
      }).returning();
      return entry!;
    }));
  });
  assert.ok(localLedger && otherLedger);
  await check(403, "GET", `/stock_ledger/${localLedger.uuid}`, undefined, staffSession.access_token);
  await check(200, "PATCH", `/users/${staffRecord.uuid}`, { permissions: ["tenant.inventory.adjust"] }, owner.access_token);
  await check(200, "GET", `/stock_ledger/${localLedger.uuid}`, undefined, staffSession.access_token);
  await check(404, "GET", `/stock_ledger/${otherLedger.uuid}`, undefined, staffSession.access_token);
  await check(200, "GET", `/stock_ledger/${otherLedger.uuid}`, undefined, owner.access_token);
  await check(200, "PATCH", `/users/${staffRecord.uuid}`, { permissions: [] }, owner.access_token);
  await check(403, "GET", `/stock_ledger/${localLedger.uuid}`, undefined, staffSession.access_token);
  const previewPath = "/import_batches/preview";
  const categoryUpload = { entity: "categories", filename: "categories.csv",
    content: Buffer.from("name,description\nImported category,Imported description\n").toString("base64") };
  await check(401, "POST", previewPath, categoryUpload);
  await check(403, "POST", previewPath, categoryUpload, staffSession.access_token);
  await check(403, "POST", "/import_batches", categoryUpload, staffSession.access_token);
  const previewed = await check(200, "POST", previewPath, categoryUpload, owner.access_token);
  assert.deepEqual(previewed.rows, [{ row_number: 2, natural_key: "Imported category", error: null }]);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    assert.equal(await trading.$count(categories, eq(categories.name, "Imported category")), 0);
    assert.equal(await trading.$count(importBatches), 0);
  });
  const categoryImport = await check(201, "POST", "/import_batches", categoryUpload, owner.access_token);
  assert.equal(categoryImport.failed, 0);
  assert.equal((await check(201, "POST", "/import_batches", categoryUpload, owner.access_token)).uuid, categoryImport.uuid);
  const bundle = Buffer.from(JSON.stringify({
    products: [{ sku: "API-FIXTURE", name: "Imported tea", price: "12.50", category: "Imported category", track_inventory: true }],
    inventory: { opening_counts: [{ sku: "API-FIXTURE", opening_stock: 12 }] },
  })).toString("base64");
  const bundleUpload = { filename: "catalog.json", content: bundle };
  const absent = await check(200, "POST", previewPath, { ...bundleUpload, entity: "categories" }, owner.access_token);
  assert.equal(absent.bundle, true);
  assert.equal(absent.absent, true);
  assert.equal((await check(201, "POST", "/import_batches", { ...bundleUpload, entity: "products" }, owner.access_token)).failed, 0);
  await check(404, "POST", "/import_batches", { ...bundleUpload, entity: "inventory", location_uuid: randomUUID() }, owner.access_token);
  assert.equal((await check(201, "POST", "/import_batches", { ...bundleUpload, entity: "inventory" }, owner.access_token)).failed, 0);
  const spreadsheet = await import("xlsx");
  const book = spreadsheet.utils.book_new();
  spreadsheet.utils.book_append_sheet(book, spreadsheet.utils.aoa_to_sheet([
    ["name", "products", "description"], ["Imported XLS menu", "API-FIXTURE", "Owner upload"],
  ]), "Menus");
  const menuUpload = { entity: "menus", filename: "menus.xls",
    content: spreadsheet.write(book, { bookType: "biff8", type: "buffer" }).toString("base64") };
  assert.equal((await check(200, "POST", previewPath, menuUpload, owner.access_token)).failed, 0);
  assert.equal((await check(201, "POST", "/import_batches", menuUpload, owner.access_token)).failed, 0);
  const rulesBook = spreadsheet.utils.book_new();
  spreadsheet.utils.book_append_sheet(rulesBook, spreadsheet.utils.aoa_to_sheet([
    ["name", "kind", "value_type", "value", "active"], ["Imported service charge", "charge", "fixed", "5.25", false],
  ]), "Pricing rules");
  const rulesUpload = { entity: "pricing_rules", filename: "rules.xlsx",
    content: spreadsheet.write(rulesBook, { bookType: "xlsx", type: "buffer" }).toString("base64") };
  const pricingFile = await readFile(new URL("../../drizzle/seeds/tiffin-catalog/04-pricing-rules.json", import.meta.url));
  const pricingUpload = { entity: "pricing_rules", filename: "04-pricing-rules.json", content: pricingFile.toString("base64") };
  const vendorOperator = connections.connect(stored!.database_name);
  try {
    const namespaces = ["auth", "drizzle", "extensions", "graphql", "graphql_public", "pgbouncer", "public", "realtime", "storage", "vault"];
    const vendorSchemas = await vendorOperator<{ name: string; runtimeUsage: boolean }[]>`
      select nspname as name, has_schema_privilege(${stored!.runtime_role}, oid, 'USAGE') as "runtimeUsage"
      from pg_namespace where nspname = any(${namespaces}::text[]) order by nspname
    `;
    assert.deepEqual(vendorSchemas.map(schema => schema.name), namespaces);
    assert.deepEqual(vendorSchemas.filter(schema => schema.runtimeUsage).map(schema => schema.name), ["public"]);

    await vendorOperator`
      alter table public.import_batch drop constraint import_batches_entity_check,
      add constraint import_batches_entity_check check (entity in ('categories', 'products', 'menus', 'inventory'))
    `;
    const preview = await check(200, "POST", previewPath, pricingUpload, owner.access_token);
    assert.equal(preview.total, 3);
    assert.equal(preview.failed, 0);
    const result = await api.inject({ method: "POST", url: "/api/v1/import_batches",
      payload: pricingUpload, headers: bearerHeaders(owner.access_token) });
    assert.equal(result.statusCode, 409);
    assert.match(result.json().message, /require migration 0017/);
  } finally {
    await vendorOperator`
      alter table public.import_batch drop constraint import_batches_entity_check,
      add constraint import_batches_entity_check check (entity in ('categories', 'products', 'menus', 'pricing_rules', 'inventory'))
    `.finally(() => vendorOperator.end());
  }
  assert.equal((await check(200, "POST", previewPath, rulesUpload, owner.access_token)).failed, 0);
  assert.equal((await check(201, "POST", "/import_batches", rulesUpload, owner.access_token)).failed, 0);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const [product] = await trading.select().from(products).where(eq(products.sku, "API-FIXTURE"));
    assert.equal(product?.price_minor, 1250);
    const [stock] = await trading.select().from(stockBalances).where(eq(stockBalances.product_id, product!.uuid));
    assert.equal(stock?.quantity, 12);
    const [menu] = await trading.select().from(menus).where(eq(menus.name, "Imported XLS menu"));
    assert.equal(menu?.items[0]?.product_id, product!.uuid);
    assert.equal(menu?.is_published, false);
    const [rule] = await trading.select().from(pricingRules).where(eq(pricingRules.name, "Imported service charge"));
    assert.equal(rule?.value, 525);
    assert.equal(rule?.is_active, false);
  });
  const stocked = await check(200, "GET", "/products?q=API-FIXTURE&page=1&limit=25", undefined, owner.access_token);
  assert.equal(stocked.stock, 0);
  assert.equal(stocked.stock_on_hand, 12);
  assert.equal((await check(200, "GET", `/products/${stocked.uuid}`, undefined, owner.access_token)).stock_on_hand, 12);
  const balanceDisplay = await check(200, "GET", "/stock_balances?q=Imported%20tea&page=1&limit=25", undefined, owner.access_token);
  assert.equal(balanceDisplay.product_name, "Imported tea");
  assert.equal(balanceDisplay.location_name, site.name);
  assert.equal(balanceDisplay.quantity, 12);
  const patio = await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const [location] = await trading.select({ uuid: locations.uuid }).from(locations).where(eq(locations.name, "Patio"));
    return location!.uuid;
  });
  assert.equal((await check(201, "POST", "/import_batches", {
    ...bundleUpload, entity: "inventory", location_uuid: patio,
  }, owner.access_token)).failed, 0);
  assert.equal((await check(200, "GET", `/products/${stocked.uuid}`, undefined, owner.access_token)).stock_on_hand, 24);
  assert.equal((await check(200, "GET", `/products/${stocked.uuid}`, undefined, staffSession.access_token)).stock_on_hand, 12);
  await check(200, "PATCH", `/users/${staffRecord.uuid}`, { permissions: ["inventory.adjust"] }, owner.access_token);
  const visibleBalance = await check(200, "GET", "/stock_balances?page=1&limit=25", undefined, staffSession.access_token);
  assert.equal(visibleBalance.location_id, site.uuid);
  assert.equal(await check(200, "GET", `/stock_balances?location_id=${patio}`, undefined, staffSession.access_token), undefined);
  const untracked = await check(201, "POST", "/products", { name: "Made to order", price_minor: 5000 }, owner.access_token);
  assert.equal((await check(200, "GET", `/products/${untracked.uuid}`, undefined, owner.access_token)).stock_on_hand, null);
  const sized = await check(201, "POST", "/products", {
    name: "Fixture rice", sku: "FIXTURE-RICE-500", variant_name: "500 g", price_minor: 4000,
    stock_unit: "gram", units_per_sale: 500, track_inventory: true, stock: 2000,
  }, owner.access_token);
  await check(400, "PATCH", `/products/${sized.uuid}`, { units_per_sale: 1000 }, owner.access_token);
  assert.equal((await check(200, "GET", `/products/${sized.uuid}`, undefined, owner.access_token)).stock_on_hand, 2000);
  const sizedDraft = await check(201, "POST", "/orders", {
    order_type: "dine_in", location: { id: site.uuid, name: site.name }, rules: [],
    currency_code: "INR", currency_exponent: 2,
    items: [{ product_id: sized.uuid, name: sized.name, qty: 2, unit_price_minor: 4000 }],
  }, owner.access_token);
  const confirmedSize = await check(200, "POST", `/orders/${sizedDraft.uuid}/confirm`, {}, owner.access_token);
  assert.equal(confirmedSize.items[0].name, "Fixture rice (500 g)");
  assert.equal(confirmedSize.items[0].inventory.units_per_sale, 500);
  assert.equal(confirmedSize.totals.grand_minor, 8000);
  assert.equal((await check(200, "GET", `/products/${sized.uuid}`, undefined, owner.access_token)).stock_on_hand, 1000);
  await check(200, "POST", `/orders/${sizedDraft.uuid}/cancel`, { reason_code: "fixture" }, owner.access_token);
  assert.equal((await check(200, "GET", `/products/${sized.uuid}`, undefined, owner.access_token)).stock_on_hand, 2000);
  await check(401, "GET", "/platform/vendors", undefined, staffSession.access_token);
  await check(401, "GET", "/products", undefined, admin.access_token);
  const staffActivity = await check(200, "GET", "/orders/activity?period=last_30_days", undefined, staffSession.access_token);
  assert.ok(staffActivity.period_total >= 1);
  const restrictedActivity = await check(200, "GET", "/orders/activity?location=" + patio, undefined, staffSession.access_token);
  assert.ok(Object.values(restrictedActivity).every(value => value === 0));
  await check(400, "GET", "/orders/activity?period=invalid", undefined, staffSession.access_token);
  const stockSummary = await api.inject({ url: "/api/v1/stock_balances?summary=true&limit=1", headers: bearerHeaders(staffSession.access_token) });
  assert.equal(stockSummary.statusCode, 200);
  assert.ok(stockSummary.json().key_value.summary.total >= 1);
  await check(200, "PATCH", `/users/${staffRecord.uuid}`, { revenue_visible: true }, owner.access_token);
  await check(200, "GET", "/analytics?period=this_week", undefined, staffSession.access_token);
  const mediaTargets = await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const [category] = await trading.insert(categories).values({ name: "Fixture media category" }).returning();
    const [product] = await trading.insert(products).values({
      name: "Fixture product", price_minor: 100, categories: [{ id: category!.uuid, name: category!.name }],
    }).returning();
    const [staff] = await trading.select().from(users).where(eq(users.role_code, "VENDOR_STAFF"));
    return { category: category!.uuid, product: product!.uuid, staff: staff!.uuid };
  });
  await check(400, "POST", "/vendor/images", {
    ...upload, kind: "product", entity_uuid: mediaTargets.product, category_id: randomUUID(),
  }, owner.access_token);
  const productImage = await check(201, "POST", "/vendor/images", {
    ...upload, kind: "product", entity_uuid: mediaTargets.product, category_id: mediaTargets.category,
  }, owner.access_token);
  assert.ok(productImage.url.includes(`/bizly/child/platform_fixture/menu_items/${mediaTargets.category}/${mediaTargets.product}/`));
  await check(403, "PATCH", `/products/${mediaTargets.product}`, { is_available: false }, staffSession.access_token);
  await check(200, "PATCH", `/users/${staffRecord.uuid}`, { permissions: ["tenant.catalog.edit"] }, owner.access_token);
  await check(200, "PATCH", `/products/${mediaTargets.product}`, { is_available: true }, staffSession.access_token);
  await check(403, "PATCH", `/products/${mediaTargets.product}`, { price_minor: 1 }, staffSession.access_token);
  const staffImage = await check(201, "POST", "/vendor/images", {
    ...upload, kind: "staff", entity_uuid: mediaTargets.staff,
  }, owner.access_token);
  assert.ok(staffImage.url.includes(`/bizly/child/platform_fixture/profile_images/staff/${mediaTargets.staff}/`));
  for (const kind of ["owner", "background"]) {
    const image = await check(201, "POST", "/vendor/images", { ...upload, kind }, owner.access_token);
    assert.ok(image.url.includes(`/bizly/parent/platform_fixture/profile_images/${kind}/`));
  }
  assert.deepEqual([...buckets], ["bizly"]);
  const previousRequest = randomUUID();
  const previousBucket = "vendor-platform-fixture";
  const previousChecksum = createHash("sha256").update(Buffer.from(logoContent, "base64")).digest("hex");
  const previousPath = `platform_fixture/profile_images/staff/${mediaTargets.staff}/${previousRequest}-${previousChecksum}.png`;
  const [previousImage] = await parent.db.insert(images).values({
    vendor_id: stored!.id, entity_uuid: mediaTargets.staff, kind: "staff", bucket: previousBucket,
    object_path: previousPath, content_type: "image/png",
    url: storageOrigin + "/storage/v1/object/authenticated/" + previousBucket + "/" + previousPath,
  }).returning();
  objects.add(previousBucket + "/" + previousPath);
  const retriedImage = await check(201, "POST", "/vendor/images", {
    ...upload, kind: "staff", request_id: previousRequest, entity_uuid: mediaTargets.staff,
  }, owner.access_token);
  assert.equal(retriedImage.uuid, previousImage!.uuid);
  const previousPreview = await check(200, "GET", `/vendor/images/${previousImage!.uuid}/url`, undefined, owner.access_token);
  assert.ok(previousPreview.url.includes("/object/sign/" + previousBucket + "/" + previousPath));
  const small = await check(201, "POST", "/platform/plans", { ...planInput, code: "tiny", name: "Tiny fixture", staff_limit: 0 }, admin.access_token);
  await check(409, "POST", `/platform/vendors/${vendor.uuid}/plan`, { plan_id: small.id }, admin.access_token);
  const payments = `/platform/vendors/${vendor.uuid}/payments`;
  const previous = new Date(Date.now() - 12 * 86400000).toISOString();
  const expired = new Date(Date.now() - 8 * 86400000).toISOString();
  const payment = { payment_status: "paid", amount_minor: 1000, reference: "fixture-old", recorded_at: previous, expires_at: expired };
  const [paid, replayed] = await Promise.all([
    check(201, "POST", payments, payment, admin.access_token),
    check(201, "POST", payments, payment, admin.access_token),
  ]);
  assert.equal(replayed.id, paid.id);
  await check(409, "POST", payments, { ...payment, amount_minor: 2000 }, admin.access_token);
  await check(200, "GET", "/business", undefined, owner.access_token);
  await check(403, "POST", "/categories", { name: "Read-only fixture" }, owner.access_token);
  const renewal = { ...payment, reference: "fixture-renewal", expires_at: new Date(Date.now() + 10 * 86400000).toISOString() };
  await check(201, "POST", payments, { ...renewal, reference: "fixture-unpaid", payment_status: "unpaid" }, admin.access_token);
  await check(403, "POST", "/categories", { name: "Read-only fixture" }, owner.access_token);
  await check(201, "POST", payments, renewal, admin.access_token);
  await check(201, "POST", "/categories", { name: "Renewed fixture" }, owner.access_token);

  const day = 86400000;
  const expiresAt = Date.parse(renewal.expires_at);
  const weekBeforeExpiry = new Date(expiresAt - 7 * day);
  await schedulePlatformJobs(parent.db, weekBeforeExpiry);
  await schedulePlatformJobs(parent.db, weekBeforeExpiry);
  for (const days of [7, 1]) {
    const key = `expiry-${days}:${vendor.uuid}:${renewal.expires_at}`;
    const [job] = await parent.db.select().from(platformJobs).where(eq(platformJobs.key, key));
    assert.ok(job);
    const dueAt = new Date(expiresAt - days * day);
    assert.equal(job.run_after.getTime(), dueAt.getTime());
    assert.equal(await processPlatformJob(worker, new Date(dueAt.getTime() - 1), [job.id]), false);
    assert.equal(await processPlatformJob(worker, dueAt, [job.id]), true);
    assert.equal(await processPlatformJob(worker, dueAt, [job.id]), false);
  }
  assert.equal(mail.filter(message => message.to === vendorInput.owner_email && message.text.includes("approaching expiry")).length, 2);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    await deliverInboxNotifications(trading, new Date());
    assert.equal(await trading.$count(notifications, and(
      eq(notifications.user_id, ownerRecord!.uuid), eq(notifications.type, "subscription_expiry"),
    )), 2);
  });

  await check(200, "PATCH", `/users/${staffRecord.uuid}`, {
    permissions: ["tenant.order.cancel"], discount_limit_bps: 1000, discount_max_minor: 50,
  }, owner.access_token);
  const noticeProduct = await check(201, "POST", "/products", {
    name: "Order notice fixture", price_minor: 950, track_inventory: false,
  }, owner.access_token);
  await check(200, "PATCH", `/products/${noticeProduct.uuid}`, { price_minor: 1000 }, owner.access_token);
  const priceAudit = await check(200, "GET", "/audit_events?action=product.price_updated", undefined, owner.access_token);
  assert.deepEqual([priceAudit.before, priceAudit.after], [{ price_minor: 950 }, { price_minor: 1000 }]);
  const grantAudit = await check(200, "GET", "/audit_events?action=user.access_updated", undefined, owner.access_token);
  assert.deepEqual(grantAudit.after.permissions, ["tenant.order.cancel"]);
  assert.equal(Object.hasOwn(grantAudit.after, "password"), false);
  const orderDraft = {
    order_type: "take_away", location: { id: site.uuid, name: site.name },
    items: [{ product_id: noticeProduct.uuid, name: noticeProduct.name, qty: 1, unit_price_minor: 1000 }],
  };
  const online = await check(201, "POST", "/orders", orderDraft, staffSession.access_token);
  const onlinePath = `/orders/${online.uuid}`;
  const confirmation = { idempotency_key: "catalog-notice-confirm", discount: { type: "fixed", value: 50 } };
  const quoteInput = { ...orderDraft, draft_id: online.uuid, discount: confirmation.discount };
  const { pricing_version: staffPricingVersion, ...quote } = await check(200, "POST", "/orders/preview", quoteInput, staffSession.access_token);
  assert.match(staffPricingVersion, /^[a-f0-9]{64}$/);
  await check(403, "POST", "/orders/preview", { ...quoteInput, discount: { type: "fixed", value: 51 } }, staffSession.access_token);
  await check(403, "POST", onlinePath + "/confirm", {
    ...confirmation, discount: { type: "fixed", value: 51 },
  }, staffSession.access_token);
  assert.equal((await check(200, "GET", onlinePath, undefined, staffSession.access_token)).status, "draft");
  for (let replay = 0; replay < 2; replay++) {
    const confirmed = await check(200, "POST", onlinePath + "/confirm", confirmation, staffSession.access_token);
    assert.equal(confirmed.totals.grand_minor, 950);
    assert.deepEqual(confirmed.totals, quote);
    await check(200, "POST", onlinePath + "/payments", { method: "Cash" }, staffSession.access_token);
  }
  await check(409, "POST", onlinePath + "/confirm", { ...confirmation, discount: null }, staffSession.access_token);
  const analyticsUrl = "/api/v1/analytics?period=today&by_staff=true&charts=true&location=" + site.uuid;
  const readOwnerAnalytics = async () => {
    const response = await api.inject({ url: analyticsUrl, headers: bearerHeaders(owner.access_token) });
    assert.equal(response.statusCode, 200, response.body);
    return response.json();
  };
  const beforeCancellation = await readOwnerAnalytics();
  await check(403, "GET", "/analytics?by_staff=true", undefined, staffSession.access_token);
  await check(200, "POST", onlinePath + "/cancel", { reason_code: "Fixture cancellation" }, staffSession.access_token);
  const afterCancellation = await readOwnerAnalytics();
  const takeawayValue = (report: typeof beforeCancellation) =>
    Number(report.data.find((row: { currency_code: string }) => row.currency_code === "INR")?.takeaway_minor ?? 0);
  const staffValue = (report: typeof beforeCancellation) =>
    Number(report.key_value.staff_sales.find((row: { creator_id: string; currency_code: string }) =>
      row.creator_id === staffRecord.uuid && row.currency_code === "INR")?.sales_minor ?? 0);
  assert.equal(takeawayValue(beforeCancellation) - takeawayValue(afterCancellation), 950);
  assert.equal(staffValue(beforeCancellation) - staffValue(afterCancellation), 950);
  const timeline = (report: typeof beforeCancellation) => report.key_value.charts.timeline
    .filter((row: { currency_code: string }) => row.currency_code === "INR");
  assert.equal(timeline(beforeCancellation).length, 6);
  const chartPaid = (report: typeof beforeCancellation) => timeline(report)
    .reduce((total: number, row: { paid: string }) => total + Number(row.paid), 0);
  assert.equal(chartPaid(beforeCancellation) - chartPaid(afterCancellation), 950);
  const heatCount = (report: typeof beforeCancellation) => report.key_value.charts.heat
    .reduce((total: number, row: { count: number }) => total + row.count, 0);
  assert.equal(heatCount(beforeCancellation) - heatCount(afterCancellation), 1);
  await check(409, "POST", onlinePath + "/cancel", { reason_code: "Fixture cancellation" }, staffSession.access_token);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 86400000);
    const audit = await trading.select().from(auditEvents).where(and(
      eq(auditEvents.action, "order.confirmed"), sql`${auditEvents.entity}->>'id' = ${online.uuid}`,
    ));
    assert.equal(audit.length, 1);
    assert.equal(audit[0]?.actor.id, staffRecord.uuid);
    assert.deepEqual(audit[0]?.before, { status: "draft", discount: null, totals: null });
    assert.deepEqual((audit[0]?.after as { discount: unknown }).discount, confirmation.discount);
    assert.equal((audit[0]?.after as { totals: { grand_minor: number } }).totals.grand_minor, 950);
    const [cancellationEvent] = await trading.select().from(auditEvents).where(and(
      eq(auditEvents.action, "order.cancelled"), sql`${auditEvents.entity}->>'id' = ${online.uuid}`,
    ));
    assert.ok(cancellationEvent);
    assert.equal(cancellationEvent.actor.id, staffRecord.uuid);
    assert.match(JSON.stringify(cancellationEvent.after), /Fixture cancellation/);
    const events = new Set<string>();
    await publishReceiptUpdates(trading, vendor.uuid, async event => {
      assert.equal(event.resource, "orders");
      assert.equal(event.topic, `vendor:${vendor.uuid}:location:${site.uuid}`);
      events.add(event.event_id);
    }, now);
    assert.equal(events.size, 3);
    assert.equal(await queueDailyRefundReminders(trading, now), 0);
    await Promise.all([queueDailyRefundReminders(trading, tomorrow), queueDailyRefundReminders(trading, tomorrow)]);
    assert.equal(await queueDailyRefundReminders(trading, tomorrow), 0);
    await deliverInboxNotifications(trading, tomorrow);
    const inbox = await trading.select().from(notifications).where(eq(notifications.user_id, ownerRecord!.uuid));
    assert.deepEqual(inbox.filter(notice => notice.ref?.id === online.uuid).map(notice => notice.type).sort(),
      ["refund_due", "refund_reminder", "staff_cancellation"]);
  });
  await check(200, "POST", onlinePath + "/refunds/cancellation/settle", {}, owner.access_token);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    assert.equal(await queueDailyRefundReminders(trading, new Date(Date.now() + 2 * 86400000)), 0);
  });

  const paidOrder = await check(201, "POST", "/orders", {
    order_type: "take_away", currency_code: vendorInput.currency_code, currency_exponent: 2,
    location: { id: site.uuid, name: site.name },
    items: [{ product_id: noticeProduct.uuid, name: noticeProduct.name, qty: 1, unit_price_minor: 1000 }],
  }, owner.access_token);
  const paidPath = `/orders/${paidOrder.uuid}`;
  await check(200, "POST", paidPath + "/confirm", { idempotency_key: "refund-return-confirm" }, owner.access_token);
  await check(200, "POST", paidPath + "/payments", { method: "Card" }, owner.access_token);
  await check(200, "POST", paidPath + "/complete", {}, owner.access_token);
  const returnItems = [{ item_id: paidOrder.items[0].id, qty: 1 }];
  await check(422, "POST", paidPath + "/returns", { items: returnItems, refund_minor: 1001, reason_note: "Above payment" }, owner.access_token);
  await check(422, "POST", paidPath + "/returns", { items: returnItems, refund_minor: 900 }, owner.access_token);
  const returned = await check(200, "POST", paidPath + "/returns", {
    items: returnItems, refund_minor: 900, reason_note: "Fixture adjustment",
  }, owner.access_token);
  assert.equal(returned.returns[0].refund_minor, 900);
  assert.equal(returned.returns[0].items[0].refund_minor, 900);
  assert.equal(returned.refund_pending, true);
  const nextDay = new Date(Date.now() + day);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    assert.equal(await queueDailyRefundReminders(trading, nextDay), 1);
  });
  await check(200, "POST", paidPath + `/refunds/${returned.returns[0].id}/settle`, {}, owner.access_token);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    await deliverInboxNotifications(trading, nextDay);
    const inbox = await trading.select().from(notifications).where(eq(notifications.user_id, ownerRecord!.uuid));
    assert.deepEqual(inbox.filter(notice => notice.ref?.id === paidOrder.uuid).map(notice => notice.type), ["refund_due"]);
  });

  const editProduct = await check(201, "POST", "/products", {
    name: "Revision fixture stock", price_minor: 1000, track_inventory: true, stock: 3,
  }, owner.access_token);
  const menuItem = { product_id: editProduct.uuid, name: editProduct.name, price_minor: 800, display_order: 0 };
  const editMenu = await check(201, "POST", "/menus", {
    name: "Revision offer", items: [menuItem], is_active: true,
  }, owner.access_token);
  const revisionSale = {
    ...orderDraft, menu: { id: editMenu.uuid, name: "Untrusted name" },
    currency_code: vendorInput.currency_code, currency_exponent: 2, discount: { type: "fixed", value: 50 },
    items: [{ ...menuItem, qty: 1, unit_price_minor: 1000 }],
  };
  const eligibleMenus = await api.inject({ url: "/api/v1/orders/menus", headers: bearerHeaders(owner.access_token) });
  assert.equal(eligibleMenus.statusCode, 200, eligibleMenus.body);
  assert.ok(eligibleMenus.json().data.some((menu: { uuid: string }) => menu.uuid === editMenu.uuid));
  const editQuote = await check(200, "POST", "/orders/preview", revisionSale, owner.access_token);
  assert.equal(editQuote.grand_minor, 750);
  await check(422, "POST", "/orders/preview", { ...revisionSale, discount: { type: "fixed", value: 801 } }, owner.access_token);
  const catalogQuote = await check(200, "POST", "/orders/preview", { ...revisionSale, menu: null }, owner.access_token);
  assert.equal(catalogQuote.grand_minor, 950);
  await check(409, "POST", "/orders", { ...revisionSale, expected_totals: { ...editQuote, grand_minor: 1 } }, owner.access_token);
  const zeroRule = await check(201, "POST", "/pricing_rules", {
    name: "Quote version fixture", kind: "charge", value_type: "fixed", value: 0, is_auto_apply: true,
  }, owner.access_token);
  const changedQuote = await check(200, "POST", "/orders/preview", revisionSale, owner.access_token);
  assert.equal(changedQuote.grand_minor, editQuote.grand_minor);
  assert.notEqual(changedQuote.pricing_version, editQuote.pricing_version);
  await check(409, "POST", "/orders", { ...revisionSale, expected_totals: editQuote }, owner.access_token);
  await check(200, "DELETE", `/pricing_rules/${zeroRule.uuid}`, undefined, owner.access_token);
  const editing = await check(201, "POST", "/orders", { ...revisionSale, expected_totals: editQuote }, owner.access_token);
  assert.equal(editing.menu.name, "Revision offer");
  const editingPath = `/orders/${editing.uuid}`;
  await check(409, "POST", editingPath + "/confirm", { expected_version: new Date(0).toISOString() }, owner.access_token);
  const editConfirmed = await check(200, "POST", editingPath + "/confirm", { expected_version: editing.updated_time }, owner.access_token);
  assert.deepEqual({ ...editConfirmed.totals, pricing_version: editQuote.pricing_version }, editQuote);
  assert.deepEqual(editConfirmed.items.map((item: { total_minor: number; discount_minor: number }) =>
    [item.total_minor, item.discount_minor]), [[750, 50]]);
  const revision = { expected_version: editConfirmed.updated_time, items: [{ ...editConfirmed.items[0], qty: 2 }] };
  await check(403, "PATCH", editingPath + "/revision", revision, staffSession.access_token);
  await check(409, "PATCH", editingPath + "/revision", { ...revision, items: [{ ...revision.items[0], qty: 4 }] }, owner.access_token);
  assert.equal((await check(200, "GET", editingPath, undefined, owner.access_token)).updated_time, editConfirmed.updated_time);
  await check(200, "PATCH", `/products/${editProduct.uuid}`, { price_minor: 1200 }, owner.access_token);
  await check(200, "PATCH", `/menus/${editMenu.uuid}`, { items: [{ ...menuItem, price_minor: 900 }] }, owner.access_token);
  assert.equal((await check(200, "GET", editingPath, undefined, owner.access_token)).items[0].unit_price_minor, 800);
  await check(200, "PATCH", `/users/${staffRecord.uuid}`, { permissions: ["tenant.order.edit"] }, owner.access_token);
  const outside = await check(201, "POST", "/orders", {
    ...orderDraft, location: { id: patio, name: "Patio" }, currency_code: vendorInput.currency_code, currency_exponent: 2,
  }, owner.access_token);
  const outsidePath = `/orders/${outside.uuid}`;
  const outsideConfirmed = await check(200, "POST", outsidePath + "/confirm", {}, owner.access_token);
  await check(404, "PATCH", outsidePath + "/revision", { expected_version: outsideConfirmed.updated_time, customer_name: "Blocked" }, staffSession.access_token);
  const legacyLocationOrder = await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const [originalSite] = await trading.select().from(locations).where(eq(locations.uuid, site.uuid));
    assert.ok(originalSite);
    const [legacy] = await trading.update(orders).set({ location: { id: originalSite.id, name: site.name } })
      .where(eq(orders.uuid, editing.uuid)).returning({ version: orders.updated_time });
    return legacy!;
  });
  const edited = await check(200, "PATCH", editingPath + "/revision", {
    ...revision, expected_version: legacyLocationOrder.version.toISOString(), location: { id: site.uuid, name: site.name }, discount: null,
  }, staffSession.access_token);
  assert.equal(edited.location.id, site.uuid);
  assert.equal(edited.totals.grand_minor, 1600);
  assert.equal(edited.items[0].total_minor, 1600);
  assert.equal(edited.items[0].unit_price_minor, 800);
  const [editAudit] = await withVendorDatabase(parent.db, vendor.uuid, credentials, trading =>
    trading.select().from(auditEvents).where(eq(auditEvents.action, "order.edited")));
  assert.equal(editAudit?.actor.id, staffRecord.uuid);
  assert.deepEqual([editAudit?.before, editAudit?.after].map(snapshot =>
    (snapshot as { totals: { grand_minor: number } }).totals.grand_minor), [750, 1600]);
  await check(409, "PATCH", editingPath + "/revision", revision, owner.access_token);
  await check(200, "POST", editingPath + "/complete", {}, owner.access_token);
  await check(409, "PATCH", editingPath + "/revision", { ...revision, expected_version: edited.updated_time }, owner.access_token);
  const balance = await check(200, "GET", "/stock_balances?q=Revision%20fixture%20stock", undefined, owner.access_token);
  assert.equal(balance.quantity, 1);
  const adjustment = { kind: "movement", product: editProduct.uuid, location: balance.location_id,
    quantity: 2, reason: "Fixture delivery", reference: randomUUID() };
  await check(403, "POST", "/stock_balances/adjust", adjustment, staffSession.access_token);
  const firstAdjustment = await check(200, "POST", "/stock_balances/adjust", adjustment, owner.access_token);
  assert.deepEqual(firstAdjustment, { before: 1, after: 3 });
  assert.deepEqual(await check(200, "POST", "/stock_balances/adjust", adjustment, owner.access_token), firstAdjustment);
  await check(409, "POST", "/stock_balances/adjust", { ...adjustment, quantity: 3 }, owner.access_token);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: vendorInput.timezone, weekday: "short" }).format(new Date());
  const tomorrow = (["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday) + 1) % 7;
  await check(200, "PATCH", `/menus/${editMenu.uuid}`, { schedule: { days: [tomorrow], start: "10:00", end: "11:00" } }, owner.access_token);
  const afterSchedule = await api.inject({ url: "/api/v1/orders/menus", headers: bearerHeaders(owner.access_token) });
  assert.ok(!afterSchedule.json().data.some((menu: { uuid: string }) => menu.uuid === editMenu.uuid));
  await check(409, "POST", "/orders/preview", revisionSale, owner.access_token);
  await withVendorDatabase(parent.db, vendor.uuid, credentials, trading => trading.insert(products).values(
    Array.from({ length: 101 }, (_, index) => ({ name: `Scale checkout fixture ${index}`, price_minor: 100 }))));
  const beyondPage = await check(201, "POST", "/products", { name: "Scale checkout fixture latest", price_minor: 100 }, owner.access_token);
  const pageTwo = await api.inject({
    url: "/api/v1/products?q=Scale%20checkout%20fixture&page=2&limit=100", headers: bearerHeaders(owner.access_token),
  });
  assert.equal(pageTwo.json().pagination.total_record_count, 102);
  assert.ok(pageTwo.json().data.some((product: { uuid: string }) => product.uuid === beyondPage.uuid));

  const grant = await check(200, "POST", "/vendor/device-grants", { device_uuid: deviceUuid }, owner.access_token);
  const lifecycle = `/platform/vendors/${vendor.uuid}/lifecycle`;
  await check(200, "POST", lifecycle, { action: "suspend", reason: "Fixture suspension" }, admin.access_token);
  await check(403, "GET", "/business", undefined, owner.access_token);
  assert.equal((await check(200, "GET", "/device/lifecycle", undefined, undefined, grant.device_grant)).status, "suspended");
  const sale = { reference: "fixture-held-cash", sequence: 1, version: 1, kind: "cash_open", occurredAt: new Date().toISOString(), payload: { drawer: "Test", openingMinor: 10 } };
  assert.equal((await check(200, "POST", "/device/receipts", sale, undefined, grant.device_grant)).status, "needs_attention");
  await check(200, "POST", lifecycle, { action: "resume", reason: "Fixture resume" }, admin.access_token);
  const deletionRequest = { reason: "Fixture owner deletion request" };
  const deletionResults = await Promise.all(Array.from({ length: 5 }, (_, index) => api.inject({ method: "POST",
    url: "/api/v1/vendor/deletion-requests", payload: deletionRequest,
    headers: { ...bearerHeaders(owner.access_token), "x-fixture-request": String(index) },
  })));
  assert.deepEqual(deletionResults.map(result => result.statusCode).sort(), [202, 409, 409, 409, 409]);
  const held = await check(200, "GET", "/vendor/held-uploads", undefined, owner.access_token);
  const replay = `/vendor/held-uploads/${held.receipts[0].uuid}/retry`;
  await check(200, "POST", replay, undefined, owner.access_token);
  await check(200, "POST", replay, undefined, owner.access_token);
  assert.equal(await withVendorDatabase(parent.db, vendor.uuid, credentials, db => db.$count(cashSessions)), 1);
  await check(400, "POST", lifecycle, { action: "delete", reason: "Fixture", confirmation: "Wrong" }, admin.access_token);
  const deleted = await check(200, "POST", lifecycle, { action: "delete", reason: "Fixture deletion", confirmation: vendor.business_name }, admin.access_token);
  assert.equal(deleted.status, "pending_deletion");
  await check(403, "POST", "/auth/sign-in", ownerCredentials);
  await check(200, "POST", lifecycle, { action: "restore", reason: "Fixture restore" }, admin.access_token);
  await check(200, "POST", "/auth/sign-in", ownerCredentials);
  const { user: adminUser } = await check(200, "GET", "/platform/auth/me", undefined, admin.access_token);
  const deletedAt = Date.now() - 31 * day;
  await platformLifecycle(parent.db, adminUser.uuid,
    vendor.uuid, "delete", "Expired fixture deletion", vendor.business_name, new Date(deletedAt));
  await check(409, "POST", lifecycle, { action: "restore", reason: "too late" }, admin.access_token);
  const filesRoot = process.env.PLATFORM_VENDOR_FILES_ROOT!;
  const targetFiles = join(filesRoot, vendor.uuid);
  await mkdir(filesRoot);
  await writeFile(targetFiles, "Fixture obstacle");
  await schedulePlatformJobs(parent.db);
  const deadline = new Date(deletedAt + 30 * day).toISOString();
  const [warning] = await parent.db.select().from(platformJobs).where(eq(platformJobs.key, `purge-warning:${vendor.uuid}:${deadline}`));
  assert.ok(warning);
  assert.equal(warning.run_after.getTime(), deletedAt + 25 * day);
  assert.equal(await processPlatformJob(worker, new Date(warning.run_after.getTime() - 1), [warning.id]), false);
  assert.equal(await processPlatformJob(worker, warning.run_after, [warning.id]), true);
  assert.equal(mail.filter(message => message.to === vendorInput.owner_email && message.text.includes("scheduled for permanent deletion")).length, 1);
  for (let count = 0; count < 20; count++) {
    if (!await processPlatformJob(worker)) break;
  }
  assert.equal(await parent.db.$count(purgeReceipts, eq(purgeReceipts.vendor_uuid, vendor.uuid)), 0);
  assert.equal((await check(200, "GET", "/device/lifecycle", undefined, undefined, grant.device_grant)).status, "pending_deletion");
  await unlink(targetFiles);
  await mkdir(targetFiles);
  await writeFile(join(targetFiles, "vendor-document"), "Fixture vendor data");
  await processPlatformJob(worker, new Date(Date.now() + 61000));
  await assert.rejects(stat(targetFiles), { code: "ENOENT" });
  assert.equal(await parent.db.$count(purgeReceipts, eq(purgeReceipts.vendor_uuid, vendor.uuid)), 1);
  assert.equal((await check(200, "GET", "/device/lifecycle", undefined, undefined, grant.device_grant)).status, "purged");
  assert.equal(await parent.db.$count(vendorOwners, eq(vendorOwners.vendor_id, stored!.id)), 0);
  assert.equal(await parent.db.$count(images, eq(images.vendor_id, stored!.id)), 0);
  assert.equal(objects.size, 0);
  assert.equal(await parent.db.$count(platformJobs, eq(platformJobs.vendor_id, stored!.id)), 0);
  await check(200, "POST", "/platform/auth/sign-out", undefined, admin.access_token);
  await check(401, "GET", "/platform/overview", undefined, admin.access_token);
  assert.equal(await parent.db.$count(plans, and(eq(plans.code, "fixture"), eq(plans.is_active, true))), 1);
  console.log("Verified platform API, SMTP retry, activation, billing, connected order events, refund and expiry notices, device holds, restore and purge.");
  if (browser) await runBrowser();
} finally {
  transport.close();
  smtp.close();
  s3Fixture.close();
  await api.close();
  await managed.close();
  await client.end({ timeout: 5 });
  await catalog.end({ timeout: 5 });
  await parent.close();
}
