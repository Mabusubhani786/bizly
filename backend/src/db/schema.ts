/**
 * Post-install step 1: make the database match the schemas.
 *
 * Creates every collection and index declared in `src/schemas/`, and drops any
 * index that is no longer declared. Runs no inserts — the database is empty
 * afterwards, by design. Seed data is a separate, explicit command.
 *
 *   npm run db:schema
 */

import mongoose from "mongoose";

import connectDB from "../config/db/dbConfig.ts";
import "../schemas/index.ts";

const main = async () => {
  await connectDB();

  const models = Object.values(mongoose.models);

  for (const model of models) {
    await model.syncIndexes();
    console.log(`  ${model.collection.name}`);
  }

  console.log(`Schema applied: ${models.length} collections, no data written`);

  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Schema creation failed:", error);
  process.exit(1);
});