import fastify from "fastify";
import cors from "@fastify/cors";
import connectDB from "@/config/db/dbConfig.ts";
import registerRoutes from "@/router/index.ts";

const server = fastify();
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
  await connectDB();

  // Registered before routes so the preflight hook is in place first.
  await server.register(cors, {
    origin: corsOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    // `Authorization` matters here: sign-in is fine, but /auth/me and /auth/revoke
    // send a bearer token and fail the preflight without this.
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  });

  await registerRoutes(server);
  const port = Number(process.env.PORT) || DEFAULT_PORT;

  server.listen({ port }, (err, address) => {
    if (err) {
      console.error(err);
      process.exit(1);
    }
    console.log(`Server listening at ${address}`);
    console.log(`CORS origins: ${corsOrigins.join(", ")}`);
  });
};

start();