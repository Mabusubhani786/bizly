import fastify, { LogController } from "fastify";
import cors from "@fastify/cors";
import { client, db, initializeTradingDatabase } from "./drizzle/index.ts";
import { business } from "./drizzle/schema.ts";
import registerRoutes from "@/router/index.ts";
import { databaseErrorCode, DatabaseSetupError } from "./src/db/database-address.ts";

const environment = process.env.NODE_ENV || "development";
const server = fastify({
  logController: new LogController({ disableRequestLogging: true }),
  logger: environment === "test" ? false : {
    level: process.env.LOG_LEVEL?.trim() || "info",
    ...(environment === "development" ? {
      transport: {
        target: "pino-pretty",
        options: { translateTime: "HH:MM:ss Z", ignore: "pid,hostname" },
      },
    } : {}),
    serializers: {
      req: (request) => ({ id: request.id, method: request.method }),
      err: (error) => ({ type: "Error", message: "", stack: "", code: databaseErrorCode(error) }),
    },
  },
});
const DEFAULT_PORT = 4000;

/**
 * Origins allowed to call this API, from CORS_ORIGINS (comma-separated).
 *
 * This is an allowlist on purpose. `origin: true` reflects whatever the browser
 * sent, which lets any site on the internet read authenticated responses - the
 * exact thing CORS exists to prevent. A bearer token in localStorage limits the
 * damage, but an allowlist is the control that actually stops it.
 */
const corsOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:5173,http://127.0.0.1:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const start = async () => {
  const trading = await initializeTradingDatabase(server.log);
  server.addHook("onClose", trading.close);
  if (!trading.managed) {
    await db.select({ id: business.id, uuid: business.uuid }).from(business).limit(1);
    server.log.info({ event: "db.standalone.verified" }, "Standalone trading database connection verified");
  }

  // Registered before routes so the preflight hook is in place first.
  await server.register(cors, {
    origin: corsOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    // `Authorization` matters here: sign-in is fine, but /auth/me and /auth/revoke
    // send a bearer token and fail the preflight without this.
    allowedHeaders: ["Content-Type", "Authorization", "X-Organization-Code", "X-User-Id", "X-Client-Id", "X-Device-Grant"],
    maxAge: 86400,
  });

  await registerRoutes(server);
  const port = Number(process.env.PORT) || DEFAULT_PORT;

  const address = await server.listen({ port });
  server.log.info({ event: "api.listening", address, databaseMode: trading.managed ? "registry" : "standalone" }, "Backend API listening");
};

start().catch(async (error: unknown) => {
  const code = databaseErrorCode(error);
  const reason = error instanceof DatabaseSetupError ? error.message :
    code === "42P01" ? "The database schema is missing. Set BIZLY_DATABASE_MODE=registry for a prepared Bizly cluster, or use a migrated standalone trading database." :
    code === "EADDRINUSE" ? "The API port is already in use. Set PORT to an available port." :
    `Check the PostgreSQL connection and API configuration${code ? ` (${code})` : ""}.`;
  server.log.error({ event: "api.startup.failed", code, reason }, "Backend startup failed");
  await server.close().catch(() => {});
  await client.end({ timeout: 5 }).catch(() => {});
  process.exitCode = 1;
});
