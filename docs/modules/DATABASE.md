# Database module

The database layer uses Drizzle and PostgreSQL. The `bizly` parent holds the Super Admin, organization registry, plan and lifecycle records, site directory, and encrypted vendor database credentials. Each vendor has an isolated trading database and a dedicated runtime role. The connection service resolves `organization_code` from the parent and verifies the vendor database, connected role and tenant profile. `npm run db:connections:check` checks every ready registry entry, and `--organization` targets one. [Connection code](../../backend/src/db/organization-connections.ts) · [Schema reference](../../SCHEMA.md).

The database workflow suite uses two vendors on a disposable PostgreSQL cluster. Parent migration `0007` and vendor migration `0006` add singular table names and derived role metadata. The parent migration preserves the Super Admin password hash and assigns the platform site. In registry mode, Fastify selects the trading database from the verified session. Local Chrome verifies provisioning, owner activation and setup, CSV import and report download, staff acceptance, and bill retrieval. Hosted Supabase migration state remains unverified. [Database verification script](../../backend/scripts/test-db-workflows.sh) · [Browser acceptance test](../../frontend/tests/super-admin.spec.ts) · [Parent migrations](../../backend/drizzle/parent/migrations/) · [Vendor migrations](../../backend/drizzle/migrations/).

## Database implementation progress

| Flow | Implemented transport | Remaining work |
| --- | --- | --- |
| Vendor authentication | Vendor lockout, single-use password reset and staff invitation, first-use password change, and revocation of session-bound vendor access and refresh tokens. The worker encrypts queued link payloads and clears them after delivery or terminal failure. Platform sessions rotate one-use refresh tokens. | Hosted mail delivery and deployment of the parent refresh migration. |
| Location management | Owner location create/update checks the plan cap, preserves UUIDs, and updates the vendor profile and parent directory. The workspace uses the existing create/edit Drawer. The worker retries the parent copy from the durable profile-sync marker. Super Admin can supply initial site names during creation. The selected country determines the default currency. New platform-provisioned vendors complete the setup gate and may add starter categories without replacing their edits. | Template defaults beyond starter categories. |
| Devices and offline receipts | Device register/approve/suspend/retire, snapshot publish/download/acknowledgement, and signed-grant receipt status. The worker refreshes changed catalog and settings snapshots for active device locations. Prepared cash devices check for new snapshots and store them before acknowledging. Receipt processing drains a bounded batch after a sequence gap closes and holds invalid values for review. | Offline PIN unlock, shared-device user switching, offline POS, and a browser restart exercise. |
| Reports and reversals | Current REST analytics attribute returns to the return date for both order formats and exclude cancelled sales. Owners can review exceptions and record a manual refund settlement. Reports expose freshness, order-type counts, and devices with records awaiting application. | Remaining report dimensions, historical projection rebuild, and settlement UI for device reversals. |
| Receipt and menu access | Vendor-scoped bill lookup, revocable public-menu links, and QR pages. Publications snapshot currency and bills use the browser print dialog for PDF. | Verify browser scanning before and after receipt sync. |
| Cash and inventory | Role/location-scoped cash review and stock balance reads. Cash opening, movements and blind close use the prepared browser queue. | Offline POS cash sale/refund integration, historical opening-balance reconciliation, and online stock journal cutover. |
| Delivery | The platform worker delivers stock, reversal, refund reminder and expiry notices to the inbox and sends account links, expiry notices and purge warnings by email. Private, location-scoped Supabase receipt and order invalidations are available behind configuration. | Live hosted verification, parent and catalog Realtime, and the remaining notification sources. |
| Catalog and inventory import | Owner uploads CSV or XLSX in Import history. File and header validation run before writes. Valid rows commit together and failing rows produce individual report entries. Inventory counts are journaled at a selected or default site. | Browser acceptance and broader import reporting. Upload a corrected file to retry failing rows. |

### Resume a paused Supabase project

