# Backend module

Registry-mode Fastify routes use the parent `bizly` database to resolve a vendor's trading database. The API serves connected requests, and the worker delivers asynchronous jobs and Realtime events. [Tenant routing](../../backend/src/router/organization-routing.ts) · [E2E verification](../E2E_REVIEW.md) · [Flow index](./README.md)

Checked items have implementation or the named local evidence. Browser and hosted acceptance remain open where listed.

[End-to-end system design](BIZLY_SYSTEM_DESIGN.docx)

## M1 Platform administration

**Flow** — Super Admin creates a Pending vendor → Owner receives or resends activation → plan applies → Admin suspends, restores or purges.

**Current implementation** — Platform routes provision tenants, manage plans and payments, issue Owner activation, and process lifecycle actions through the platform worker. [Platform integration](../../backend/src/db/platform.integration.ts)

- [x] Verify provisioning, activation resend, renewal, suspension, restore and purge against disposable PostgreSQL and captured SMTP.
- [ ] Verify hosted worker, failed-job visibility and live mail and storage handoffs. Activate and verify the external Supabase resume workflow. Complete operational health alerts.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — Online credentials or activation → active account and tenant/plan resolved → role and location grants checked on every protected action.

**Current implementation** — Registry mode checks the live vendor, account, action grant and session when the token carries a session ID. Password reset, invitation, first-use rotation and tenant sign-in lockout are implemented. [Tenant routing](../../backend/src/router/organization-routing.ts)

- [x] Verify token renewal and revocation, single-use recovery, and cross-vendor denial.
- [ ] Close out legacy session compatibility, idle policy and distributed auth throttling with Security. Exercise expiry and revocation across a disconnected browser.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Activated Owner saves profile and trading settings → adds active default location and catalog → setup gate opens ordering.

**Current implementation** — Owner profile, locations, template application and setup completion have routes. New managed vendors must complete setup and select an active site before ordering. [Vendor setup](../../backend/src/controllers/vendor-setup.controller.ts)

- [x] Verify first-time setup and site limit enforcement in the platform fixture.
- [ ] Finish remaining template defaults and validate site deactivation with open orders and stale device snapshots.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Owner invites staff → assigns locations, discount/revenue limits and permissions → next request uses current grants.

**Current implementation** — Owner-only staff mutations, invitation and resend, concurrent plan limits and live permission resolution are implemented. [User controller](../../backend/src/controllers/user.controller.ts)

- [x] Verify invite activation, staff cap and permission denial through real routes.
- [ ] Verify permission reductions and deactivation after device reconnect, preserving historical attribution.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Owner manages categories, products and menus → eligible catalog reaches order entry and device snapshots.

**Current implementation** — Category, product and menu CRUD, catalog snapshot refresh and private Owner notices on product or menu creation are implemented. [Catalog notices](../../backend/src/db/catalog-notifications.ts)

- [x] Persist Owner create notices with catalog writes, while imports use batch results.
- [ ] Finish menu schedules and eligible order types, menu-specific prices, category and item ordering, and online/offline availability parity.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Load eligible rules → calculate discount, taxable base, taxes and charges → persist order and line amounts on confirmation.

**Current implementation** — Connected confirmation computes integer totals from the locked draft and checks live Staff discount limits inside the same transaction. Device application compares totals and flags differences between submitted rule terms and the matching active central rule version. [Order engine](../../backend/src/helper/order-engine.ts) · [Receipt sale application](../../backend/src/db/sync-orders.ts)

- [x] Persist applied totals and flag device price, limit or totals discrepancies for review.
- [x] Validate the current Staff discount limits before committing a connected sale. Preserve uploaded sales with mismatched rule terms for Owner review.
- [ ] Resolve the applicable catalog and rule revisions for authoritative repricing. Align preview and checkout, and complete deterministic connected line allocations.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — Choose type and items → validate and price → confirm once with stock → record manual payment → complete and expose bill.

**Current implementation** — Connected draft, confirm, payment and complete routes are implemented. Cash, UPI and Card record the payment and mark it Paid. Connected lifecycle changes queue a location-scoped outbox event. [Order engine](../../backend/src/helper/order-engine.ts)

- [x] Verify connected checkout, retry, recorded payment and bill access locally.
- [x] Bind a same-order confirmation retry to the original discount and write one confirmation audit entry.
- [ ] Complete permitted confirmed edits and connect device-first checkout, durable drafts and reconnect recovery.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Receive, waste, adjust or count → record reason/movement → recompute stock → alert or review exceptions.

**Current implementation** — Location stock, movements, count cutoffs and exception APIs exist. Connected checkout still uses product-level stock. [Stock application](../../backend/src/db/sync-stock.ts) · [Order engine](../../backend/src/helper/order-engine.ts)

