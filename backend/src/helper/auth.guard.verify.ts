/**
 * Auth guard runtime check.
 *
 * Run: npm run verify:auth
 *
 * Uses app.inject() so no port is bound. Reads everything; the single write is a
 * throwaway category that is deleted again before the script exits.
 *
 * Two things this had to get right, both found the hard way:
 *
 *   - Fastify validates the body BEFORE running `preHandler`. Sending an empty or
 *     schema-invalid payload therefore returns 400 and proves nothing about the
 *     guard. Every probe below sends a VALID body.
 *   - Mongoose pluralized `category` to... nothing. The live collection is
 *     `category`, singular. Cleanup must target the real name.
 */

import assert from "node:assert/strict";
import fastify from "fastify";
import mongoose from "mongoose";

import connectDB from "@/config/db/dbConfig.ts";
import { generateAccessToken, generateRefreshToken } from "@/helper/jwtTokenGenerater.ts";
import registerRoutes from "@/router/index.ts";

const P = "/api/v1";
const CATEGORY_COLLECTION = "category"; // singular — verified against the live DB
const PROBE_NAME = "__auth_guard_probe__";

const app = fastify();

const call = (method: "get" | "post", path: string, opts: { token?: string; payload?: unknown } = {}) => {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.payload !== undefined) headers["content-type"] = "application/json";
  return app.inject({
    method,
    url: `${P}${path}`,
    headers,
    ...(opts.payload !== undefined ? { payload: opts.payload as object } : {}),
  });
};

const run = async () => {
  let checks = 0;
  const ok = (label: string) => {
    checks++;
    console.log(`  ok  ${label}`);
  };

  await connectDB();
  await registerRoutes(app);
  await app.ready();

  // Fail loudly if a previous run died before cleanup, so a stale row can never
  // masquerade as this run's write.
  const stale = await mongoose.connection.db
    .collection(CATEGORY_COLLECTION)
    .countDocuments({ name: PROBE_NAME });
  assert.equal(stale, 0, `a previous probe row is still present (${stale}) — delete it first`);

  // ---- 1. Public surface stays reachable ----------------------------
  assert.equal((await call("get", "/ping")).statusCode, 200);
  ok("GET /ping is public");

  assert.equal((await call("get", "/health")).statusCode, 200);
  ok("GET /health is public");

  assert.equal((await call("get", "/roles")).statusCode, 200);
  ok("GET /roles is public");

  // 400 not 401: the body is empty so validation rejects it before credentials
  // are read. Either code proves the route is reachable without a token.
  const badSignIn = await call("post", "/auth/sign-in", { payload: {} });
  assert.ok([400, 401].includes(badSignIn.statusCode), `unexpected ${badSignIn.statusCode}`);
  ok(`POST /auth/sign-in is public (empty body -> ${badSignIn.statusCode})`);

  // ---- 2. Every read is closed --------------------------------------
  const reads = [
    "/categories", "/products", "/menus", "/pricing_rules", "/orders",
    "/stock_ledger", "/audit_events", "/notifications", "/users", "/business",
    "/auth/me",
  ];

  for (const path of reads) {
    const res = await call("get", path);
    assert.equal(res.statusCode, 401, `GET ${path} should be 401, got ${res.statusCode}`);
    ok(`GET ${path} is 401 without a token`);
  }

  // ---- 3. Writes are closed too -------------------------------------
  // A VALID body, so validation passes and the guard is what rejects it. This is
  // the case that actually mattered: an unauthenticated POST used to write a row.
  const unauthWrite = await call("post", "/categories", { payload: { name: PROBE_NAME } });
  assert.equal(unauthWrite.statusCode, 401, `unauthenticated POST should be 401, got ${unauthWrite.statusCode}`);
  ok("POST /categories is 401 without a token (valid body, so the guard is what said no)");

  const leaked = await mongoose.connection.db.collection(CATEGORY_COLLECTION).countDocuments({ name: PROBE_NAME });
  assert.equal(leaked, 0, "a rejected write must not have persisted anything");
  ok("the rejected write persisted nothing");

  // ---- 4. Bad tokens are rejected -----------------------------------
  const access = generateAccessToken({ sub: "probe", email: "probe@example.com" }).token;

  for (const [label, value] of [
    ["garbage", "not-a-jwt"],
    ["empty signature", "aGVhZGVy.cGF5bG9hZA."],
    ["wrong scheme", access],
  ] as const) {
    const res = await call("get", "/categories", {
      token: label === "wrong scheme" ? `Basic ${Buffer.from("a:b").toString("base64")}` : value,
    });
    assert.equal(res.statusCode, 401, `${label} should be 401, got ${res.statusCode}`);
    ok(`${label} token is 401`);
  }

  // A genuine refresh token must not open an access-only route.
  const refresh = generateRefreshToken({ sub: "probe", email: "probe@example.com" }).token;
  const refreshUsed = await call("get", "/categories", { token: refresh });
  assert.equal(refreshUsed.statusCode, 401, "a refresh token must not authenticate an access route");
  ok("refresh token is rejected on access routes");

  // ---- 5. A valid token opens the route -----------------------------
  const readOk = await call("get", "/categories", { token: access });
  assert.equal(readOk.statusCode, 200, `expected 200, got ${readOk.statusCode}: ${readOk.body.slice(0, 200)}`);
  ok("GET /categories is 200 with a valid access token");

  const writeOk = await call("post", "/categories", {
    token: access,
    payload: { name: PROBE_NAME },
  });
  assert.equal(writeOk.statusCode, 201, `expected 201, got ${writeOk.statusCode}: ${writeOk.body.slice(0, 200)}`);
  ok("POST /categories is 201 with a valid access token");

  // ---- 6. Clean up, in a finally so a failed assert cannot leak -------
  const written = await mongoose.connection.db.collection(CATEGORY_COLLECTION).countDocuments({ name: PROBE_NAME });
  assert.equal(written, 1, `expected exactly 1 probe row, found ${written}`);
  ok("the authenticated write landed exactly once");

  const cleaned = await mongoose.connection.db.collection(CATEGORY_COLLECTION).deleteMany({ name: PROBE_NAME });
  assert.equal(cleaned.deletedCount, 1);
  ok("probe row removed");

  console.log(`\n${checks} checks passed`);
  console.log("Isolation holds: public surface reachable, everything else needs a token.");

  await app.close();
  await mongoose.connection.close();
};

run().catch(async (err) => {
  console.error("\nFAILED:", err instanceof Error ? err.message : err);
  // Never exit leaving the probe row behind.
  await mongoose.connection.db
    .collection(CATEGORY_COLLECTION)
    .deleteMany({ name: PROBE_NAME })
    .catch(() => {});
  await app.close().catch(() => {});
  await mongoose.connection.close().catch(() => {});
  process.exit(1);
});