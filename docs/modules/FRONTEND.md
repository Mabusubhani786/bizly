# Frontend module

The React workspace uses role-filtered navigation, shared shadcn drawers and Lucide icons. The visual system uses an evergreen sidebar, warm reading surfaces, and a single table per record list. Table loading keeps the column structure, and mutations show feedback at the point of action.

The [vendor menu JSON](../../frontend/src/config/vendor-pages.json) defines top-level links, submenu order, icon names, and access rules. The sidebar and vendor Dashboard (`/dashboard`) use this same configuration. Existing `/home` links redirect to the Dashboard. Owners see sales by period, location, and currency alongside recent orders. Staff see orders for their assigned locations and shift shortcuts first. The sales panel is available to staff with Revenue Visibility. The Super Admin overview displays aggregate platform monitoring and operations counts.

The [shared API service](../../frontend/src/lib/api.ts) provides list, read, create, update, delete and action methods on the existing session-aware transport. Fastify generates [OpenAPI](../../backend/src/router/openapi.ts) from registered routes. Locally, open `http://localhost:4000/docs` for Swagger UI or `/docs/json` for the contract. Platform and vendor sessions and device grants have distinct documented security schemes.

[Flow index](./README.md) · [Backend tracker](BACKEND.md) · [E2E review](../E2E_REVIEW.md)

## M1 Platform administration

**Flow** — Super Admin creates vendor and assigns plan → Owner follows activation link → Admin handles failed invites and lifecycle changes.

**Current implementation** — Super Admin has overview, vendor and plan pages with create, view and edit drawers. Vendor details include provisioning retry, invitation, plan assignment, payments and lifecycle actions. [Platform routes](../../frontend/src/routes/__platformLayout/platform/)

- [ ] Exercise hosted activation delivery, failed jobs, and restore/purge eligibility in staging.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — Sign in or activate → role-appropriate home → recover session, unlock approved device, or sign out.

**Current implementation** — Vendor and platform sign-in use the shared transport with separate session stores. Owner activation, staff acceptance, password reset and first-use password change have pages. [API client](../../frontend/src/lib/api.ts)

- [ ] Verify session expiry and permission changes across tabs, and approved-device unlock after restart.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Owner enters profile, location, currency/timezone, tax, charge and payment settings → adds catalog → gets ready to sell.

**Current implementation** — Settings includes setup completion, template selection, profile and media editing. Locations have their own CRUD screen. [Settings](../../frontend/src/routes/__mainLayout/settings/index.tsx)

- [ ] Verify remaining template defaults and site deactivation behavior with open orders and stale device snapshots.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Owner invites and manages Staff → picks location and grant options → sees change applied or plan limit reached.

**Current implementation** — Owner-only Staff drawers manage invitations, limits, status, locations and role grants. [Workspace record fields](../../frontend/src/config/vendor-records.ts)

- [ ] Verify device reconnect after a permission change and preserve the previous actor in existing records.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Owner adds and reorders categories → manages products and availability → creates menus with local pricing.

**Current implementation** — Catalog navigation groups categories, products, menus and pricing. Product and menu pages retain the existing create, view and edit actions. [Role navigation](../../frontend/src/config/menu.ts)

- [ ] Complete menu eligibility and menu-specific price selection when supported by the sale contract.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Owner configures pricing → cashier changes order type or quantity → preview recalculates with the selected rules.

**Current implementation** — Pricing rules have a dedicated CRUD screen. Connected confirmation calculates persisted amounts on the backend. [Pricing fields](../../frontend/src/config/vendor-records.ts)

- [ ] Connect an authoritative preview, item allocation and approved discounts when the shared pricing contract supports them.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — New order → Dine-in or Take-away → items → confirm or hold → manual payment → bill → complete.

**Current implementation** — Orders supports create, resume and edit a draft in a drawer, status and search filters, confirmation, manual Cash, UPI and Card, completion and linked bills. [Order form](../../frontend/src/components/pages/vendor-order-form.tsx)

- [ ] Complete device-first sale capture and restart recovery. Keep permitted confirmed-order edits tied to the backend rules.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Open stock → receive, waste, adjust or count → confirm movement → review new balance or exception.

