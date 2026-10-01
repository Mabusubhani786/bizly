/**
 * Create one client's database — the 15 collections and their indexes, no rows.
 *
 * Called when a vendor is onboarded, after their `customer` document exists in
 * the parent database. Safe to re-run: `syncIndexes` is idempotent.
 *
 *   npm run db:client -- <customerId>
 */

import mongoose from "mongoose";

import connectDB from "../config/db/dbConfig.ts";
import { provisionClientDb } from "./client-db.ts";

const main = async () => {
  const customerId = process.argv[2];

  if (!customerId) {
    console.error("Usage: npm run db:client -- <customerId>");
    process.exit(1);
  }

  await connectDB();
  await provisionClientDb(customerId);
  await mongoose.disconnect();
};

main().catch((error) => {
  console.error("Client database creation failed:", error);
  process.exit(1);
});