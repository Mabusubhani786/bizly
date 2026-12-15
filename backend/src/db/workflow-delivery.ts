import { and, asc, eq, isNull, lte, sql } from "drizzle-orm";
import { notifications, orders, users } from "../../drizzle/schema.ts";
import { notificationOutbox, realtimeOutbox } from "../../drizzle/workflow-schema.ts";
import type { TradingDb, TradingTransaction } from "./workflow-connections.ts";
import { decryptVendorPassword, vendorCredentialKey } from "./vendor-credentials.ts";

const tradeNotices = {
  out_of_stock: "A product is out of stock.",
  stock_shortage: "A location has a stock shortage to reconcile.",
  staff_cancellation: "A staff member cancelled an order.",
  refund_due: "An order needs a manual refund.",
  refund_reminder: "An order still needs a manual refund.",
  subscription_expiry: "Your Bizly subscription is approaching expiry.",
} as const;

export async function queueTradingNotice(tx: TradingTransaction, kind: keyof typeof tradeNotices, eventId: string,
  reference: { kind: string; id: string }, staff: readonly string[] = []) {
  const owners = await tx.select({ uuid: users.uuid }).from(users)
    .where(and(eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active")));
  const recipients = new Set([...owners.map(owner => owner.uuid), ...staff]);
  if (recipients.size) await tx.insert(notificationOutbox).values([...recipients].map(recipient_id => ({
    recipient_id, event_key: kind + ":" + eventId, channel: "in_app" as const, payload: { kind, reference },
  }))).onConflictDoNothing();
}

export async function queueDailyRefundReminders(db: TradingDb, now: Date) {
  const result = await db.execute(sql`
    insert into public.notification_outbox (recipient_id, event_key, channel, payload, deliver_after)
    select owner.uuid, due.event_key, 'in_app',
      jsonb_build_object('kind', 'refund_reminder', 'reference', jsonb_build_object('kind', 'order', 'id', due.uuid)),
      ${now.toISOString()}::timestamptz
    from (
      select sale.uuid, 'refund_reminder:' || sale.uuid || ':' || local_day.today as event_key
      from public."order" as sale
      cross join (
        select coalesce(zone.name, 'UTC') as timezone
        from public.business as profile
        left join pg_catalog.pg_timezone_names as zone on zone.name = profile.timezone
        where profile.business_key = 'business'
      ) as profile
      cross join lateral (
        select (${now.toISOString()}::timestamptz at time zone profile.timezone)::date as today
      ) as local_day
      where sale.refund_pending and (
        (sale.cancellation->>'refund_due_minor')::bigint > 0
          and sale.cancellation->>'refund_settled_at' is null
          and ((sale.cancellation->>'at')::timestamptz at time zone profile.timezone)::date < local_day.today
        or exists (
          select 1 from jsonb_array_elements(sale.returns) as refund
          where (refund->>'refund_minor')::bigint > 0 and refund->>'refund_settled_at' is null
            and ((refund->>'at')::timestamptz at time zone profile.timezone)::date < local_day.today
        )
        or exists (
          select 1 from public.order_reversal as reversal
          where reversal.order_id = sale.uuid and reversal.refund_due_minor > 0 and reversal.refund_settled_at is null
            and (reversal.created_time at time zone profile.timezone)::date < local_day.today
        )
      )
    ) as due
    cross join public."user" as owner
    where owner.role_code = 'VENDOR_OWNER' and owner.status = 'active'
      and not exists (
        select 1 from public.notification_outbox as queued
        where queued.event_key = due.event_key and queued.recipient_id = owner.uuid and queued.channel = 'in_app'
      )
    order by due.uuid, owner.uuid
    limit 100
    on conflict (event_key, recipient_id, channel) do nothing
    returning id
  `);
  return result.length;
}

export async function deliverInboxNotifications(db: TradingDb, now: Date) {
  return db.transaction(async tx => {
    const pending = await tx.select().from(notificationOutbox).where(and(
      eq(notificationOutbox.channel, "in_app"), isNull(notificationOutbox.delivered_at),
      isNull(notificationOutbox.failed_at), lte(notificationOutbox.deliver_after, now),
    )).orderBy(notificationOutbox.deliver_after, notificationOutbox.id).limit(50).for("update", { skipLocked: true });
    for (const item of pending) {
      const { kind, productUuid, quantity, reference } = item.payload;
      const ref = reference as { kind?: unknown; id?: unknown } | undefined;
      const notice = kind === "low_stock" && typeof productUuid === "string" && typeof quantity === "number"
        ? { type: kind, text: `Stock is low (${quantity} remaining).`, ref: { kind: "product", id: productUuid } }
        : typeof kind === "string" && Object.hasOwn(tradeNotices, kind) && typeof ref?.kind === "string" && typeof ref.id === "string"
          ? { type: kind, text: tradeNotices[kind as keyof typeof tradeNotices], ref: { kind: ref.kind, id: ref.id } }
          : undefined;
      if (!notice) {
        await tx.update(notificationOutbox).set({ failed_at: now, last_error_code: "INVALID_NOTIFICATION", attempts: item.attempts + 1 })
          .where(eq(notificationOutbox.id, item.id));
        continue;
      }
      if (notice.type === "refund_reminder" && !await tx.$count(orders, and(
        eq(orders.uuid, notice.ref.id), eq(orders.refund_pending, true),
      ))) {
        await tx.update(notificationOutbox).set({ delivered_at: now }).where(eq(notificationOutbox.id, item.id));
        continue;
      }
      const [recipient] = await tx.select({ uuid: users.uuid }).from(users)
        .where(and(eq(users.uuid, item.recipient_id), eq(users.status, "active")));
      if (!recipient) {
        await tx.update(notificationOutbox).set({ failed_at: now, last_error_code: "RECIPIENT_INACTIVE", attempts: item.attempts + 1 })
          .where(eq(notificationOutbox.id, item.id));
        continue;
      }
      await tx.insert(notifications).values({ ...notice, user_id: recipient.uuid, created_by: "system" });
      await tx.update(notificationOutbox).set({ delivered_at: now, attempts: item.attempts + 1 })
        .where(eq(notificationOutbox.id, item.id));
    }
    return pending.length;
  });
}

export type ReceiptBroadcast = (event: { event_id: string; topic: string; resource: "receipts" | "orders"; version: 1 }) => Promise<void>;

export async function deliverAccountLinks(db: TradingDb, now: Date, origin: string,
  send: (mail: { to: string; subject: string; text: string; messageId: string }) => Promise<void>) {
  const claimed = await db.transaction(async tx => {
    const pending = await tx.select().from(notificationOutbox).where(and(
      eq(notificationOutbox.channel, "email"), isNull(notificationOutbox.delivered_at), isNull(notificationOutbox.failed_at),
      lte(notificationOutbox.deliver_after, now),
    )).orderBy(notificationOutbox.deliver_after, notificationOutbox.id).limit(8).for("update", { skipLocked: true });
    for (const entry of pending) {
      await tx.update(notificationOutbox).set({ deliver_after: new Date(now.getTime() + 300000), attempts: entry.attempts + 1 })
        .where(eq(notificationOutbox.id, entry.id));
    }
    return pending;
  });
  for (const entry of claimed) {
    const attempts = entry.attempts + 1;
    const fence = and(eq(notificationOutbox.id, entry.id), eq(notificationOutbox.attempts, attempts),
      isNull(notificationOutbox.delivered_at), isNull(notificationOutbox.failed_at));
    const { purpose, customerCode, hash, token } = entry.payload;
    const [account] = await db.select({ email: users.email, status: users.status, link: users.one_time_token })
      .from(users).where(eq(users.uuid, entry.recipient_id));
    if (!account?.email || (purpose !== "staff_invite" && purpose !== "password_reset") ||
      account.status !== (purpose === "staff_invite" ? "invited" : "active") ||
      typeof hash !== "string" || hash !== account.link?.hash || account.link.purpose !== purpose ||
      typeof customerCode !== "string" || typeof token !== "string" || !(Date.parse(account.link.expires_at) > now.getTime())) {
      await db.update(notificationOutbox).set({ failed_at: now, last_error_code: "LINK_UNAVAILABLE", payload: {} }).where(fence);
      continue;
    }
    try {
      const link = new URL("/account-password", origin);
      link.searchParams.set("customer", customerCode);
      link.searchParams.set("mode", purpose === "staff_invite" ? "invite" : "reset");
      link.hash = decryptVendorPassword(token, "account:" + entry.recipient_id + ":" + hash, vendorCredentialKey());
      const subject = purpose === "staff_invite" ? "Join your Bizly workspace" : "Reset your Bizly password";
      await send({ to: account.email, subject, text: `${subject}: ${link}\nThis link expires ${account.link.expires_at}.`,
        messageId: `<bizly-account-${entry.uuid}@bizly.local>` });
    } catch {
      await db.update(notificationOutbox).set(attempts >= 5
        ? { failed_at: now, last_error_code: "ACCOUNT_EMAIL_FAILED", payload: {} }
        : { deliver_after: new Date(now.getTime() + 30000 * 2 ** attempts), last_error_code: "ACCOUNT_EMAIL_RETRY" }).where(fence);
      continue;
    }
    await db.update(notificationOutbox).set({ delivered_at: now, last_error_code: null, payload: {} }).where(fence);
  }
}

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
      await publish({ event_id: row.uuid, topic: `vendor:${vendorUuid}:location:${row.location_id}`,
        resource: row.order_id ? "orders" : "receipts", version: 1 });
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
