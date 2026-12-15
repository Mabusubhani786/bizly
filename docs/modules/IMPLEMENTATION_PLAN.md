# Bizly Implementation Plan

See the [E2E guide](../E2E_REVIEW.md) for the 15 December 2026 review of implemented flows and current verification. The tables below describe the 12 December planning baseline.

**Goal** — Finish the vendor and trading workflows in the PRD, document the API contracts, and deliver live updates across authorized devices.

**Architecture** — Keep React, TanStack Router, and shadcn on the frontend, Fastify on the backend, and Drizzle with PostgreSQL for the platform registry and isolated vendor databases. Use private Supabase Broadcast for live invalidation and IndexedDB for durable device-side trading.

**Baseline** — Commit `6e23568`, reviewed 12 December 2026. The backend and frontend application type checks and order totals regression test passed. Frontend lint reports two `react-hooks/set-state-in-effect` errors in `carousel.tsx` and `use-mobile.ts`. Hosted migrations, live email, Storage, and browser journeys were outside this verification pass.

[Product requirements](../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Registered routes](../../backend/src/router/index.ts) · [Platform routes](../../backend/src/controllers/platform.controller.ts) · [Module index](README.md)

## Completed and pending by module

“Present” means the feature has code in this revision. The acceptance checks below distinguish usable workflows from screens, tables, and services that still need integration.

| Module | Present | Implementation still needed |
| --- | --- | --- |
| [M1 Platform administration](implementation/M01-platform-administration.md) | Super Admin Overview, Vendors, Plans, vendor provisioning and retry, activation, plan assignment, manual subscription payments, status changes, and scheduled purge. | Initial site selection, derived currency, production worker alerts, and full provision/activate/restore/purge verification. |
| [M2 Authentication](implementation/M02-authentication-and-access.md) | Separate platform sign-in, customer-code verification for vendors, username/email login, vendor refresh/revoke, scoped sessions and access checks. | Platform refresh, single-use password reset, verified lockout and first-use rules, and route-level denial coverage. |
| [M3 Setup and settings](implementation/M03-vendor-setup-and-settings.md) | Profile, description, business type, private image uploads and URL entry, default `Main` location. | Site management, vendor templates, readiness gate, and country/currency consistency. |
| [M4 Staff](implementation/M04-staff-and-permissions.md) | Staff screens, user API, roles, permissions, location assignments, and deactivation. | Staff invitation and password setup flow, plan-limit checks, and permission changes tested on existing sessions. |
| [M5 Catalog](implementation/M05-catalog-and-menus.md) | Category, product and menu CRUD, workspace pages, and image infrastructure. | Category reorder, scheduled menus, menu pricing during checkout, and category-scoped product media. |
| [M6 Pricing](implementation/M06-pricing.md) | Pricing rule CRUD, authoritative order calculation, and stored sale snapshots. | Checkout preview, order-type applicability coverage, and validation that legacy line snapshots support refunds. |
| [M7 Orders and payments](implementation/M07-orders-and-payments.md) | Draft, confirm, payment, completion, and stock updates. Cash, UPI, and Card can be recorded. | Complete checkout-to-bill flow, printable receipt, and duplicate-safe confirmation and settlement across retries. |
| [M8 Inventory](implementation/M08-inventory.md) | Ledger reads, stock movement and balance schema, and offline stock helpers. | Per-location stock adjustment, opening balances, low-stock alerts, and reconciliation of online and offline stock writes. |
| [M9 Cancellation and returns](implementation/M09-cancellations-and-returns.md) | Cancel and return APIs and reversal records. | Refund settlement, staff approval where required by the PRD, and tests for partial returns, unpaid cancellation, and restock versus waste. |
| [M10 Analytics](implementation/M10-analytics.md) | Analytics endpoint and workspace page. | Validate all five periods, location and timezone boundaries, revenue visibility, Owner-only staff metrics, and freshness. |
| [M11 Notifications](implementation/M11-notifications.md) | Inbox reads, mark-read operations, outbox infrastructure, and platform email jobs. | End-to-end recipient coverage, retry handling, and live inbox updates. |
| [M12 Audit and retention](implementation/M12-audit-and-retention.md) | Tenant audit reads, lifecycle history, and purge receipts. | Verify event coverage, actor attribution, redaction, and retention and restore on synthetic tenant data. |
| [M13 Import](implementation/M13-bulk-import.md) | Batch and row tables and history reads. | File validation, CSV/XLSX upload, natural-key upserts, row outcomes, and corrected-file retry. |
| [M14 QR and bill lookup](implementation/M14-receipt-qr-and-public-menu.md) | Bill identifiers, internal receipt lookup, and menu publication table. | Protected bill lookup and print/download, public menu projection, publish, revoke, and QR flows. |
| [M15 Offline and reconciliation](implementation/M15-offline-and-reconciliation.md) | IndexedDB primitives, device and snapshot services, receipt intake, held upload retry, reconciliation records, and receipt outbox. | Approved-device setup, offline unlock, local capture and upload integration, acknowledgements, exception review, and live updates. |
| [M16 Cash session](implementation/M16-cash-sessions.md) | Cash session and movement models, receipt processing, and history reads. | Opening float, cash in/out, blind close, difference notes, and offline replay. |

