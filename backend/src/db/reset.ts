/**
 * Post-install maintenance: wipe the database back to an empty slate.
 *
 *   npm run db:reset
 *
 * Destroys EVERYTHING. All 12 collections go (`business`, `user`,
 * `user_auth_token`, `category`, `product`, `menu`, `pricing_rule`, `order`,
 * `stock_ledger`, `notification`, `audit_event`, `counter`) plus every index.
 * Accounts, sessions and the audit trail do NOT survive. Then re-run
 * `npm run db:schema && npm run db:post-install` to get back to a working
 * install.
 *
 * Single database now (SCHEMA.md §2), so this is one `dropDatabase()`. The old
 * version also swept every `bizly_client_*` database — that loop is gone with
 * the collections it was dropping.
 *
 * `dropDatabase()` is the whole implementation: iterating collections and
 * truncating each is the same result spelled out slowly, and forgetting one is
 * how partial wipes happen.
 *
 * THE GUARD: a remote host refuses to run without `--force`. The default
 * `.env.example` points at Atlas, where this script would otherwise be one
 * typo away from deleting real data. Localhost needs no flag because that is the
 * case where wiping is the intent.
 *
 *   npm run db:reset -- --force
 *
 * Unrecoverable. No backup, no undo.
 */

import mongoose from "mongoose";

import connectDB, { parentDbName } from "../config/db/dbConfig.ts";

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
        `  Database:       ${parentDbName}\n\n` +
        `  This drops every collection in "${parentDbName}" and every\n` +
        `  index. It is not reversible.\n\n` +
        `  If that is genuinely what you want:\n` +
        `      npm run db:reset -- --force\n\n` +
        `  If you meant a local database, point MONGODB_URI at localhost.\n`
    );
    await mongoose.disconnect();
    process.exit(1);
  }

  const collections = (await db.listCollections().toArray())
    .map((c) => c.name)
    .sort();

  console.log(`Host:            ${host}`);
  console.log(`DROP DATABASE:   ${parentDbName}`);
  console.log(`  - ${collections.length} collections`);
  for (const name of collections) console.log(`      - ${name}`);

  // One call. No per-collection loop to get wrong.
  await db.dropDatabase();
  console.log(`\nDropped database "${parentDbName}".`);

  console.log(
    `\nReset complete. Next: npm run db:schema && npm run db:post-install`
  );

  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Reset failed:", error);
  process.exit(1);
});