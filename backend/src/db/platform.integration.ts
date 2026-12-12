import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import fastify from "fastify";
import cors from "@fastify/cors";
import { and, eq } from "drizzle-orm";
import postgres from "postgres";
import nodemailer from "nodemailer";
import { ownerActivations, plans, platformJobs, purgeReceipts, vendorOwners, vendors } from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { cashSessions, locations } from "../../drizzle/workflow-schema.ts";
import { approveDevice, confirmDeviceSnapshot, createWorkspaceSnapshot, registerDevice } from "./device-setup.ts";
import { ClusterConnections, connectionUrlForLog } from "./database-address.ts";
import { platformLifecycle } from "./platform-operations.ts";
import { processPlatformJob, refreshPlatformHealth, schedulePlatformJobs } from "./platform-worker.ts";
import { hashToken } from "../helper/token.helper.ts";
import { storedVendorConnection } from "./vendor-credentials.ts";
import { connectParent, withVendorDatabase } from "./workflow-connections.ts";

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
const vendorInput = { request_id: randomUUID(), business_name: "Platform Fixture", owner_name: "Fixture Owner",
  owner_email: "owner-platform@example.test", owner_phone: "+919876543210", country: "IN", timezone: "Asia/Kolkata", currency_code: "INR" };
const planInput = { code: "fixture", name: "Fixture plan", staff_limit: 2, location_limit: 1, is_active: true,
  price_minor: 2500, price_currency: "INR", billing_period: "monthly" };
const browser = process.env.BIZLY_PLATFORM_BROWSER === "1";

