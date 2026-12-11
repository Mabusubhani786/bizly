# Database module

The verified Supabase baseline has 12 application tables and a seeded singleton business. The prepared identity and audit migration changes the current source contract and remains unapplied. Use the [schema](../../backend/drizzle/schema.ts) for the target and the [review baseline](./README.md#review-baseline) for deployment evidence.

Start with the [flow index](./README.md). Use the [pending tracker](../TASK_PENDING.md) for backlog IDs and the [review baseline](./README.md#review-baseline) for verification limits. Check off work when the corresponding behavior is verified. PRD acceptance also requires the linked layers.

## M1 Platform administration

**Flow** — Persist tenant, Owner and plan on provisioning → retain lifecycle history → restore or purge records.

**Current implementation** — Partial. The parent Drizzle schema and operator commands cover Super Admin bootstrap, plan creation, a vendor and Owner directory, and a separate database per vendor. Provisioning and cross-database isolation were verified on a disposable PostgreSQL cluster. Hosted rollout, activation, subscriptions and tenant lifecycle remain pending. [Parent schema](../../backend/drizzle/parent/schema.ts) · [Database setup](../../backend/drizzle/README.md).

- [ ] Verify authorized rollout on the intended Supabase cluster, including its provisioning role and per-vendor pooler connection. Add subscription payment history and plan lifecycle tracking.
- [ ] Implement activation, suspension, deletion, restoration and purge state transitions. Plan how to place additional vendors into clusters if needed and how to handle existing single-business data.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — Persist active account and session → rotate refresh identity → revoke precisely and expire reset or activation tokens.

**Current implementation** — Partial. Account UUIDs, hashed refresh tokens, expiry and revocation are persisted. Reset and lockout fields have no complete lifecycle or tenant model. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Design account and role storage for the agreed tenant model. Use scoped lookups and stable session IDs so individual devices can be revoked.
- [ ] Store hashed refresh/recovery/activation secrets with expiration, attempt counters and atomic single-use claims. Verify migration of existing sessions.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Persist versioned settings and canonical locations → feed ordering and device snapshot.

**Current implementation** — Partial. A singleton contains profile settings and embedded location/payment labels, with a seeded default location. There are no tenant settings revisions or template records. [Drizzle schema](../../backend/drizzle/schema.ts) · [Bootstrap](../../backend/src/db/post-install.ts).

- [ ] Keep stable location identifiers and enforce default/active requirements and scoped references. Migrate the embedded singleton settings safely.
- [ ] Persist versioned business, timezone/currency, tax and payment labels. Preserve sale snapshots on later change and track applied template defaults.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Persist staff membership and grants → update authorization inputs while retaining historical actors.

**Current implementation** — Partial. User rows store role, grant flags, discount and locations. There is no tenant membership or staff-cap invariant. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Store scoped member/location/grant records, unique membership and invite/activation state. Enforce staff count safely under concurrent creates.
- [ ] Preserve stable actor IDs and historical references across deactivation/reactivation.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Persist categories, products and menu membership → export catalog revisions to devices.

**Current implementation** — Partial. Live-name/SKU uniqueness, soft-delete flags and JSON references exist at the single-business database level. There is no tenant scope or device catalog revision feed. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Create scoped live-name and SKU uniqueness and indexes for order/list use. Preserve soft-deleted references for historical orders.
- [ ] Store scheduled menu terms, product links, availability and revision state for incremental device downloads.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Persist pricing versions → freeze applied amounts and line totals on the sale.

**Current implementation** — Partial. The schema stores integer minor units, rule versions, and fields for frozen rule and line totals. The confirmation path does not fill trustworthy per-line values. [Drizzle schema](../../backend/drizzle/schema.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Store exact currency minor units and basis points with complete rule and line snapshots. Keep changes to current rules independent of old orders.
- [ ] Plan review, repair or explicit exception handling for historical missing line amounts before automated refund use.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — Save draft or confirmed sale → persist sale, stock movement and waiting record atomically on device → apply centrally once.

**Current implementation** — Partial. Central tables store drafts, unique bill/order codes, references, totals and payment snapshots. The online transaction path exists. Payment data and completion state still need the full lifecycle, and there is no local durable store. [Drizzle schema](../../backend/drizzle/schema.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Design scoped order numbers, bill codes, location/currency snapshots and device references. Protect immutable completed sale contents and enforce one mutation per accepted reference.
- [ ] Use transactional central stock, ledger and order writes. Persist audit/payment/return links and keep a stable reference for resumed drafts.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Store movement and associated count baseline → calculate stock → flag exceptions and correction history.

**Current implementation** — Partial. The balance is on the product row. The ledger records deltas and actor data on order operations, while direct stock writes, device/count reconciliation and location policy remain pending. [Drizzle schema](../../backend/drizzle/schema.ts) · [Product controller](../../backend/src/controllers/product.controller.ts).

- [ ] Decide business-level versus location-level stock under `BLOCK-01`. Preserve movement source, actor/device, reason and before/after balance.
- [ ] Store count time and movement reference for deterministic replay of earlier/later changes. Index open exceptions, preserve corrections and enforce once-per-crossing notification.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Store cancellation or return against original sale → restock atomically when selected → keep refund settlement history.

**Current implementation** — Partial. Embedded reversals and refund snapshots exist. Their transactions can restock, with no persisted reconciliation outcome or usable manual settlement workflow. [Drizzle schema](../../backend/drizzle/schema.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Store linked reversal entries and manual refund amounts, actor, reason, timestamp and settlement status. Preserve original monetary snapshots.
- [ ] Enforce transactional quantity and paid-value caps, repeat handling and ledger changes under concurrent reversals.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — Consume applied sale/reversal/cash records → update tenant/location summaries and freshness checkpoints.

**Current implementation** — Pending. There are no report summaries, freshness checkpoints or aggregate rebuild records. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Store fast query paths for the PRD periods and filters with tenant/location scope and reversible aggregation.
- [ ] Record last applied checkpoints, queue freshness and device pending summaries. Verify backfill/replay produces identical totals.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Persist events → record recipient delivery, retry and read states.

**Current implementation** — Partial. Notifications have a recipient and read timestamp. Event identity, delivery attempts and deduplicated threshold crossings are pending. The API hides older rows by age and no physical retention job is defined. [Drizzle schema](../../backend/drizzle/schema.ts) · [Notification controller](../../backend/src/controllers/notification.controller.ts).

- [ ] Store notification event identities, per-recipient read state, delivery attempts and retention. Keep threshold crossings deduplicated.
- [ ] Keep delivery persistence consistent with committed business events and scope recipient queries by tenant.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Append audit evidence → keep live data locked while eligible for restore → purge after retention and expire backup copies.

**Current implementation** — Partial. An audit event table exists. The prepared migration adds text actor columns and timestamps across all 12 tables. These row fields do not capture event types, safe before/after, or purge history. [Drizzle schema](../../backend/drizzle/schema.ts) · [Identity migration](../../backend/drizzle/migrations/0002_record_identity_and_audit.sql).

- [ ] Persist append-only scoped audit events with indexes for Owner filters and minimized before/after values.
- [ ] Design purge across live records, summaries and files, with content-free receipts, restore rehearsals, and documented backup lifespan.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Preflight upload → apply valid rows by natural key → store row report and source movement IDs.

**Current implementation** — Pending. Catalog uniqueness can support future upserts. There is no persisted import or row report state. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Use tenant-scoped natural-key indexes and exact money storage. Persist jobs/reports and idempotent stock effects. Invalid whole files must not alter data.
- [ ] Make valid rows and retries predictable under duplicate or interrupted imports. Avoid rewriting sales or deleting absent records.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Store scoped bill code and separate public menu token → revoke public link or return bill after sync.

**Current implementation** — Partial. `bill_code` and `public_token` have unique indexes. Tenant-scoped lookup, a public projection and publish/revoke history are pending. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Create scoped bill lookup and unique opaque public menu token. Persist only allowlisted menu projections for public access.
- [ ] Track publish/revoke/version state and central visibility of locally generated bills after application.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

**Flow** — Save device record, stock movement and waiting entry together → store receipt durably → apply or flag by tenant and source.

**Current implementation** — Pending. The central confirmation reference is only a subset of sync. There are no device rows, receipts, queue checkpoints, content matching, or exception records. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Version the on-device store and persist dependency order, sequence, catalog snapshot progress and local/central result. Keep records across restart and interrupted upload.
- [ ] Model central receipts, durable queue, processing checkpoints and scoped references plus content identity. Record conflicts, shortages and suspended-device holds without losing accepted history.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Persist opening, cash movements and count → save local close → reconcile centrally and publish summary.

**Current implementation** — Pending. No cash session or movement tables, local close storage, or reconciliation checkpoint. [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Model sessions, cash-in/out and close with stable source references, counted amount, reason/difference and audit history.
- [ ] Use atomic close/retry semantics and feed summaries once. Keep expected amounts accessible only through permitted queries.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Cross-module pending work

- [ ] Verify the prepared `0002_record_identity_and_audit` migration on a fresh and representative upgraded PostgreSQL database after receiving approval. Check sequence continuity, UUID references, actor defaults, update timestamps, RLS and preservation of existing rows. Keep the hosted migration pending.
- [ ] Decide whether to import existing MongoDB records or start with a fresh tenant dataset. If import is required, plan and validate the mapping and reconciliation before the production cutover.
- [ ] Record the database-per-vendor decision under `BLOCK-01`. Resolve stock location, scale and cluster placement. Verify approved schema changes against fresh and representative upgraded PostgreSQL databases.
- [ ] Support `QA-01` transaction rollback, replay and concurrent write checks. Include restore, partial migration and index conflict cases.
- [ ] Complete `NFR-01` by documenting backup/restore, retention and recovery evidence and ensuring destructive maintenance commands have environment-safe operating procedures.
