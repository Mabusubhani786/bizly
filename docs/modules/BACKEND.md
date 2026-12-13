# Backend module

The connected Fastify API uses Drizzle and Supabase Postgres. The current source expects the prepared identity and audit migration. See the review baseline before treating the previous connected smoke results as current runtime evidence.

In registry mode the backend maintains connections for the ready vendors in `bizly`. Sign-in selects an organization by code. Protected routes and token rotation use the organization in the verified token. The API checks the vendor's live status before accessing its trading database. [Organization connection service](../../backend/src/db/organization-connections.ts) · [Connection setup](../../backend/drizzle/README.md#check-organization-connections)

Start with the [flow index](./README.md). Use the [pending tracker](../TASK_PENDING.md) for backlog IDs and the [review baseline](./README.md#review-baseline) for verification limits. Check off work when the corresponding behavior is verified. PRD acceptance also requires the linked layers.

## M1 Platform administration

**Flow** — Super Admin creates a Pending vendor → Owner receives or resends activation → plan applies → Admin suspends, restores or purges.

**Current implementation** — Partial support. Public health reports process uptime and database table metadata. Tenant provisioning, plans, activation, and lifecycle routes are absent. [Health handler](../../backend/src/controllers/health.controller.ts).

- [ ] Provision the vendor, Owner and plan assignment as one operation. Validate unique Owner email, 72-hour activation expiry and resend. Retry delivery and expose failed delivery for manual resend.
- [ ] Implement plan CRUD, limits, downgrade/expiry rules, manual subscription payment records, vendor state transitions, reasoned restore/purge and a metadata-only health endpoint.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — Online credentials or activation → active account and tenant/plan resolved → role and location grants checked on every protected action.

**Current implementation** — Partial. Online sign-in, rotation, revocation and `/auth/me` exist. General protected routes use a bearer-token guard that does not resolve live permissions or tenant membership. [Auth controller](../../backend/src/controllers/jwt_user.controller.ts) · [Bearer guard](../../backend/src/helper/auth.guard.ts).

- [ ] Resolve live sessions, tenant, role and grants per action. Enforce deactivation and revocation, first-use password change, limited attempts, single-use reset and idle timeout as approved.
- [ ] Normalize API responses for sign-in, expired sessions and forbidden actions. Coordinate replacement of stale customer-code endpoints with the confirmed tenant decision.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Activated Owner saves profile and trading settings → adds active default location and catalog → setup gate opens ordering.

**Current implementation** — Partial. The singleton profile can be read and edited. Bootstrap provides a location and Cash label. Setup readiness and active location are not enforced on order creation. [Business API](../../backend/src/controllers/business.controller.ts) · [Bootstrap](../../backend/src/db/post-install.ts) · [Order input](../../backend/src/controllers/order.controller.ts).

- [ ] Validate editable business, timezone, currency, tax and receipt settings. Add explicit location and manual payment-label operations, enforce location limits, and prevent disabling a location with open orders.
- [ ] Enforce readiness and active location before accepting a sale. Apply vendor-type templates as editable defaults.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Owner invites staff → assigns locations, discount/revenue limits and permissions → next request uses current grants.

**Current implementation** — Partial. Generic user creation and updates support staff status, location references and grants. There is no invite, plan enforcement, or Owner-only policy. [User controller](../../backend/src/controllers/user.controller.ts).

- [ ] Enforce staff plan limit and Owner-only invite, resend, role changes and deactivation/reactivation.
- [ ] Apply grant changes on the next request and record the audit entry. Preserve attribution in historical orders.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Owner manages categories, products and menus → eligible catalog reaches order entry and device snapshots.

**Current implementation** — Partial. Category, product and menu CRUD and soft delete exist. Confirm rejects missing, deleted or unavailable products, but draft entry does not check availability or stock. [Routes](../../backend/src/router/index.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Preserve existing soft deletion and uncapped product CRUD. Add per-tenant name/SKU checks and resolve category references, availability and stock when adding a draft item. Keep the confirm-time check for changes since the draft.
- [ ] Validate menu schedules, order types and activation with at least one product. Apply menu-specific prices only in that menu.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Load eligible rules → calculate discount, taxable base, taxes and charges → persist order and line amounts on confirmation.

**Current implementation** — Partial. Pricing CRUD, version updates and a totals helper exist. Confirm consumes the draft's item prices and rule snapshots. It does not select eligible rules from settings or persist calculated per-line allocations. [Pricing CRUD](../../backend/src/controllers/pricing-rule.controller.ts) · [Totals](../../backend/src/helper/order-totals.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Select rule target, scope, order type and taxable/inclusive semantics from authoritative settings. Enforce actor discount cap.
- [ ] Allocate discounts and charges deterministically in minor units. Return a shared preview and confirmation result. Cover fractional allocation and existing orders with incomplete snapshots.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — Choose type and items → validate and price → confirm once with stock → record manual payment → complete and expose bill.

**Current implementation** — Partial. Online confirm assigns a number and commits stock movements with the order. Authorized staff can record Cash, UPI or Card and the payment route marks the order Paid. Device settlement records the method during sync. Checkout wiring, completion through REST, confirmed-order edits and receipt rendering are pending. [Order controller](../../backend/src/controllers/order.controller.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Keep the existing draft-only mutation filter and hold/resume API. Add explicit completion and permitted confirmed-order edits with recalculated totals, stock delta and transition audit.
- [x] Record Cash, UPI or Card and mark the order Paid through the REST payment action or device settlement receipt.
- [ ] Bind retry reference to sale content. Complete the checkout and receipt integration. Protect completed sale contents and avoid creating a sale on cart abandonment.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Receive, waste, adjust or count → record reason/movement → recompute stock → alert or review exceptions.

**Current implementation** — Partial. Sale and reversal operations update stock and append ledger rows in one transaction. Product CRUD can still set stock directly, and confirm always blocks shortages. [Product controller](../../backend/src/controllers/product.controller.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Use one transactional stock movement operation for opening stock, sales, reversals, import and adjustments. Remove generic stock balance changes.
- [ ] Apply approved stock/location policy. Generate threshold alerts once per crossing and expose reconciled balance and exception review.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Reasoned cancellation before completion or return after completion → restock/waste → manual refund → sync and settle.

**Current implementation** — Partial. Cancel and return can restock and the return path checks remaining quantity. Cancellation uses the grand total for refund due even if unpaid. Returns use draft line totals and accept Confirmed or Partially Returned, with no configured return window. [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Validate permissions, reason, return window and remaining quantity. Make both operations concurrency-safe. Keep original sale immutable.
- [ ] Derive refund due from recorded payments and prior refunds. Prevent unpaid refunds and stop using draft line totals. Add Owner-only adjustment, settlement, reminders and the Staff-cancellation alert. Route completed cancellation requests to Return.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — Owner or authorized Staff chooses period/location → summaries show sales, reversal and cash effects with freshness.

**Current implementation** — Pending. There is no reporting route or aggregation worker. Existing order and reversal records are inputs for the future reports. [Route index](../../backend/src/router/index.ts).

- [ ] Serve exactly five PRD periods, Dine-in/Take-away comparisons and permitted metrics. Keep staff breakdown Owner-only and omit monetary results for users without revenue visibility.
- [ ] Aggregate settled business events with reversal effects, last applied time and pending devices. Backfill and verify against source sales.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Business event commits → in-app delivery and email where specified → recipient reads or retries.

**Current implementation** — Partial. Recipient-scoped read and mark-read operations exist. Business-event producers, email and delivery retries are absent. [Notification controller](../../backend/src/controllers/notification.controller.ts).

- [ ] Implement the PRD §16 event list and recipient rules, including activation, stock crossings, staff cancellation, refunds, plans, purge and sync or platform alerts.
- [ ] Deliver email from the PostgreSQL outbox via Nodemailer and SMTP. Deduplicate queue entries, retry transient failures, and make failed delivery visible for manual resend.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Sensitive change records actor and before/after → Owner queries audit → expired tenant moves to purge.

**Current implementation** — Partial. Audit history has read-only routes, without an event writer or the full PRD filters. Row-level `created_by` and `updated_by` are separate from the event trail. [Audit controller](../../backend/src/controllers/audit-event.controller.ts) · [Drizzle schema](../../backend/drizzle/schema.ts).

- [ ] Write safe audit events for PRD actions with date/user/type filters and scoped Owner results. Keep platform audit metadata-only.
- [ ] Implement scheduled day-25 warning and retention purge, audited restore, retry/alert on failure, and content-free purge confirmation.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Validate file envelope → validate rows → upsert valid rows → return numbered failures for corrected upload.

**Current implementation** — Pending. There is no upload, validation worker, or per-row import result route. [Route index](../../backend/src/router/index.ts).

- [ ] Accept CSV/XLSX for categories, products, menus and inventory, with size/type/column preflight. Reject invalid files before writes.
- [ ] Keep valid rows when individual rows fail, match PRD natural keys, preserve exact money and use ledger movements for stock imports.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Bill QR resolves after sync → permitted same-vendor staff view or download. Published menu resolves publicly until revoked.

**Current implementation** — Partial support. Confirm stores a bill code and menu CRUD has publish/token fields. Bill retrieval, public projection, and link revocation routes are absent. [Order engine](../../backend/src/helper/order-engine.ts) · [Menu controller](../../backend/src/controllers/menu.controller.ts).

- [ ] Resolve opaque receipt codes after sync with tenant and permission checks. Serve printable and downloadable receipt data with its QR link.
- [ ] Publish, revoke and replace opaque menu links. Allowlist public name, description, price and image and keep public interactions read-only.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

- [ ] Publish order, stock and sync events through Redis Pub/Sub after commit. Stream them over authenticated WebSockets scoped to vendor and location. Verify reconnect recovery, revocation and two-vendor isolation.

**Flow** — Approve online device → deliver resumable snapshot → receive queued records → apply once → return outcomes and exceptions.

**Current implementation** — Pending. Direct online idempotency is available for confirm. There is no device approval, durable intake, sync queue, processor or reconciliation API. [Route index](../../backend/src/router/index.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Implement approval, suspension and retirement, incremental snapshot downloads, durable intake and processing, with Received and Applied outcomes.
- [ ] Deduplicate references by content, preserve dependency order and legitimate queued records, expose last upload and Owner resolution. Handle network flaps, repeat sends, shortfalls, outdated rules and device-time exceptions.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Open with float → record movements → blind count and difference → close online or offline → Owner reviews.

**Current implementation** — Pending. Embedded payment fields do not provide cash sessions, movements, blind count or closure. [Drizzle schema](../../backend/drizzle/schema.ts) · [Route index](../../backend/src/router/index.ts).

- [ ] Implement openings, cash in/out, counted amount, difference note and close operations with stable references and sync integration.
- [ ] Enforce blind close before sending any expected cash figure. Feed closed and pending cash records into reconciled reporting.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Cross-module pending work

- [ ] Keep the updated backend deployment pending until `0002_record_identity_and_audit` can be verified against a fresh and upgraded PostgreSQL database and its application is authorized. Re-run the API smoke for numeric IDs, UUID lookup, token rotation, transactions and actor fields.
- [ ] Resolve `BLOCK-01` for tenancy and launch targets before finalizing route and worker contracts. Implement the device-first first-sale proof early.
- [ ] Implement `QA-01` through real routes and a disposable PostgreSQL database. Exercise rollback, repeat requests, concurrent writes and PRD acceptance as each slice lands.
- [ ] Complete `NFR-01` with readiness, operational metrics, retry/queue health and PRD performance and load checks.