The [GitHub Actions schedule](../../.github/workflows/resume-supabase.yml) checks every 30 minutes independently of PostgreSQL and the Bizly worker. It requests a resume only when the Supabase Management API reports `INACTIVE`. Disable the workflow before intentionally pausing the project. [Project status API](https://supabase.com/docs/reference/api/v1-get-project) · [Project restore API](https://supabase.com/docs/reference/api/v1-restore-a-project)

1. In the Bizly repository under **Settings → Secrets and variables → Actions**, set the variable `SUPABASE_PROJECT_REF` to `dmwsupfybijejafdlamv`. Set the secret `SUPABASE_ACCESS_TOKEN` to a Supabase Management API token scoped to that project with `project_admin_read` and `project_admin_write`. [Supabase access tokens](https://supabase.com/docs/guides/platform/personal-access-tokens)
2. Put the workflow on the repository's default branch and run **Resume paused Supabase project** from the Actions tab with **Check only** enabled to verify the settings. [GitHub Actions scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

For a local status check, set those two variables in `backend/.env` and run `npm --prefix backend run supabase:resume -- --check` from the repository root.

### Enable receipt and order Realtime

1. Apply tenant migrations through `0015_online_order_realtime` using the existing vendor upgrade flow before deploying the API and worker. Migration `0014` queues receipt inserts and status changes through triggers. Migration `0015` lets the connected order transaction queue location-scoped invalidations. [Rollout order](REALTIME_PLAN.md#rollout-order)
2. Disable public channel access in the dedicated Supabase Realtime project. Apply the [read-only Broadcast policy](../../backend/supabase/realtime.sql). Import a P-256 JWT signing key and set its private JWK, including its `kid`, in `SUPABASE_REALTIME_SIGNING_JWK`.
3. Configure `SUPABASE_REALTIME_URL`, `SUPABASE_REALTIME_PUBLISHABLE_KEY`, and the worker-only `SUPABASE_REALTIME_SECRET_KEY`. Enable `VITE_RECEIPT_REALTIME=1` for workspace subscriptions. [Backend settings](../../backend/.env.example) · [Frontend settings](../../frontend/.env.example)
4. Verify two clients with the same assigned location refetch after a receipt or connected order commits. Verify a different vendor or unassigned location receives no events. Events contain only a stable event ID and invalidation metadata. REST still checks live access and returns authoritative data. [Supabase Broadcast](https://supabase.com/docs/guides/realtime/broadcast) · [Realtime authorization](https://supabase.com/docs/guides/realtime/authorization)

## Provisioning and maintenance

- The consolidated [parent SQL](../../backend/drizzle/parent.sql) and [vendor SQL](../../backend/drizzle/vendor.sql) show the current schema in one file per database type. The vendor file covers every child database. [Export and verification commands](../../backend/drizzle/README.md#consolidated-sql).

- Apply parent migration `0012_platform_refresh_sessions` and vendor migrations `0012_vendor_setup_gate` and `0013_menu_publication_currency` before deploying this version. Existing parent access tokens can expire normally. Existing vendor profiles retain their previous readiness behavior. Newly published menus store their currency with the published items.

- `npm run db:post-install` validates the JSON configuration, applies parent migrations, and provisions or upgrades the listed vendor databases. Unlisted vendor databases are skipped. Existing vendors retain their codes and database names. New vendors get a generated eight-character `organization_code` and a database name derived from the business name. [Post-install configuration](../../backend/drizzle/post-install.json) · [Installer](../../backend/src/db/cluster-post-install.ts).
- Provisioning copies the organization code into the trading profile, links the default site to the Owner through the parent directory, and stores PostgreSQL login credentials separately from user accounts. The application credential resolver decrypts the vendor login using the deployment key. [Parent schema](../../backend/drizzle/parent/schema.ts) · [Tenant provisioning](../../backend/src/db/tenant-provisioning.ts) · [Credential resolver](../../backend/src/db/vendor-credentials.ts).
- Maintenance can preview or target a database by organization code, clear application rows, or drop owned and marked Bizly databases. Full drop also handles verified legacy trading tables and signals a PostgREST schema reload. Establish a separate recovery and purge process for production retention. [Maintenance commands](../../backend/drizzle/README.md#drop-or-clear-bizly-databases).

## Findings to address before pilot

| Priority | PRD requirement | Finding and database work |
|---|---|---|
| Pilot verification | FR-012, FR-015, FR-020, RULE-01, RULE-14 | Registry-mode REST uses a verified vendor database and a live account. Extend coverage for every write, report, and export and verify the hosted connection roles. [Router](../../backend/src/router/index.ts) |
| High | FR-032, FR-033, FR-081, RULE-03, RULE-26 | Receipt application checks the submitted line sum, flags Staff cap breaches, and compares submitted rule terms when the central rule is active and has the same version. Bind receipts to trusted historical catalog and rule revisions for full verification. Preserve the original receipt and its exceptions. [Sale application](../../backend/src/db/sync-orders.ts) |
| Verified locally | FR-034, FR-035, FR-078, RULE-20 | Concurrent bill conflicts enter review and the device sequences continue. Keep the two-device race in the database regression suite. [Receipt processor](../../backend/src/db/sync-receipts.ts) |
| Partial | FR-052, FR-053, RULE-07 | REST reports and offline projections use the return date and omit cancelled sales. Finish reporting dimensions, freshness and the historical projection rebuild. [Workspace reports](../../backend/src/controllers/workspace.controller.ts) |
| Verified locally | FR-080, FR-081, RULE-23 | A shortage persists one open exception until stock recovers. A later shortage creates a new exception. Add the remaining stock correction entry points. [Stock reconciliation](../../backend/src/db/sync-stock.ts) |
| High | FR-008–FR-010, FR-060, RULE-25, NFR-BKP-1 | Unavailable vendors cannot sign in, expired vendors enter read-only after grace, and platform tests cover held uploads, restore, and scheduled purge. Browser device cleanup and hosted backup expiry and recovery still need verification. Keep the daily backup, 24-hour data-loss target, four-hour restore target, and 35-day backup expiry visible in that work. [Receipt gate](../../backend/src/db/sync-receipts.ts#L36) · [Vendor lifecycle](../../backend/src/db/vendor-lifecycle.ts#L79) |

| PRD architecture flow | Local database coverage | Remaining integration |
|---|---|---|
| E2E-1 Vendor setup, selling and review | Provisioning, activation, connected checkout and bill, sale application and daily totals | Complete device-first selling and verify hosted handoffs |
| E2E-2 Authentication and approved device | Tenant sign-in and refresh, device approval, user/location grants, snapshot delivery and acknowledgement | Verify local unlock, grant expiry and interrupted download after browser restart |
| E2E-3 Durable device-first work | IndexedDB storage, ordered central receipts, replay and conflict handling, receipt and order outbox | Connect offline checkout to upload and prove reload, reconnect, bill lookup and live Broadcast |
| E2E-4 Cancel and return | Connected settlement and reminders, linked device reversals, restock and refund caps | Cross-path refund rounding, replay, historical orders and browser acceptance |
| E2E-5 Stock reconciliation | Location balances, counts, late movements, exception resolution and stock notices | Legacy inventory cutover and end-to-end count and correction walkthrough |
| E2E-6 Cash and reports | Cash movements, blind close, scoped review, audit data and daily sales totals | POS drawer integration, late activity and timezone/period reconciliation |
| E2E-7 Suspension, deletion and recovery | Lifecycle transitions, renewal, held uploads, restore and scheduled purge | Hosted worker, storage cleanup, backup expiry and recovery, and deleted browser copy cleanup |

The [flow index](./README.md) and [pending tracker](../TASK_PENDING.md) link the work to the PRD and other modules.

F-21 leaves multi-currency reporting and AI forecasting unconfirmed. Keep existing currency snapshots and mixed-currency reporting warnings in scope, and track those two features separately from the required offline trading flows.

## M1 Platform administration

**Flow** — Persist tenant, Owner and plan on provisioning → retain lifecycle history → restore or purge records.

**Implemented to date** — Parent tables persist the Super Admin, plans, organizations, Owner activation hashes, subscription payments, templates and lifecycle events. The JSON installer controls vendor migration scope. Local verification covers vendor provisioning and retry, unique Owner email, activation, suspension, soft deletion and restore.

- [ ] Verify the hosted provisioning role, per-vendor connectivity and runtime credentials after hosted work is authorized.
- [x] Connect subscription recording, renewal, plan expiry, lifecycle administration, downgrade limits, health checks, and activation email retry.
- [ ] Verify hosted scheduling, health alerts, and backup recovery. Run the external Supabase resume job in check-only mode after GitHub activation to verify its targeted project and credentials.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — Persist active account and session → rotate refresh identity → revoke precisely and expire reset or activation tokens.

**Implemented to date** — Tenant accounts and refresh tokens are persisted. Initial Owner activation verifies a hashed, expiring, single-use link and binds the parent Owner identity to the trading account. Approved device users and locations constrain receipt application.

- [x] Route portal login and refresh through the verified tenant connection and enforce the vendor lockout.
- [x] Recover vendor passwords and require first-use rotation for session-bound sign-ins. Verify reset links are single-use, tenant-bound, and revoke the previous session.
- [x] Rotate platform refresh tokens, preserve the original sign-in time, and revoke refresh on sign-out.
- [ ] Confirm the hosted parent session migration and runtime grants, and review session retention and legacy session compatibility with Security.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Persist versioned settings and canonical locations → feed ordering and device snapshot.

**Implemented to date** — Provisioning seeds the singleton profile, business description, Cash label and a canonical default location, then copies basic site information to the parent directory. The trading migration backfills valid embedded location UUIDs. Workspace snapshots capture selected settings and catalog data for device readiness.

- [x] Connect location create and update to the vendor profile, parent site directory and plan limit.
- [x] Add initial vendor sites and require setup for newly platform-provisioned workspaces. Apply starter categories without replacing existing rows.
- [x] Derive the default currency when selecting the vendor’s country and validate the pair during provisioning.
- [x] Publish a new snapshot for approved device locations when settings, catalog, or pricing changes.
- [ ] Complete remaining template defaults.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Persist staff membership and grants → update authorization inputs while retaining historical actors.

**Implemented to date** — Each vendor has isolated user records. Device setup uses user and location grants and preserves user UUIDs as historical actors.

- [x] Send and consume staff invitation links.
- [x] Verify the staff cap under concurrent creation.
- [ ] Reconnect active devices with updated permissions after deactivation or grant changes.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Persist categories, products and menu membership → export catalog revisions to devices.

**Implemented to date** — Tenant tables enforce live-name and SKU uniqueness. Device snapshots include active catalog data. Menu publication has a separate persisted table.

- [x] Publish catalog changes to approved device locations through the worker. Concurrent publication reuses an unchanged snapshot.
- [ ] Add scheduled menu terms and verify availability rules and incremental downloads.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Persist pricing versions → freeze applied amounts and line totals on the sale.

**Implemented to date** — Applied sales store integer minor units, individual line totals and the accepted price and rule snapshot. Review flags identify differences from central catalog or pricing state.

- [x] Compare matching-version device rule terms against the active central rule and retain one review exception on replay.
- [ ] Complete trusted pricing and discount policy checks through checkout. Identify historical orders with missing amounts before enabling automated refunds for them.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — Save draft or confirmed sale → persist sale, stock movement and waiting record atomically on device → apply centrally once.

**Implemented to date** — Vendor migration `0008` sets `business.payment_methods` to Cash, UPI and Card for new and existing vendors. A `settlement` receipt records the selected method, takes the outstanding value from the order, and marks it Paid in the same transaction. Historical payment rows are kept. The receipt lookup returns the saved status and payment methods.

- [x] Commit connected confirmation, stock changes, audit entry and outbox event together. Reuse the stored confirmation on an exact retry.
- [ ] Connect checkout, drafts, payment recording and completion to the new flow. Verify two-device numbering, resumed drafts, receipt lookup and reconnect from the UI.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Store movement and associated count baseline → calculate stock → flag exceptions and correction history.

**Implemented to date** — Location-level balance and movement tables support counts, adjustments, sale and reversal movements. Local verification covers negative balances and deterministic count replay with late movements. Low-stock crossings enqueue a notification.

- [ ] Reconcile opening location balances against legacy inventory, then switch existing stock writes to the location journal. Connect exception review, correction and delivery.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Store cancellation or return against original sale → restock atomically when selected → keep refund settlement history.

**Implemented to date** — Linked reversals store reason, actors, quantities and refund amounts. Local verification covers cancellation, returned stock and paid-value caps.

- [x] Persist separate manual settlement and suppress future refund reminders after settlement.
- [ ] Verify refund rounding, settlement through the browser for device reversals, and legacy-order reconciliation.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — Consume applied sale/reversal/cash records → update tenant/location summaries and freshness checkpoints.

**Implemented to date** — Applied orders and reversals update location/day sales totals transactionally. Cash close data is available from scoped database queries.

- [x] Attribute returns to their recorded date. Report the five periods, location filters, order-type counts, fiscal amounts, freshness, and device backlog.
- [ ] Add the remaining activity breakdowns and deterministic backfill and rebuild for the historical projection.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Persist events → record recipient delivery, retry and read states.

**Implemented to date** — Tenant notifications retain per-recipient read state. Stock transactions enqueue low-stock, out-of-stock and shortage notifications. Device reversals enqueue staff-cancellation and refund-due notices. The outbox stores attempts, the next delivery time, a terminal failure timestamp and a short error code for the SMTP worker.

- [x] Deliver account emails with retries and materialize stock and reversal events in the recipient inbox.
- [x] Queue connected staff cancellation and refund-due notices. Run daily reminders for unresolved manual refunds, plus subscription expiry and pre-purge warnings.
- [ ] Add retention and the remaining notification sources. Verify scheduler and notice delivery on the hosted deployment.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Append audit evidence → keep live data locked while eligible for restore → purge after retention and expire backup copies.

**Implemented to date** — Tenant audit and platform lifecycle records capture actor evidence. Soft deletion locks trading and carries a restore deadline. The purge worker removes the vendor database, storage objects and registry details, then records a content-free receipt. Local platform verification covers restore, held uploads during deletion, and scheduled purge.

- [x] Enforce tenant soft deletion and record content-free evidence after purge.
- [ ] Complete Owner audit filters and event coverage. Verify purge of browser device copies and backup expiry under the PRD retention windows.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Preflight upload → apply valid rows by natural key → store row report and source movement IDs.

**Implemented to date** — Import batches and row results have a tenant-local schema. Catalog indexes support stable natural-key lookup.

- [x] Implement CSV/XLSX preflight, per-row upserts, recorded stock counts, and downloadable reports. Identical file retries return the recorded batch.
- [x] Verify CSV upload and report download in Chrome.
- [ ] Verify browser upload and download at the file and row limits.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Store scoped bill code and separate public menu token → revoke public link or return bill after sync.

**Implemented to date** — Migration `0007` adds a unique `receipt_code` and backfills existing orders. Offline sales use the device-generated order UUID as the QR code so the printed code resolves after sync. The lookup checks active tenant membership and staff location access. Public menus use a separate token hash, projection and revocation fields. [Receipt lookup](../../backend/src/db/receipt-lookup.ts)

- [x] Connect public-menu publishing, revocation, safe projection lookup, and authenticated bill lookup.
- [x] Build the public menu and protected bill pages, QR generation, and the browser print-to-PDF flow.
- [x] Verify bill retrieval and QR rendering in Chrome for an online order.
- [ ] Verify browser retrieval after an offline sale syncs and inspect the printed output.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

**Flow** — Save device record, stock movement and waiting entry together → store receipt durably → apply or flag by tenant and source.

**Implemented to date** — Device tables track approval, grants and workspace snapshot readiness. Central receipts store request identity and ordering, persist before application, and retain reconciliation outcomes. IndexedDB stores the local queue and only removes an outbox entry after Applied.

Receipt triggers write deduplicated, location-scoped `realtime_outbox` records in the same PostgreSQL transactions. Connected order actions use the same outbox with their own event resource. Local tests exercise publication claims, connected order events and token scope. Hosted delivery remains a deployment check.

- [x] Connect device approval, snapshots, receipt status, bounded sequence-gap processing, and permanent value-error review.
- [x] Register and prepare browser cash devices and upload their waiting records on reconnect.
- [ ] Finish offline unlock, multi-user device switching, POS queue integration, and interrupted download and restart tests.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Persist opening, cash movements and count → save local close → reconcile centrally and publish summary.

**Implemented to date** — Cash sessions persist opening amounts, movements, counts, and close notes. The review query derives expected cash and the difference from the movement history. The cashier response hides these totals when Revenue Visibility is off. [Cash review](../../backend/src/db/sync-cash.ts#L29).

- [x] Open a drawer, record cash in/out, and record the blind close through IndexedDB and the receipt API.
- [ ] Connect POS cash payments and refunds to the same drawer, and verify browser restart, late activity review, and historical summaries.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Database execution plan

The backend includes operator commands to preview and confirm a database clear, a single database drop, or a drop of all managed Bizly databases. [Database maintenance commands](../../backend/drizzle/README.md#drop-or-clear-bizly-databases).

1. Verify migration versions, effective runtime and worker grants, and connection capacity across the parent and every ready vendor. Exercise tenant and platform boundaries across database, files, reports and exports.
2. Bind sale receipts to trusted pricing revisions, reconcile legacy opening stock by location, and verify refund and cash projections during the connected stock cutover.
3. Run all seven PRD flows across two vendors and multiple devices. Include an interrupted upload, reload before sync, a cross-day return and a blind close with late activity.
4. Rehearse hosted migration and renewal, private Broadcast, scheduled mail, cleanup and backup recovery. Verify backup coverage and restore times against the PRD recovery targets. [Supabase backups](https://supabase.com/docs/guides/platform/backups)