- [x] Verify concurrent shortage, late counts and deduplicated threshold events on local PostgreSQL.
- [ ] Reconcile opening balances and route connected sales, product edits and imports through one location journal. Complete adjustment, resupply and correction acceptance.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Reasoned cancellation before completion or return after completion → restock/waste → manual refund → sync and settle.

**Current implementation** — Connected cancel, return and manual refund settlement are implemented. The engine uses paid value and a return window. Device reversals retain references and refund caps. [Order engine](../../backend/src/helper/order-engine.ts)

- [x] Verify paid Staff cancellation, paid return, Owner settlement and daily reminder behavior.
- [ ] Align reason and restock rules across paths, cover historic refund rounding and Owner adjustments, and verify partial returns, replay and offline reversal review.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — Owner or authorized Staff chooses period/location → summaries show sales, reversal and cash effects with freshness.

**Current implementation** — Analytics implements the five PRD periods, location scope, order-type counts, currency totals and pending-device freshness. [Workspace analytics](../../backend/src/controllers/workspace.controller.ts)

- [x] Serve the scoped analytics response and local daily projections.
- [ ] Finish Owner Staff breakdown, cross-period and timezone reconciliation, exports and historical projection rebuild.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Business event commits → in-app delivery and email where specified → recipient reads or retries.

**Current implementation** — Nodemailer and tenant outbox delivery cover activation, account links, stock and reversal notices, scheduled refund reminders, expiry and purge warnings. [Notification flow](implementation/M11-notifications.md)

- [x] Verify SMTP retry and the connected cancellation, return, reminder and expiry flows locally.
- [ ] Complete the PRD recipient matrix, waiting-record and platform alerts, inbox invalidation and failure visibility. Verify hosted delivery.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Sensitive change records actor and before/after → Owner queries audit → expired tenant moves to purge.

**Current implementation** — Tenant audit writers, lifecycle history, day-25 warning, restore and scheduled purge exist. [Platform worker](../../backend/src/db/platform-worker.ts)

- [x] Verify restore, hold and replay, purge retry and content-free purge evidence locally.
- [ ] Complete actor/date/type filters and before/after coverage. Rehearse hosted storage cleanup, backup recovery and device-copy cleanup.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Validate file envelope → validate rows → upsert valid rows → return numbered failures for corrected upload.

**Current implementation** — CSV and XLSX validate the envelope and apply valid rows independently. Row results and identical file retry are supported. [Import controller](../../backend/src/controllers/import.controller.ts)

- [x] Verify local batch results and import replay.
- [ ] Exercise file and row limits, corrected-file retry, natural keys, money and stock consistency across all supported entities.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Bill QR resolves after sync → permitted same-vendor staff view or download. Published menu resolves publicly until revoked.

**Current implementation** — Protected bill retrieval and revocable public menu projection are implemented. Offline receipts use stable order UUIDs. [Receipt lookup](../../backend/src/db/receipt-lookup.ts) · [Menu publication](../../backend/src/controllers/menu-publication.controller.ts)

- [x] Exercise online bill retrieval and local public menu revocation.
- [ ] Verify browser scan and print before and after offline sync, revoked menu cache behavior, and public traffic limits.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

**Flow** — Approve online device → deliver resumable snapshot → receive queued records → apply once → return outcomes and exceptions.

**Current implementation** — Device approval, snapshot issue and acknowledgement, ordered receipt intake, replay and Owner exception review exist. Postgres and the worker deliver private Supabase Broadcast over WebSockets. [Receipt processor](../../backend/src/db/sync-receipts.ts) · [Realtime rollout](REALTIME_PLAN.md)

- [x] Verify local receipt ordering, duplicate detection, gaps, isolation and publication leases.
- [ ] Complete offline PIN unlock, user switching, browser POS queue and interrupted uploads. Verify live two-client delivery, reconnect and REST recovery. Track the requested Redis integration as an open stack decision against the existing Postgres delivery path.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Open with float → record movements → blind count and difference → close online or offline → Owner reviews.

**Current implementation** — Cash sessions support opening, cash in and out, blind close and review through device receipts. [Cash application](../../backend/src/db/sync-cash.ts)

- [x] Verify drawer records, scoped review and local cash projection.
- [ ] Wire POS cash payments and refunds to the active drawer in both checkout modes. Exercise late activity, browser restart and reconciliation against reports.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Backend execution order

1. Reconcile connected and device sale contracts for pricing, location stock and manual payment. Prove one offline sale and receipt survives reload and uploads once after reconnect.
2. Verify cancellation, return, refund settlement, stock correction, cash close and reporting using the same two-vendor fixture with retries and a cross-day return.
3. Complete audit and operator visibility, then exercise real SMTP, private Broadcast, storage and lifecycle jobs on staging. Verify the [external resume schedule](DATABASE.md#resume-a-paused-supabase-project) separately.