async function check(status: number, method: "GET" | "POST" | "PATCH", url: string, payload?: Record<string, unknown>, bearer?: string, grant?: string) {
  const response = await api.inject({ method, url: "/api/v1" + url,
    ...(payload ? { payload } : {}),
    headers: { ...(bearer ? { authorization: "Bearer " + bearer } : {}), ...(grant ? { "x-device-grant": grant } : {}) },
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
  await api.register(cors, { origin: "http://127.0.0.1:4178", methods: ["GET", "HEAD", "POST", "PATCH"] });
  if (browser) {
    api.get("/_fixture/platform-mail", (request) => {
      const { email } = request.query as { email: string };
      return mail.filter(message => message.to === email).map(message => message.text);
    });
  }
  await registerRoutes(api);
  if (browser) await api.listen({ host: "127.0.0.1", port: 41097 });
  const admin = await check(200, "POST", "/platform/auth/sign-in", { email: process.env.SUPER_ADMIN_EMAIL, password: adminPassword });
  await check(401, "GET", "/platform/vendors");
  const plan = await check(201, "POST", "/platform/plans", planInput, admin.access_token);
  const request = { ...vendorInput, plan_id: plan.id };
  await check(409, "POST", "/platform/vendors", { ...request, plan_id: 2147483647 }, admin.access_token);
  const [vendor, duplicate] = await Promise.all([
    check(202, "POST", "/platform/vendors", request, admin.access_token),
    check(202, "POST", "/platform/vendors", request, admin.access_token),
  ]);
  assert.equal(vendor.status, "pending");
  assert.equal(duplicate.uuid, vendor.uuid);
  assert.equal(vendor.jobs.filter((job: { kind: string }) => job.kind === "activation").length, 1);
  assert.equal((await check(202, "POST", "/platform/vendors", request, admin.access_token)).uuid, vendor.uuid);
  await check(409, "POST", "/platform/vendors", { ...request, business_name: "Duplicate Fixture", request_id: randomUUID() }, admin.access_token);
  assert.equal(await parent.db.$count(vendors), 1);
  const [stored] = await parent.db.select().from(vendors).where(eq(vendors.uuid, vendor.uuid));
  await catalog`create role ${catalog(stored!.runtime_role)} nologin`;
  const startedAt = Date.now();
  for (const minutes of [0, 2, 8, 40]) await processPlatformJob(worker, new Date(startedAt + minutes * 60000));
  const failed = await check(200, "GET", `/platform/vendors/${vendor.uuid}`, undefined, admin.access_token);
  assert.equal(failed.database_status, "failed");
  assert.equal(failed.jobs.find((job: { kind: string }) => job.kind === "provision")?.status, "failed");
  await catalog`drop role ${catalog(stored!.runtime_role)}`;
  await check(202, "POST", `/platform/vendors/${vendor.uuid}/retry`, undefined, admin.access_token);
  await processPlatformJob(worker);
  await processPlatformJob(worker);
  const ready = await check(200, "GET", `/platform/vendors/${vendor.uuid}`, undefined, admin.access_token);
  assert.equal(ready.database_status, "ready");
  assert.equal(ready.jobs.find((job: { kind: string }) => job.kind === "activation")?.attempts, 1);
  assert.equal(mail.length, 0);
  await processPlatformJob(worker, new Date(Date.now() + 62000));
  const activationToken = (message: string) => new URL(message.match(/http[^\s]+/)![0]).searchParams.get("token")!;
  const expiredToken = activationToken(mail[0]!.text);
  await parent.db.update(ownerActivations).set({ expires_at: new Date(Date.now() - 1000) }).where(eq(ownerActivations.token_hash, hashToken(expiredToken)));
  await check(400, "POST", "/auth/activate-owner", { token: expiredToken, password: ownerPassword });
  await check(202, "POST", `/platform/vendors/${vendor.uuid}/invite`, undefined, admin.access_token);
  await processPlatformJob(worker);
  const token = activationToken(mail[1]!.text);
  assert.notEqual(token, expiredToken);
  await check(200, "POST", "/auth/activate-owner", { token, password: ownerPassword });
  await check(400, "POST", "/auth/activate-owner", { token, password: ownerPassword });
  const ownerCredentials = { customer_code: vendor.customer_code, email: vendorInput.owner_email, password: ownerPassword };
  const owner = await check(200, "POST", "/auth/sign-in", ownerCredentials);
  await check(401, "GET", "/platform/overview", undefined, owner.access_token);
  await check(401, "GET", "/business", undefined, admin.access_token);
  const overview = await check(200, "GET", "/platform/overview", undefined, admin.access_token);
  assert.equal(overview.vendors.find((row: { status: string }) => row.status === "active").count, 1);
  assert.deepEqual(Object.keys(overview.trading ?? {}), []);
  await refreshPlatformHealth(worker);
  const healthy = await check(200, "GET", "/platform/overview", undefined, admin.access_token);
  assert.equal(healthy.worker_available, true);
  assert.deepEqual(healthy.trading, { orderCount: 0, heldReceipts: 0 });

  const [ownerRecord] = await parent.db.select().from(vendorOwners).where(eq(vendorOwners.vendor_id, stored!.id));
  const deviceUuid = await withVendorDatabase(parent.db, vendor.uuid, credentials, async trading => {
    const [site] = await trading.select().from(locations);
    const device = await registerDevice(trading, ownerRecord!.uuid, site!.uuid, "Test device");
    await approveDevice(trading, ownerRecord!.uuid, device.uuid, [ownerRecord!.uuid], new Date(Date.now() + 86400000));
    const snapshot = await createWorkspaceSnapshot(trading, ownerRecord!.uuid, site!.uuid);
    await confirmDeviceSnapshot(trading, device.uuid, ownerRecord!.uuid, snapshot.uuid);
    await trading.insert(users).values({ name: "Fixture staff", email: "fixture-staff@example.test", status: "invited" });
    return device.uuid;
  });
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
    headers: { authorization: `Bearer ${owner.access_token}`, "x-fixture-request": String(index) },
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
  await platformLifecycle(parent.db, adminUser.uuid,
    vendor.uuid, "delete", "Expired fixture deletion", vendor.business_name, new Date(Date.now() - 31 * 86400000));
  await check(409, "POST", lifecycle, { action: "restore", reason: "too late" }, admin.access_token);
  const filesRoot = process.env.PLATFORM_VENDOR_FILES_ROOT!;
  const targetFiles = join(filesRoot, vendor.uuid);
  await mkdir(filesRoot);
  await writeFile(targetFiles, "Fixture obstacle");
  await schedulePlatformJobs(parent.db);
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
  assert.equal(await parent.db.$count(platformJobs, eq(platformJobs.vendor_id, stored!.id)), 0);
  await check(200, "POST", "/platform/auth/sign-out", undefined, admin.access_token);
  await check(401, "GET", "/platform/overview", undefined, admin.access_token);
  assert.equal(await parent.db.$count(plans, and(eq(plans.code, "fixture"), eq(plans.is_active, true))), 1);
  console.log("Verified platform API, SMTP retry, activation, billing, device holds, restore and purge.");
  if (browser) await runBrowser();
} finally {
  transport.close();
  smtp.close();
  await api.close();
  await managed.close();
  await client.end({ timeout: 5 });
  await catalog.end({ timeout: 5 });
  await parent.close();
}
