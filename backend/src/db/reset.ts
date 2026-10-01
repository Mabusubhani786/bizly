/**
 * Post-install maintenance: wipe the cluster back to an empty slate.
 *
 *   npm run db:reset
 *
 * Destroys EVERYTHING. The parent database is dropped whole - every platform
 * collection included (`customer`, `user`, `role`, `user_auth_token`,
 * `audit_event`, `plan`) - and every client database (`bizly_client_*`) goes
 * with it. Accounts, roles, customers, sessions and the audit trail do NOT
 * survive. Then re-run `npm run db:schema && npm run db:post-install` to get
 * the platform back, and `npm run db:client -- <customer_code>` per tenant.
 *
 * `dropDatabase()` is the whole implementation: iterating collections and
 * truncating each is the same result spelled out slowly, and forgetting one is
 * how partial wipes happen.
 *
 * THE GUARD: a remote host refuses to run without `--force`. The default
 * `.env.example` points at Atlas, where this script would otherwise be one
 * typo away from deleting real customers. Localhost needs no flag because that
 * is the case where wiping is the intent.
 *
 *   npm run db:reset -- --force
 *
 * Unrecoverable. No backup, no undo.
 */

import mongoose from "mongoose";

import connectDB, { parentDbName } from "../config/db/dbConfig.ts";
import { dropAllClientDbs } from "./client-db.ts";

/** Hosts where wiping is assumed to be the point, so no flag is demanded. */
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", "0.0.0.0", "mongo", "mongodb"];

const force = process.argv.includes("--force");

const main = async () => {
  await connectDB();

  const db = mongoose.connection.db!;
  const host = mongoose.connection.host;

  // Checked after connecting, because the host Mongoose actually reached is the
  // only one that matters - re-parsing the URI could disagree with it.
  if (!force && !LOCAL_HOSTS.includes(host)) {
    console.error(
      `\n  REFUSING TO RESET\n\n` +
        `  Connected host: ${host}\n` +
        `  Parent database: ${parentDbName}\n\n` +
        `  This drops every collection in the parent database and every\n` +
        `  ${parentDbName}_client_* database. It is not reversible.\n\n` +
        `  If that is genuinely what you want:\n` +
        `      npm run db:reset -- --force\n\n` +
        `  If you meant a local database, point MONGODB_URI at localhost.\n`
    );
    await mongoose.disconnect();
    process.exit(1);
  }

  const parentCollections = (await db.listCollections().toArray()).map((c) => c.name).sort();
  const clientDbs = await db.admin().listDatabases();
  const clientNames = clientDbs.databases
    .map((d) => d.name)
    .filter((name) => name.startsWith(`${parentDbName}_client_`))
    .sort();

  console.log(`Host:            ${host}`);
  console.log(`DROP DATABASE:   ${parentDbName}`);
  console.log(`  - ${parentCollections.length} collections`);
  for (const name of parentCollections) console.log(`      - ${name}`);
  console.log(`DROP DATABASE:   ${clientNames.length} client databases`);
  for (const name of clientNames) console.log(`      - ${name}`);

  // One call. No per-collection loop to get wrong.
  await db.dropDatabase();
  console.log(`\nDropped parent database "${parentDbName}".`);

  // dropAllClientDbs re-lists, and the parent is already gone, so it cannot
  // accidentally include it.
  const droppedClients = await dropAllClientDbs();
  console.log(`Dropped ${droppedClients.length} client databases.`);

  console.log(
    `\nReset complete. Next: npm run db:schema && npm run db:post-install`
  );

  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Reset failed:", error);
  process.exit(1);
});