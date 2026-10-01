/**
 * Client (tenant) databases — database-per-vendor.
 *
 * The parent database holds six collections and nothing else: customer, user,
 * role, user_auth_token, audit_event, plan. Everything a vendor owns lives in
 * that vendor's own database, which gets the 14 client collections and no
 * `customer` collection.
 *
 * Client databases are created on demand when a vendor is onboarded, so a fresh
 * cluster starts with just the parent database.
 *
 * `useDb` is what keeps this cheap: it hands back a Mongoose instance scoped to
 * another database while reusing the one pooled connection. Without a cache flag
 * every call would build a new instance and recompile all 14 models, so it is on.
 */

import mongoose from "mongoose";

import { clientDbPrefix } from "../config/db/dbConfig.ts";
import CLIENT_MODELS from "../schemas/client/index.ts";

/** The database name for a given customer. */
export const clientDbName = (customerId: string): string =>
  `${clientDbPrefix}${customerId}`;

/**
 * A Mongoose instance bound to one customer's database, with all 14 client models
 * compiled onto it. Call this instead of importing client models directly.
 */
export const clientDb = (customerId: string): mongoose.Connection => {
  const conn = mongoose.connection.useDb(clientDbName(customerId), { useCache: true });

  for (const [modelName, schema] of CLIENT_MODELS) {
    if (!conn.models[modelName]) {
      conn.model(modelName, schema);
    }
  }

  return conn;
};

/**
 * Create a client's collections and indexes. This is what onboarding a vendor
 * calls, once, right after the `customer` document is written.
 */
export const provisionClientDb = async (
  customerId: string
): Promise<mongoose.Connection> => {
  const conn = clientDb(customerId);

  for (const model of Object.values(conn.models)) {
    await model.syncIndexes();
  }

  console.log(
    `Client database ready: ${clientDbName(customerId)} (${Object.keys(conn.models).length} collections)`
  );

  return conn;
};

/** Every client database currently on the cluster. */
export const listClientDbs = async (): Promise<string[]> => {
  const { databases } = await mongoose.connection.db!.admin().listDatabases();
  return databases.map((d) => d.name).filter((name) => name.startsWith(clientDbPrefix));
};

/** Drop every client database. Used by `npm run db:reset`. */
export const dropAllClientDbs = async (): Promise<string[]> => {
  const client = mongoose.connection.getClient();
  const names = await listClientDbs();

  for (const name of names) {
    await client.db(name).dropDatabase();
  }

  return names;
};