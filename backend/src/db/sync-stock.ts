import { and, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { products } from "../../drizzle/schema.ts";
import { cashSessions, notificationOutbox, reconciliationExceptions, stockBalances, stockMovements, syncReceipts } from "../../drizzle/workflow-schema.ts";
import { users } from "../../drizzle/schema.ts";
import type { TradingTransaction } from "./workflow-connections.ts";
import { queueTradingNotice } from "./workflow-delivery.ts";

export type Receipt = typeof syncReceipts.$inferSelect;
export class ReceiptIssue extends Error {
  constructor(readonly kind: string, message: string) { super(message); }
}

export async function flagReceipt(tx: TradingTransaction, receipt: Receipt, kind: string, detail: Record<string, unknown>, dedupe = kind + ":" + receipt.reference) {
  const [exception] = await tx.insert(reconciliationExceptions).values({
    kind, receipt_id: receipt.uuid, dedupe_key: dedupe, detail, created_by: receipt.user_id,
  }).onConflictDoNothing().returning({ uuid: reconciliationExceptions.uuid });
  if (exception && kind === "negative_stock") {
    await queueTradingNotice(tx, "stock_shortage", exception.uuid, { kind: "reconciliation_exception", id: exception.uuid });
  }
}

export async function applyStock(
  tx: TradingTransaction, receipt: Receipt, productUuid: string, value: { delta: number } | { counted: number }, reason: string,
) {
  const [product] = await tx.select().from(products).where(eq(products.uuid, productUuid));
  if (!product || !product.track_inventory) throw new ReceiptIssue("invalid_stock_product", "Product does not track stock.");
  await tx.insert(stockBalances).values({ location_id: receipt.location_id, product_id: productUuid }).onConflictDoNothing();
  const key = and(eq(stockBalances.location_id, receipt.location_id), eq(stockBalances.product_id, productUuid));
  const [balance] = await tx.select().from(stockBalances).where(key).for("update");
  await tx.insert(stockMovements).values({
    location_id: receipt.location_id, product_id: productUuid, receipt_id: receipt.uuid,
    device_id: receipt.device_id, actor_id: receipt.user_id, occurred_at: receipt.occurred_at, reason,
    ...value, created_by: receipt.user_id,
  });

  const stream = and(eq(stockMovements.location_id, receipt.location_id), eq(stockMovements.product_id, productUuid));
  const [baseline] = await tx.select({ counted: stockMovements.counted, at: stockMovements.occurred_at })
    .from(stockMovements).innerJoin(syncReceipts, eq(syncReceipts.uuid, stockMovements.receipt_id))
    .where(and(stream, isNotNull(stockMovements.counted)))
    .orderBy(desc(stockMovements.occurred_at), desc(syncReceipts.reference)).limit(1);
  // A count already includes movements at or before its timestamp, regardless of upload order.
  const [movement] = await tx.select({ delta: sql<number>`coalesce(sum(${stockMovements.delta}), 0)::integer` })
    .from(stockMovements).where(and(stream, baseline ? gt(stockMovements.occurred_at, baseline.at) : undefined));
  const quantity = (baseline?.counted ?? 0) + (movement?.delta ?? 0);
  await tx.update(stockBalances).set({ quantity, updated_by: receipt.user_id }).where(key);
  if (balance && balance.quantity > 0 && quantity === 0) {
    const onShift = await tx.selectDistinct({ uuid: cashSessions.opened_by }).from(cashSessions)
      .where(and(eq(cashSessions.location_id, receipt.location_id), isNull(cashSessions.closed_at)));
    await queueTradingNotice(tx, "out_of_stock", receipt.uuid + ":" + productUuid, { kind: "product", id: productUuid },
      onShift.map(user => user.uuid));
  }
  if (quantity < 0) {
    await flagReceipt(tx, receipt, "negative_stock", { productUuid, locationUuid: receipt.location_id, quantity },
      "negative_stock:" + receipt.location_id + ":" + productUuid);
  } else if (balance && balance.quantity < 0) {
    // Recovery ends the shortage; the next one raises its own exception.
    await tx.update(reconciliationExceptions).set({ resolved_at: new Date(), resolution: "stock_recovered" })
      .where(and(eq(reconciliationExceptions.dedupe_key, "negative_stock:" + receipt.location_id + ":" + productUuid),
        isNull(reconciliationExceptions.resolved_at)));
  }
  if (balance && balance.quantity > product.low_stock_threshold && quantity <= product.low_stock_threshold) {
    const owners = await tx.select({ uuid: users.uuid }).from(users)
      .where(and(eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active")));
    if (owners.length) await tx.insert(notificationOutbox).values(owners.map((owner) => ({
      recipient_id: owner.uuid, event_key: "low_stock:" + receipt.reference + ":" + productUuid,
      channel: "in_app" as const, payload: { kind: "low_stock", productUuid, quantity, locationUuid: receipt.location_id },
    }))).onConflictDoNothing();
  }
}
