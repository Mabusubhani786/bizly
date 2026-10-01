/**
 * Create one client's database — its collections and indexes, no rows.
 *
 * Called when a vendor is onboarded, after their `customer` document exists in
 * the parent database. Safe to re-run: `syncIndexes` is idempotent.
 *
 *   npm run db:client -- <customer_code>
 *
 * `customer_code`, not the ObjectId: it is the stable public handle and the
 * database suffix, so it outlives a rename of `business_name`.
 */

import mongoose from "mongoose";

import connectDB from "../config/db/dbConfig.ts";
import { provisionClientDb } from "./client-db.ts";

const main = async () => {
  const customerCode = process.argv[2];

  if (!customerCode) {
    console.error("Usage: npm run db:client -- <customer_code>");
    process.exit(1);
  }

  await connectDB();
  await provisionClientDb(customerCode);
  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Client database creation failed:", error);
  process.exit(1);
});
