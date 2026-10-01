/**
 * Client (tenant) databases — database-per-vendor.
 *
 * The parent database holds six collections and nothing else: customer, user,
 * role, user_auth_token, audit_event, plan. Everything a vendor owns lives in
 * that vendor's own database, which gets the 10 client collections and no
 * `customer` collection.
 *
 * Client databases are created on demand when a vendor is onboarded, so a fresh
 * cluster starts with just the parent database.
 *
 * `useDb` is what keeps this cheap: it hands back a Mongoose instance scoped to
 * another database while reusing the one pooled connection. Without a cache flag
 * every call would build a new instance and recompile all 10 models, so it is on.
 */

import mongoose from "mongoose";

import { clientDbPrefix } from "../config/db/dbConfig.ts";
import { CUSTOMER_CODE_PATTERN } from "../schemas/parent/customer.schema.ts";
import CLIENT_MODELS from "../schemas/client/index.ts";

/**
 * The database name for a customer's `customer_code`.
 *
 * The code lands in a database name, so it is validated against the SAME
 * pattern the customer schema enforces rather than a second local copy - if the
 * two ever drift, an onboarding call fails here instead of at `useDb()`.
 *
 * `CUSTOMER_CODE_PATTERN` is a subset of what MongoDB permits in a database
 * name, so a passing code is always a legal one. A failure here can never have
 * come from a valid Customer document, so the throw is a bug signal rather than
 * user input to handle.
 */
export const clientDbName = (customerCode: string): string => {
  const code = customerCode.trim();

  if (!CUSTOMER_CODE_PATTERN.test(code)) {
    throw new Error(`Invalid customer_code: ${customerCode}`);
  }

  return `${clientDbPrefix}${code}`;
};

/**
 * A Mongoose instance bound to one customer's database, with all 14 client models
 * compiled onto it. Call this instead of importing client models directly.
 */
export const clientDb = (customerCode: string): mongoose.Connection => {
  const conn = mongoose.connection.useDb(clientDbName(customerCode), { useCache: true });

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
  customerCode: string
): Promise<mongoose.Connection> => {
  const conn = clientDb(customerCode);

  for (const model of Object.values(conn.models)) {
    await model.syncIndexes();
  }

  console.log(
    `Client database ready: ${clientDbName(customerCode)} (${Object.keys(conn.models).length} collections)`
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