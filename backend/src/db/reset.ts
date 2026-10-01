/**
 * Post-install maintenance: wipe the cluster back to a clean platform.
 *
 * The parent database keeps only the six platform collections — `customer`,
 * `user`, `role`, `user_auth_token`, `audit_event`, `plan`. Any other collection in it
 * is a leftover and gets dropped, including the client business tables that
 * lived here before each vendor got a database of their own.
 *
 * Every client database (`bizly_client_*`) is dropped whole, so each vendor's
 * catalog, orders and stock all go. Re-onboard the vendor and their database is
 * recreated by `npm run db:client -- <customerId>`.
 *
 * Accounts, roles, customers, live sessions and the audit trail survive, so the
 * reset stays accountable and nobody has to log in again.
 *
 *   npm run db:reset
 *
 * Unrecoverable.
 */

import mongoose from "mongoose";

import connectDB, { parentDbName } from "../config/db/dbConfig.ts";
import { dropAllClientDbs } from "./client-db.ts";
import "../schemas/index.ts";

const main = async () => {
  await connectDB();

  const db = mongoose.connection.db!;

  // Whatever the parent barrel registers IS the parent set. Deriving it beats a
  // hardcoded list, which silently drifts the moment a schema is added or renamed.
  const parent = Object.values(mongoose.models).map((model) => model.collection.name).sort();

  const all = (await db.listCollections().toArray()).map((entry) => entry.name).sort();
  const dropped = all.filter((name) => !parent.includes(name));

  console.log(`Parent database: ${parentDbName}`);
  console.log(`KEEP:  ${parent.length} collections`);
  for (const name of parent) {
    console.log(`  = ${name}`);
  }
  console.log(`DROP:  ${dropped.length} collections`);
  for (const name of dropped) {
    console.log(`  - ${name}`);
  }

  for (const name of dropped) {
    await db.dropCollection(name);
  }

  const clientDbs = await dropAllClientDbs();
  console.log(`DROP:  ${clientDbs.length} client databases`);
  for (const name of clientDbs) {
    console.log(`  - ${name}`);
  }

  console.log(
    `\nReset complete: ${parent.length} parent collections kept, ` +
      `${dropped.length} collections dropped, ${clientDbs.length} client databases dropped.`
  );

  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Reset failed:", error);
  process.exit(1);
});