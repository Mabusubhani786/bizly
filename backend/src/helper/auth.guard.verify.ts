import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fastify from "fastify";
import { client } from "../../drizzle/index.ts";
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
  })).statusCode, 200);
  console.log("Postgres health and bearer-token route checks passed.");
} finally {
  await app.close();
  await client.end({ timeout: 5 });
}
