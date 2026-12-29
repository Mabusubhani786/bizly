import { and, eq, sql } from "drizzle-orm";
import { users } from "../../drizzle/schema.ts";
import { cashMovements, cashSessions } from "../../drizzle/workflow-schema.ts";
import { DatabaseSetupError } from "./database-address.ts";
import { ReceiptIssue, type Receipt } from "./sync-stock.ts";
import type { TradingDb, TradingTransaction } from "./workflow-connections.ts";

export async function lockCashSession(tx: TradingTransaction, receipt: Receipt, reference: string) {
  const [session] = await tx.select().from(cashSessions).where(and(
    eq(cashSessions.reference, reference), eq(cashSessions.location_id, receipt.location_id),
  )).for("update");
  if (!session || receipt.occurred_at < session.opened_at || (session.closed_at && receipt.occurred_at > session.closed_at)) {
    throw new ReceiptIssue("invalid_cash_session", "Cash movement falls outside the drawer session.");
  }
  return session;
}

export async function postCashMovement(
  tx: TradingTransaction, receipt: Receipt, reference: string,
  kind: "in" | "out" | "sale" | "refund", delta: number, note?: string,
) {
  const session = await lockCashSession(tx, receipt, reference);
  await tx.insert(cashMovements).values({
    receipt_id: receipt.uuid, session_id: session.uuid, kind, delta_minor: delta,
    note: note ?? null, created_by: receipt.user_id,
  });
}

export async function cashReview(db: TradingDb, sessionUuid: string, actorUuid: string) {
  const [actor] = await db.select().from(users).where(eq(users.uuid, actorUuid));
  if (!actor || actor.status !== "active" || !["VENDOR_OWNER", "VENDOR_STAFF"].includes(actor.role_code)) {
    throw new DatabaseSetupError("Active staff or Owner required.");
  }
  const [session] = await db.select().from(cashSessions).where(eq(cashSessions.uuid, sessionUuid));
  if (!session || (actor.role_code === "VENDOR_STAFF" &&
      !actor.locations.some((location) => location.id === session.location_id))) {
    throw new DatabaseSetupError("Cash session is unavailable.");
  }
  const blind = { reference: session.reference, closedAt: session.closed_at, countedMinor: session.counted_minor, note: session.note };
  if (actor.role_code !== "VENDOR_OWNER" && !actor.revenue_visible) return blind;
  const movements = await db.select({ kind: cashMovements.kind, delta: sql<number>`sum(${cashMovements.delta_minor})::bigint`.mapWith(Number) })
    .from(cashMovements).where(eq(cashMovements.session_id, sessionUuid)).groupBy(cashMovements.kind);
  const expected = session.opening_minor + movements.reduce((sum, movement) => sum + movement.delta, 0);
  return { ...blind, expectedMinor: expected, differenceMinor: session.counted_minor === null ? null : session.counted_minor - expected, movements };
}
