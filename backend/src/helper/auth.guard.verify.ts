import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fastify from "fastify";
import { client, db } from "../../drizzle/index.ts";
import { orders, PAYMENT_METHODS, userAuthTokens, users } from "../../drizzle/schema.ts";
import { generateAccessToken, generateRefreshToken } from "./jwtTokenGenerater.ts";
import registerRoutes from "../router/index.ts";

const app = fastify();
const path = (suffix: string) => "/api/v1" + suffix;

try {
  await registerRoutes(app);
  assert.equal((await app.inject(path("/ping"))).statusCode, 200);
  assert.equal((await app.inject(path("/health"))).statusCode, 200);
  assert.equal((await app.inject(path("/roles"))).statusCode, 200);
  for (const resource of ["categories", "products", "menus", "pricing_rules", "orders",
    "stock_ledger", "audit_events", "notifications", "users", "business", "auth/me"]) {
    assert.equal((await app.inject(path("/" + resource))).statusCode, 401, resource);
  }

  const identity = { sub: randomUUID(), email: "guard@example.test" };
  const access = generateAccessToken(identity).token;
  const refresh = generateRefreshToken(identity).token;
  assert.equal((await app.inject({
    url: path("/categories"), headers: { authorization: "Bearer " + refresh },
  })).statusCode, 401);
  assert.equal((await app.inject({
    url: path("/categories"), headers: { authorization: "Bearer " + access },
  })).statusCode, 401);

  const fixtureUrl = process.env.BIZLY_TEST_CLUSTER_URL;
  if (fixtureUrl && fixtureUrl === process.env.DATABASE_URL && new URL(fixtureUrl).hostname === "127.0.0.1") {
    await db.insert(users).values({ uuid: identity.sub, email: identity.email, role_code: "VENDOR_OWNER", status: "active",
      must_change_password: false });
    const sid = randomUUID();
    await db.insert(userAuthTokens).values({ uuid: sid, user_id: identity.sub, refresh_token_hash: randomUUID(),
      refresh_expires_at: new Date(Date.now() + 60_000), last_activity_at: new Date() });
    assert.equal((await app.inject({
      url: path("/categories"), headers: { authorization: "Bearer " + access },
    })).statusCode, 401);
    const currentAccess = generateAccessToken({ ...identity, sid }).token;
    assert.equal((await app.inject({
      url: path("/categories"), headers: { authorization: "Bearer " + currentAccess },
    })).statusCode, 200);
    const location = { id: randomUUID(), name: "Test counter" };
    for (const method of PAYMENT_METHODS) {
      const [order] = await db.insert(orders).values({
        order_type: "take_away", status: "confirmed", confirmed_at: new Date(), location,
        creator: { id: identity.sub, name: "Test owner" }, currency_code: "INR", currency_exponent: 2,
        totals: { subtotal_minor: 500, discount_minor: 0, taxable_base_minor: 500,
          tax_minor: 0, charge_minor: 0, rounding_minor: 0, grand_minor: 500 },
      }).returning();
      const url = path(`/orders/${order!.uuid}/payments`);
      const record = (method: string) => app.inject({ method: "POST", url,
        headers: { authorization: "Bearer " + currentAccess }, payload: { method } });
      assert.equal((await app.inject({ method: "POST", url, payload: { method } })).statusCode, 401);
      assert.equal((await record("Other")).statusCode, 422);
      const paid = await Promise.all([record(method), record(method)]);
      for (const response of paid) {
        assert.equal(response.statusCode, 200, response.body);
        const [updated] = response.json().data;
        assert.equal(updated.payment_status, "paid");
        assert.equal(updated.payments.length, 1);
        assert.equal(updated.payments[0].method, method);
        assert.equal(updated.payments[0].amount_minor, 500);
      }
      assert.equal((await record(method === "Cash" ? "UPI" : "Cash")).statusCode, 409);
    }
    console.log("Manual Cash, UPI and Card payment routes passed concurrent retry checks.");
  }
  console.log("Postgres health and bearer-token route checks passed.");
} finally {
  await app.close();
  await client.end({ timeout: 5 });
}
