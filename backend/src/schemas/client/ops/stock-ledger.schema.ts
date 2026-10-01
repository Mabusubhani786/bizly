/**
 * Stock ledger (F-15) — the immutable audit trail behind `Product.stock`.
 *
 * Every movement writes one entry with before/after, reason and actor (FR-044).
 * `Product.stock` holds the running total for cheap reads and for the atomic
 * conditional update that prevents overselling (AC-23); this collection is the
 * explanation of how it got there.
 *
 * `delta` is signed: negative for a sale, positive for a restock. The document
 * is append-only — a correction is a new opposing entry, never an edit
 * (BR-015).
 */

import mongoose, { Schema } from "mongoose";
import { immutableDocument } from "../../shared/immutable.ts";

export const STOCK_REASONS = [
  "order_confirmed",
  "order_edited",
  "order_cancelled",
  "return_restocked",
  "manual_adjustment",
  "opening_stock",
] as const;

export type StockReason = (typeof STOCK_REASONS)[number];

export interface IStockLedgerEntry {
  customer_id: mongoose.Types.ObjectId;
  product_id: mongoose.Types.ObjectId;
  /** Signed change in units. */
  delta: number;
  quantity_before: number;
  quantity_after: number;
  reason: StockReason;
  reason_note?: string;
  order_id?: mongoose.Types.ObjectId;
  /** Who made the change (FR-044). */
  actor_id: mongoose.Types.ObjectId;
  created_date?: Date;
}

export type StockLedgerDocument = mongoose.Document<unknown, object, IStockLedgerEntry> & IStockLedgerEntry;

export const stockLedgerSchema = new Schema<StockLedgerDocument>(
  {
    customer_id: { type: Schema.Types.ObjectId, ref: "Customer", required: true, index: true },
    product_id: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    delta: {
      type: Number,
      required: true,
      validate: {
        validator: Number.isInteger,
        message: "Stock delta must be a whole number of units",
      },
    },
    quantity_before: { type: Number, required: true },
    quantity_after: { type: Number, required: true },
    reason: { type: String, required: true, enum: STOCK_REASONS },
    reason_note: { type: String, trim: true, maxlength: 500 },
    order_id: { type: Schema.Types.ObjectId, ref: "Order" },
    actor_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: { createdAt: "created_date", updatedAt: false }, collection: "stock_ledger" }
);

// stack §10 index; supports the per-product history view.
stockLedgerSchema.index({ customer_id: 1, product_id: 1, created_date: -1 });
stockLedgerSchema.index({ customer_id: 1, order_id: 1 });

immutableDocument(stockLedgerSchema);