F-21 remains Phase 2. Menus, imports, and QR remain in the backlog under the PRD's movable MVP scope.

## Delivery sequence

### 1. Establish the API contract and verification baseline

- [ ] In Fastify, document every registered method and path, including mounts from `mountRest` and `mountReadOnly`, the `jwt_user` aliases, and health and role endpoints. Define the request, response, status, and auth schema for each route. Confirm existing envelopes and pagination against actual handlers before applying response serialization.
- [ ] Export OpenAPI 3.1 to `docs/modules/openapi/bizly-v1.json` using `@fastify/swagger` v9 registered before routes. Use `@fastify/swagger-ui` v5 for the development API viewer. Use explicit wire projections typed from Drizzle. Cover platform bearer, vendor bearer, organization header where supported, device grant, and public credentials-in-body sign-in. Check coverage and spec drift in CI. [Fastify Swagger](https://github.com/fastify/fastify-swagger)
- [ ] Add Markdown model and API guides under `docs/modules/models/` and `docs/modules/apis/`. Cover the 18 [parent tables](../../backend/drizzle/parent/schema.ts), 12 [core vendor tables](../../backend/drizzle/schema.ts), and 19 [workflow tables](../../backend/drizzle/workflow-schema.ts). Give each table a field, key, constraint, relation, and API or worker map. Use separate pages for the parent and vendor `user` tables. Mark internal tables as such and omit credential values from examples.
- [ ] Repair the two lint failures. Use the current shadcn components, Drawers for create/view/edit, and destination Skeletons while data loads. Record browser evidence at narrow and desktop widths, with keyboard operation, long identifiers, and slow/error/empty responses.
- [ ] Add authorization tests through Fastify injection and registry-mode integration tests. Verify platform admins can access aggregate operations metadata, owners access their own vendor, and staff access only assigned locations and granted actions. Check that deactivation and grant changes affect the next protected request.

**Done when** all current routes are accounted for, generated operations have unique IDs, private fields are absent from documented responses, type checks and lint pass, and the permission tests pass.

### 2. Finish onboarding and first sale

- [ ] Extend vendor creation to accept initial sites and a default site. Derive currency from the selected country, validate code and plan limits on the server, and migrate existing vendors without changing established location UUIDs. Reuse encrypted credentials and the retryable provisioning worker.
- [ ] Complete site setup, first-use identity controls, staff invitation, and password reset. Verify a single-use 72-hour owner activation link and a separate 60-minute password reset link. Keep demo passwords scoped to demo data. Check worker retry and resend against a local SMTP capture inbox before staging.
- [ ] Add checkout preview that uses the same pricing engine as confirmation. Wire the order Drawer through draft, confirmation, payment recording, completion, and receipt display. Keep price snapshots and inventory movements in the transaction. Exercise retries with equal content and reject a reused idempotency reference with different content.

**Flow** — Super Admin creates a vendor → parent records provisioning work → worker prepares the vendor database and selected sites → owner activates by email → customer code is verified → owner signs in and sets up the workspace → authorized staff completes a sale and views the bill.

**Done when** a retried provisioning request creates one vendor and one owner, a repeat activation cannot change credentials, and a retried checkout creates one sale and one set of stock movements.

### 3. Publish authorized live changes

- [ ] Extend the vendor receipt outbox for catalog, order, stock, cash, and inbox invalidation. Add a parent outbox for provisioning, lifecycle, and platform dashboard updates. Insert events inside the same Drizzle transaction as the change. Preserve the current receipt uniqueness rule and assign each event a stable ID.
- [ ] Have a bounded publisher lease pending rows, publish outside the claim transaction, and mark them after Supabase accepts the request. Use bounded retries, a failed-event review path, and metrics for lag, failure rate and queue depth. Keep the publisher and browser rollout behind a flag. [Supabase Broadcast](https://supabase.com/docs/guides/realtime/broadcast)
- [ ] Set up a dedicated Realtime project with public channels disabled and exact-topic Broadcast read policies. Mint five-minute JWTs with a project-trusted imported signing key after checking the active Bizly session. Scope subscriptions to platform operations, vendor catalog, authorized vendor/location trading, or the user's inbox. Reauthorize on renewal and enforce current permissions on every REST read. Keep signing and publishing secrets on the backend. [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization) · [JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)
- [ ] Subscribe only to scopes the active page uses. Send an event ID, version, affected resource, and scope. Refetch through Fastify on relevant events and reconnect, coalesce repeated invalidation, preserve unsaved Drawers, and unsubscribe on sign-out and vendor/location changes.

**Flow** — Fastify validates and commits the write plus outbox row → worker publishes a private invalidation → authorized browser refetches current REST data. Redis is outside this rollout.

**Done when** a second authorized device updates, rollback emits no event, duplicate and out-of-order delivery yield current data, and another tenant or unassigned location cannot subscribe or read.

### 4. Complete offline trading, stock, and cash

- [ ] Wire approved-device registration, snapshot download and acknowledgement, and offline unlock. Show readiness and sync state with waiting count and last upload. Apply existing device and location policies on snapshot and receipt operations.
- [ ] Write each local transaction, its projection, and an upload entry together in IndexedDB. Use the same flow while online. Preserve records across reload and restart, retry with the original reference and content identity, and remove pending state only after authoritative acknowledgement. Hold conflicting receipts for owner review.
- [ ] Reconcile per-location stock from durable movements. Add approved adjustments, threshold events, and review for negative stock, invalid price snapshots and over-refunds. Use the same business rules for connected and offline sales, refunds, and cash movement. Preserve refund and cash history and keep expected revenue out of blind close responses to staff.

**Flow** — Approved device loads its workspace → user makes a local sale or cash movement → durable queue uploads → server accepts once or records an exception → device acknowledges the outcome → other devices refetch after commit.

**Done when** browser restart preserves an unsent order, replay stays duplicate-safe, out-of-order arrivals produce the same final stock, and cash close works after disconnect and reconnect.

### 5. Finish the remaining workflows and roll out

- [ ] Finish analytics reconciliation, notification recipient coverage, manual refund settlement, and audit history. Verify role and location filters against source orders, payments and refunds.
- [ ] Add import preflight and per-row outcomes. Use natural keys, preserve absent rows, and route imported stock changes through the ledger. Add protected bill lookup and downloads, and a revocable public menu that exposes only item name, description, price, and image.
- [ ] Test each Drizzle migration on fresh and representative existing parent/vendor databases. Apply additive changes before worker and UI changes. Pilot Realtime with one vendor, exercise reconnect and publisher downtime, and verify REST paths remain available when the flag is disabled.
- [ ] Run the existing backend `npm run verify:auth`, `npm run test:db:workflows`, and `npm run test:platform` and the frontend `npm run test:platform` in their respective packages. Record migration revisions, test inputs, and results. Verify lint, type checks, and builds before release.

Use the PRD acceptance targets for confirmation within 1 s p95, analytics within 3 s p95 at 100,000 orders/month, and a day's queued records uploaded within five minutes after recovery. Treat the PRD's assumed scale and availability targets as pilot measurements to validate. Confirm recovery objectives and the operational owner before wider rollout.

## Pending API register

The [database module progress](DATABASE.md#database-implementation-progress) lists the workflows implemented since this baseline.

All paths are relative to `/api/v1`. These names are proposed. Add each route to generated OpenAPI after its implementation and contract check.

| Area | API work |
| --- | --- |
| Platform and account | Extend `POST /platform/vendors` for sites and currency. Add `GET /platform/sites`, `POST /platform/auth/refresh`, `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm`, `POST /users/invitations`, and `POST /auth/activate-staff`. |
| Setup | Add `GET /vendor/templates` and `POST /vendor/setup/complete`. |
| Catalog and inventory | Add `PATCH /categories/reorder` and `POST /stock_adjustments`. Extend existing product media and menu inputs. |
| Sale and settlement | Add `POST /orders/preview` and `GET /receipts/{bill_code}/pdf`. Surface device reversal settlements in the Owner UI. |
| Offline and reconciliation | Connect the registered device snapshot, receipt status, and exception APIs to the offline browser workflow. |
| Cash | Add `POST /cash_sessions`, `POST /cash_sessions/{id}/movements`, and `POST /cash_sessions/{id}/close`. |
| Imports and public menus | Add `POST /import_batches`, `GET /import_batches/{id}/rows`, and `POST /import_batches/{id}/retry`. Connect the registered publication APIs to the public menu page. |
| Realtime | Add `POST /platform/realtime/token` for platform operations. The vendor token endpoint supports location-scoped receipt delivery. |

For each completed task, update the API and affected model guides and link its acceptance evidence from the [completed tracker](../TASK_COMPLETED.md) and [pending tracker](../TASK_PENDING.md).