**Current implementation** — Inventory provides stock movements and scoped exception handling. Inventory imports support counts. [Workspace screens](../../frontend/src/components/pages/vendor-workspace-page.tsx)

- [ ] Connect the remaining correction, count and resupply actions to the location-level API with reconciliation acceptance.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Open sale → Cancel before Completed or Return after Completed → choose reason, quantity and restock/waste → show manual refund and settlement.

**Current implementation** — Order details offer role-scoped cancel and return actions, quantity and restock forms, and Owner refund settlement. [Order workspace](../../frontend/src/components/pages/vendor-workspace-page.tsx)

- [ ] Extend browser coverage for partial and offline returns, refund replay, and cross-day reporting.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — Owner or permitted Staff chooses one of five periods and a location → views updated or dated data.

**Current implementation** — Analytics supports the five reporting periods and location filter for approved roles, with freshness and waiting-device information. [Analytics configuration](../../frontend/src/config/vendor-records.ts)

- [ ] Finish permitted exports, Staff breakdown and all-period, all-location and timezone acceptance.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Business event arrives → recipient views message → mark read or manage failed delivery when permitted.

**Current implementation** — Inbox supports recipient-scoped list, record detail and mark-read actions. Server delivery covers catalog, stock, cancellation, refund and expiry notices. [Notifications](implementation/M11-notifications.md)

- [ ] Complete unread refresh across tabs and approved alert coverage. Verify live delivery in staging.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Owner opens audit filters → views safe changes. Admin handles request, warning, restore or purge status.

**Current implementation** — Owners can review audit entries and request deletion. Platform vendor details expose lifecycle actions, status and reasons. [Vendor settings](../../frontend/src/routes/__mainLayout/settings/index.tsx)

- [ ] Complete audit date/actor filters and verify deleted-device cleanup and restore states in staging.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Owner picks entity and file → reviews validation result → fixes failed rows and re-uploads.

**Current implementation** — Import history accepts CSV/XLSX and downloads per-row reports. [Import workspace](../../frontend/src/components/pages/vendor-workspace-page.tsx)

- [ ] Exercise maximum sizes, corrected-file retries and spreadsheet-safe export on both formats.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Staff opens bill or scans QR → signs in if needed → views/downloads permitted bill. Public scan opens a read-only menu.

**Current implementation** — Protected bills render a lookup QR and support print/PDF. Menus support publication, revocation and a public view. [Bill screen](../../frontend/src/routes/bill.$code.tsx) · [Public menu](../../frontend/src/routes/public-menu.$token.tsx)

- [ ] Verify a printed offline sale resolves after sync, plus revocation and cache behavior.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

**Flow** — New device signs in → Owner approves → snapshot completes → Ready → work offline → upload and review.

**Current implementation** — Device registration, activation, snapshots, held uploads and exception review exist. Prepared cash devices use IndexedDB and scoped receipt sync. [Cash device workflow](../../frontend/src/components/pages/cash-device-workflow.tsx)

- [ ] Complete offline PIN unlock, safe switching and device-first POS. Verify upload recovery after restart and live Supabase Broadcast.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Staff opens cash session → float/movements → counts and notes difference → closes even offline → Owner reviews.

**Current implementation** — Cash sessions support opening, money in or out and blind close, with scoped review and queue status. [Cash device workflow](../../frontend/src/components/pages/cash-device-workflow.tsx)

- [ ] Connect POS sales and refunds to the active drawer and verify late activity and interrupted close.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Frontend acceptance

- Run `npm --prefix frontend run build` and `npm --prefix frontend run lint`.
- Run the platform browser suite through the [disposable PostgreSQL fixture](../../backend/scripts/test-platform.sh) with `BIZLY_PLATFORM_BROWSER=1`. It exercises platform and vendor sessions, staff navigation, import, connected order creation and editing, manual payment, and bill retrieval.
- Verify mobile and desktop loading, empty, error and signed-out states against real endpoints. Keep offline browser checkout and hosted services open until exercised with supported devices and staging.
