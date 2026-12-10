/**
 * Backup the 3 legacy collections to JSON, then drop them.
 *
 *   npx tsx src/db/drop-legacy.ts
 *
 * The pre-migration per-tenant model used `customer`, `role` and `plan`. Nothing
 * in the current code reads them — all 12 current collections are self-contained —
 * but "nothing reads it" is not the same as "you will not want it". Export first,
 * confirm the export has the documents, then drop. Restoring is `mongorestore`
 * or a short script against the JSON.
 *
 * Writes to backend/legacy-backup-<timestamp>.json, which is inside the repo, so
 * check .gitignore before committing — these are real documents.
 *
 * ponytail: one script instead of a `--drop-legacy` flag on db:reset, because
 * db:reset drops all 15 collections including the 12 live ones. This touches only
 * the three nobody reads.
 */

import { writeFile } from "node:fs/promises";
import mongoose from "mongoose";

import connectDB from "../config/db/dbConfig.ts";

/** Names taken from the live database, not from schema.ts — these have no model. */
const LEGACY = ["customer", "role", "plan"] as const;

const main = async () => {
  await connectDB();
  const db = mongoose.connection.db;
  const live = new Set((await db.listCollections().toArray()).map((c) => c.name));

  const backup: Record<string, unknown[]> = {};
  for (const name of LEGACY) {
    if (!live.has(name)) {
      console.log(`  skip ${name} (not present)`);
      continue;
    }
    const docs = await db.collection(name).find({}).toArray();
    // JSON.stringify on a BSON doc yields extended-JSON-ish output for
    // ObjectId/Date, which `EJSON.parse` reads back exactly.
    backup[name] = JSON.parse(JSON.stringify(docs));
    console.log(`  ${name}: ${docs.length} document(s)`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out = `legacy-backup-${stamp}.json`;
  await writeFile(out, JSON.stringify(backup, null, 2));

  // Verify before destroying anything. A backup that cannot be parsed is not a backup.
  const written: Record<string, unknown[]> = JSON.parse(
    await (await import("node:fs/promises")).readFile(out, "utf8")
  );
  const expected = Object.values(backup).reduce((n, docs) => n + docs.length, 0);
  const actual = Object.values(written).reduce((n, docs) => n + docs.length, 0);
  if (expected !== actual) {
    throw new Error(`backup verification failed: wrote ${expected}, read back ${actual}`);
  }
  console.log(`\nBackup verified: ${actual} document(s) -> ${out}`);
  console.log("This file contains real data — do not commit it.");

  for (const name of LEGACY) {
    if (!(name in backup)) continue;
    await db.collection(name).drop();
    console.log(`  dropped ${name}`);
  }

  const remaining = (await db.listCollections().toArray()).map((c) => c.name).sort();
  console.log(`\n${remaining.length} collections remain: ${remaining.join(", ")}`);

  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Legacy drop failed:", error);
  process.exit(1);
});