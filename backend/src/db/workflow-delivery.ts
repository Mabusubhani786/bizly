import { and, asc, eq, isNull, lte } from "drizzle-orm";
import { notifications, users } from "../../drizzle/schema.ts";
import { notificationOutbox, realtimeOutbox } from "../../drizzle/workflow-schema.ts";
import type { TradingDb } from "./workflow-connections.ts";

export async function deliverInboxNotifications(db: TradingDb, now: Date) {
  return db.transaction(async tx => {
    const pending = await tx.select().from(notificationOutbox).where(and(
      eq(notificationOutbox.channel, "in_app"), isNull(notificationOutbox.delivered_at),
      isNull(notificationOutbox.failed_at), lte(notificationOutbox.deliver_after, now),
    )).orderBy(notificationOutbox.deliver_after, notificationOutbox.id).limit(50).for("update", { skipLocked: true });
    for (const item of pending) {
      const { kind, productUuid, quantity } = item.payload;
      if (kind !== "low_stock" || typeof productUuid !== "string" || typeof quantity !== "number") {
        await tx.update(notificationOutbox).set({ failed_at: now, last_error_code: "INVALID_NOTIFICATION", attempts: item.attempts + 1 })
          .where(eq(notificationOutbox.id, item.id));
        continue;
      }
      const [recipient] = await tx.select({ uuid: users.uuid }).from(users)
        .where(and(eq(users.uuid, item.recipient_id), eq(users.status, "active")));
      if (!recipient) {
        await tx.update(notificationOutbox).set({ failed_at: now, last_error_code: "RECIPIENT_INACTIVE", attempts: item.attempts + 1 })
          .where(eq(notificationOutbox.id, item.id));
        continue;
      }
      await tx.insert(notifications).values({ user_id: recipient.uuid, type: kind, text: `Stock is low (${quantity} remaining).`,
        ref: { kind: "product", id: productUuid }, created_by: "system" });
      await tx.update(notificationOutbox).set({ delivered_at: now, attempts: item.attempts + 1 })
        .where(eq(notificationOutbox.id, item.id));
    }
    return pending.length;
  });
}

export type ReceiptBroadcast = (event: { event_id: string; topic: string; resource: "receipts"; version: 1 }) => Promise<void>;

export async function publishReceiptUpdates(db: TradingDb, vendorUuid: string, publish: ReceiptBroadcast, now: Date) {
  const claimed = await db.transaction(async tx => {
    const pending = await tx.select().from(realtimeOutbox).where(and(isNull(realtimeOutbox.published_at),
      isNull(realtimeOutbox.failed_at), lte(realtimeOutbox.available_at, now)))
      .orderBy(asc(realtimeOutbox.available_at), asc(realtimeOutbox.id)).limit(8).for("update", { skipLocked: true });
    for (const row of pending) {
      await tx.update(realtimeOutbox).set({ attempts: row.attempts + 1, available_at: new Date(now.getTime() + 120000) })
        .where(eq(realtimeOutbox.id, row.id));
    }
    return pending;
  });
  for (const row of claimed) {
    const attempt = row.attempts + 1;
    const lease = and(eq(realtimeOutbox.id, row.id), eq(realtimeOutbox.attempts, attempt), isNull(realtimeOutbox.published_at));
    try {
      await publish({ event_id: row.uuid, topic: `vendor:${vendorUuid}:location:${row.location_id}`, resource: "receipts", version: 1 });
    } catch {
      const retryAt = new Date(now.getTime() + Math.min(3600000, 2000 * 2 ** attempt));
      await db.update(realtimeOutbox).set(attempt >= 8 ? { failed_at: new Date() } : { available_at: retryAt }).where(lease);
      continue;
    }
    await db.update(realtimeOutbox).set({ published_at: new Date() }).where(lease);
  }
  return claimed.length;
}

export function supabaseReceiptBroadcast(projectUrl: string, key: string): ReceiptBroadcast {
  const endpoint = new URL("/realtime/v1/api/broadcast", projectUrl);
  if (endpoint.protocol !== "https:") throw new Error("Realtime publishing requires an HTTPS project URL.");
  return async ({ topic, ...payload }) => {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic, event: "invalidate", payload, private: true }] }),
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Realtime publish failed with HTTP " + response.status);
    await response.body?.cancel();
  };
}
