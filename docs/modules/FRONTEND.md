# Frontend module

The app has an online sign-in and workspace shell. Home, About and Settings are placeholders, and the business screens and offline workflows are pending. Deliver each screen alongside its backend operation and data contract.

Start with the [flow index](./README.md). Use the [pending tracker](../TASK_PENDING.md) for backlog IDs and the [review baseline](./README.md#review-baseline) for verification limits. Check off work when the corresponding behavior is verified. PRD acceptance also requires the linked layers.

## M1 Platform administration

**Flow** — Super Admin creates vendor and assigns plan → Owner follows activation link → Admin handles failed invites and lifecycle changes.

**Current implementation** — Pending. No vendor, plan or platform health dashboard routes. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build vendor and plan forms, list and health dashboard with platform metadata. Include duplicate-email, invalid plan, exhausted limits, failed invite and resend states.
- [ ] Build suspension, deletion and restore flows with reason and confirmation. Show activation expiry and purge status.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — Sign in or activate → role-appropriate home → recover session, unlock approved device, or sign out.

**Current implementation** — Partial. Sign-in and session routing exist. The frontend still calls removed customer-code endpoints and the account display reads legacy name fields. Browser sign-in and logout were observed in the earlier review. [API client](../../frontend/src/lib/api.ts) · [Workspace shell](../../frontend/src/routes/__mainLayout.tsx).

- [ ] Fix the failing application TypeScript check in `scroll-area.tsx` and restore the lint gate. Match the email sign-in label and account `name` to the API. Replace legacy customer-code routes after the tenant decision.
- [ ] Build activation/reset and required password change screens, denied access states and accessible account navigation. Use one refresh in flight and prevent recovery from recursively refreshing a rejected refresh request. Verify logout with the updated identity contract.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Owner enters profile, location, currency/timezone, tax, charge and payment settings → adds catalog → gets ready to sell.

**Current implementation** — Pending. Settings is a placeholder. The wizard, location editor and template selection are absent. [Settings route](../../frontend/src/routes/__mainLayout/settings.tsx).

- [ ] Build a setup wizard with editable template defaults, progress, validation, recovery and clear blocked-order reasons.
- [ ] Build location settings, default location selection and errors for forbidden or failed changes.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Owner invites and manages Staff → picks location and grant options → sees change applied or plan limit reached.

**Current implementation** — Pending. No staff workspace, invite screens or permission editor. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build staff list, invite/resend, permission editor, discount and revenue settings, activation status and deactivate/reactivate actions.
- [ ] Reflect current grants on refresh. Show plan limits, field errors and Owner-only views.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Owner adds and reorders categories → manages products and availability → creates menus with local pricing.

**Current implementation** — Pending. The backend has catalog routes, but there are no catalog pages or order menu picker. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build category, product and menu editors with sorting, paging, empty/loading/error states and deactivation. Cover long names and large catalog lists.
- [ ] Validate menu schedule and nonempty activation against the service. Show unavailable items and the effect of menu-specific prices.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Owner configures pricing → cashier changes order type or quantity → preview recalculates with the selected rules.

**Current implementation** — Pending. No pricing settings or interactive totals preview. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build discount, tax and charge settings with scope, inclusive/exclusive modes and type applicability.
- [ ] Render line and order totals, discount cap errors and pending calculation state. Match the persisted bill in rounding and line totals.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — New order → Dine-in or Take-away → items → confirm or hold → manual payment → bill → complete.

**Current implementation** — Pending. No mobile order entry, hold/resume UI, payment input, completion or receipt view. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build mobile order entry and draft recovery, list/detail history, confirming and duplicate-tap states. Allow type switch and abandoned cart without a sale.
- [ ] Add Cash, UPI and Card selection for payments already received. Show paid or unpaid status and the recorded method on the receipt, separately from sync status. Add print/PDF/share and a read-only Completed view.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Open stock → receive, waste, adjust or count → confirm movement → review new balance or exception.

**Current implementation** — Pending. No stock, balance, movement or exception screens. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build inventory and ledger pages with reasons, adjustment confirmation and current/stale balance indicators. Cover blank, zero and negative stock.
- [ ] Surface low stock and reconciliation exception review, including source device data and Owner correction.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Open sale → Cancel before Completed or Return after Completed → choose reason, quantity and restock/waste → show manual refund and settlement.

**Current implementation** — Pending. No cancellation, return or refund settlement controls. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build cancellation and return paths with eligibility, remaining quantities, window and corrected resubmission. Guide completed orders to Return.
- [ ] Show approved refund, settlement status and offline eligibility. Keep queued or flagged refund state visible.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — Owner or permitted Staff chooses one of five periods and a location → views updated or dated data.

**Current implementation** — Pending. Home is a placeholder. No reporting dashboard or revenue-aware states. [Home route](../../frontend/src/routes/__mainLayout/home.tsx).

- [ ] Build charts and accessible summaries with period/location filters, waiting device count, freshness and partial/offline data.
- [ ] Hide revenue and staff analytics where role forbids them. Show permission denied on direct navigation.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Business event arrives → recipient views message → mark read or manage failed delivery when permitted.

**Current implementation** — Pending. No notification inbox or delivery states. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build notification inbox, unread count, mark-read actions and relevant deep links. Include loading/empty/failure states.
- [ ] Expose delivery status and resend only where approved, including failed activation email and refund reminders.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Owner opens audit filters → views safe changes. Admin handles request, warning, restore or purge status.

**Current implementation** — Pending. No audit filters, deletion warning, restore or purge views. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build scoped audit filters by date, user and event type with readable before/after details.
- [ ] Show pending deletion, warning, restore deadline and purge status on authorized screens. Support locked tenant and failed job states.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Owner picks entity and file → reviews validation result → fixes failed rows and re-uploads.

**Current implementation** — Pending. No import upload or per-row report screens. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build import entry on catalog and inventory views with entity/type selection, upload/confirm and abandon flow.
- [ ] Show unsupported, unreadable and oversized file errors. Render per-row results with row numbers and explain which rows were written.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Staff opens bill or scans QR → signs in if needed → views/downloads permitted bill. Public scan opens a read-only menu.

**Current implementation** — Pending. No bill scanner, receipt download or read-only public menu. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Render the receipt QR in print and PDF. Support printing from the saved device sale and show a waiting state until the QR lookup is available after sync. Return signed-out staff to the receipt after sign-in.
- [ ] Build menu publish/revoke controls and read-only public menu with name, description, price and image.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

- [ ] Connect the native WebSocket client to tenant-scoped updates. Refresh authorized order, stock and sync status through REST after events and on reconnect.

**Flow** — New device signs in → Owner approves → snapshot completes → Ready → work offline → upload and review.

**Current implementation** — Pending. Browser session storage supports online authentication. There is no durable device sale store, device lock/unlock flow or sync UI. [Session code](../../frontend/src/lib/session.ts) · [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build approval/resume states, personal-code unlock and the device-first local data path. Display Online, Offline, Syncing and Needs attention plus counts and last upload.
- [ ] Support automatic retry plus manual start, flagged results and stale stock/catalog. Keep local records through restart and intermittent network.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Staff opens cash session → float/movements → counts and notes difference → closes even offline → Owner reviews.

**Current implementation** — Pending. No cash session or blind-count UI. [Route tree](../../frontend/src/routeTree.gen.ts).

- [ ] Build opening float, cash-in/out, entry and confirmation. Show waiting records and close result.
- [ ] Build blind count state and an authorized close summary. Cover network loss during close and the state before reporting reconciles.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Cross-module pending work

- [ ] Once the identity migration can be verified, exercise both fresh and existing sessions. Business records expose numeric `id` and `uuid`. The authenticated user subject remains a UUID.
- [ ] Use `FE-03` for the build/lint baseline, `FE-02` for legacy sign-in replacement and `FE-01` for the workspace inventory.
- [ ] Check each flow at mobile and desktop widths with keyboard, zoom, screen reader and long, empty, stale or invalid data. Verify statuses remain visible at narrow widths and key selling actions fit the PRD tap target.
- [ ] Pair frontend acceptance with real endpoints for `QA-01`. Include unavailable base despite network, device restart, permission changes, and offline versus connected alternatives.
