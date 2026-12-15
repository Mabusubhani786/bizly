# Supabase Realtime rollout and pending work

Vendor migrations `0014` and `0015` support receipt and connected order invalidations. Hosted rollout and the remaining acceptance work are tracked here. [Receipt trigger migration](../../backend/drizzle/migrations/0014_receipt_realtime_triggers.sql) · [Order outbox migration](../../backend/drizzle/migrations/0015_online_order_realtime.sql) · [E2E guide](../E2E_REVIEW.md)

## Recommended rollout

Each vendor trading database enqueues new receipts and status changes in the same transaction through triggers. The connected order transaction adds an `orders` outbox event for confirmation, payment, completion, cancellation, returns, and refund settlement when the order has a registered location. The worker claims committed rows and sends private `invalidate` messages to `vendor:<uuid>:location:<uuid>`. Browser subscribers refetch the latest REST data. [Receipt writes](../../backend/src/db/sync-receipts.ts) · [Connected order writes](../../backend/src/helper/order-engine.ts) · [Outbox and publisher](../../backend/src/db/workflow-delivery.ts)

A direct Supabase database trigger calling `realtime.send()` is an option for event rows that already live in the Realtime project's database. Bizly's receipt rows live in separate vendor databases, so that option would require a relay or shared event table as well as coordinated delivery. Keeping the current application enqueue path is the smallest option if trigger coverage is unnecessary, but it covers the application write paths that explicitly call it. [Supabase database triggers](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes) · [Broadcast](https://supabase.com/docs/guides/realtime/broadcast)

## Realtime work by layer

| Layer | Present in the repository | Pending for the pilot |
| --- | --- | --- |
| Backend | Fastify issues a five-minute ES256 token with allowed topics. The worker leases outbox rows, retries failed sends and publishes a private invalidation. | Preserve the wire contract during trigger rollout. Check that every relevant receipt transition enqueues once, that a crash between send and acknowledgement is safe, and that queue age, attempts and terminal failures are visible. |
| Database | Migration `0014` installs insert and status-update triggers on `sync_receipt`. Migration `0015` adds a connected order source to `realtime_outbox`. The receive-policy SQL lives in `backend/supabase/realtime.sql`. | Check hosted migration and policy state and rehearse deployment rollback in staging. |
| Security | The checked-in policy authorizes authenticated Broadcast reads for an exact topic in `bizly_topics`. Vendor token issuance derives active location scope from the backend. | Verify private-only channels and effective RLS, including any overlapping permissive policies. Verify that client publishing is denied, that a different vendor or unassigned location cannot join, and that a revoked user's token cannot renew. Realtime can cache an existing channel's authorization until token refresh or expiry. Test that window explicitly. |
| Client acceptance | The workspace subscribes to private channels and refetches on invalidation and reconnect. | Exercise two browsers in the pilot and verify that the connected REST flow continues when Realtime is disabled or unavailable. |

[Receive policy](../../backend/supabase/realtime.sql) · [Token issuer](../../backend/src/controllers/realtime.controller.ts) · [Browser subscription](../../frontend/src/hooks/use-receipt-realtime.ts) · [Supabase authorization](https://supabase.com/docs/guides/realtime/authorization)

Keep the payload to the stable event ID, resource and version. The topic carries the vendor and location scope. No raw rows, credentials, customer details, prices or order totals belong in the message. Keep signing and publishing credentials server-side. Use the normal migration/provisioning flow for vendor triggers and version-controlled SQL for the project policy. [SQL workflow](../../backend/drizzle/README.md) · [Trigger dashboard](https://supabase.com/dashboard/project/dmwsupfybijejafdlamv/database/triggers) · [Realtime policy dashboard](https://supabase.com/dashboard/project/dmwsupfybijejafdlamv/realtime/policies)

## Remaining backend, database and security acceptance

This is a cross-check of all 16 modules, grouped by the remaining acceptance work. An unchecked item in an older plan may have landed in code and still need broader verification.

| Modules | Remaining work |
| --- | --- |
| M1 Platform | Verify hosted worker scheduling and health alerts, provisioning credentials, restore and purge. Resolve proposed administrator second-step and approval controls. |
| M2–M4 Accounts, setup and staff | Expand live session, role and location denial tests across protected operations and existing sessions. Verify first-use and reset controls, device permission changes, remaining setup template defaults and audit coverage. |
| M5–M6 Catalog and pricing | Complete ordering, scheduling and menu price applicability. Align preview, connected checkout and receipt validation against trusted pricing snapshots. |
| M7–M9 Checkout, inventory and reversals | Reconcile legacy balances and line snapshots, complete location stock adjustment paths, and verify refund attribution, rounding, caps, restock versus waste and concurrency across online and offline writes. |
| M10 Analytics | Verify all report periods, timezone and location filters, revenue redaction, freshness and historical rebuild against source data. |
| M11–M12 Notifications, audit and retention | Finish recipient and before/after event coverage and failed-delivery visibility. Verify scheduled notification delivery, hosted mail, media cleanup, held-device cleanup, backup expiry and recovery. |
| M13–M14 Import and QR | Verify limits, safe exports and replay of file corrections without duplicate stock effects. Verify bill retrieval after offline sync, browser print/export and public menu revocation. |
| M15–M16 Offline and cash | Complete offline unlock, browser sale capture and restart recovery, and drawer links for payments/refunds. Verify blind close and reconnect, then verify receipt Broadcast on hosted staging. |
| Cross-module | Close effective database grant and RLS checks, sensitive logging and historical credential rotation evidence, production build/lint blockers, load and recovery rehearsals, and incident ownership. |

[Backend worklist](BACKEND.md) · [Database worklist](DATABASE.md) · [Security worklist](SECURITY.md) · [Pending tracker](../TASK_PENDING.md)

## Rollout order

1. Reconcile installed policies and schema on the intended staging targets with a read-only check. Confirm which database hosts Realtime and which databases hold trading receipts.
2. Apply vendor migrations through `0015` to every trading database before deploying the API and worker. If rolling back the receipt trigger migration, first restore the previous API writer. The receipt uniqueness index prevents duplicate receipt events while both writers run.
3. Verify receipt and connected order delivery in one Supabase staging tenant with two assigned clients and separate unauthorized clients. Test expiry, reconnect and REST fallback, then record results before expanding.
4. Resume the remaining modules in dependency order. Retain PostgreSQL and REST as the sources of truth for saved data and recovery.

The PRD proposes order confirmation within 1 second p95, analytics within 3 seconds p95, 99.9% monthly central availability, a 24-hour recovery point and a four-hour restore target. Confirm pilot Broadcast latency, traffic profile and an operational owner with measurements. Redis and `@supabase/server` have no required role in this rollout with the current Fastify, PostgreSQL and Supabase integration. [PRD targets](../../PRD/Bizly_Product_Requirements_Specification_v3.md#12-non-functional-requirements)
