/**
 * stock_ledger (SCHEMA.md §3.9) — the immutable audit trail behind
 * `Product.stock`.
 *
 * Every movement writes one entry with before/after, reason and actor (FR-044).
 * `Product.stock` holds the running total for cheap reads and for the atomic
 * conditional update that prevents overselling (AC-23); this collection is the
 * explanation of how it got there.
 *
 * `delta` is signed: negative for a sale, positive for a restock. Append-only — a
 * correction is a new opposing entry, never an edit (BR-015).
 */

import mongoose, { Schema, type Model } from "mongoose";
import { immutableDocument } from "./shared/immutable.ts";
import { createdOnlyOptions, namedRef } from "./shared/fields.ts";

export const STOCK_REASONS = [
  "opening_stock",
  "order_confirmed",
  "order_edited",
  "order_cancelled",
  "return_restocked",
  "manual_adjustment",
  "import",
] as const;

export type StockReason = (typeof STOCK_REASONS)[number];

export interface IStockLedgerEntry {
  product: { _id: mongoose.Types.ObjectId; name: string };
  /** Signed change in units. */
  delta: number;
  before: number;
  after: number;
  reason: StockReason;
  note?: string;
  /** Set when the movement came from an order. */
  order_id?: mongoose.Types.ObjectId;
  /** Who made the change (FR-044). */
  actor: { _id: mongoose.Types.ObjectId; name: string };
  created_date?: Date;
}

export type StockLedgerDocument = mongoose.Document<unknown, object, IStockLedgerEntry> &
  IStockLedgerEntry;

const stockLedgerSchema = new Schema<StockLedgerDocument>(
  {
    product: { type: namedRef("Product"), required: true },
    delta: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: "Stock delta must be a whole number of units",
      },
    },
    before: { type: Number, required: true },
    after: { type: Number, required: true },
    reason: { type: String, required: true, enum: STOCK_REASONS },
    note: { type: String, trim: true, maxlength: 500 },
    order_id: { type: Schema.Types.ObjectId, ref: "Order" },
    actor: { type: namedRef("User"), required: true },
  },
  { ...createdOnlyOptions, collection: "stock_ledger" }
);

// The per-product history view is the only read pattern.
stockLedgerSchema.index({ "product._id": 1, created_date: -1 });
stockLedgerSchema.index({ order_id: 1 });

immutableDocument(stockLedgerSchema);

export const StockLedger: Model<StockLedgerDocument> =
  (mongoose.models.StockLedger as Model<StockLedgerDocument>) ??
  mongoose.model<StockLedgerDocument>("StockLedger", stockLedgerSchema);

export default StockLedger;
