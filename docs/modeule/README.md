# Bizly module worklists

These worklists expand the [execution plan](../EXECUTION_PLAN.md) with current implementation evidence and pending checklists. The [pending tracker](../TASK_PENDING.md) supplies backlog IDs. Scope comes from the [product PRD](../../PRD/Bizly_Product_Requirements_Specification_v3.md), [architecture and E2E flow](../../PRD/Bizly_Architecture_and_E2E_Flow.md), and [security design](../../PRD/Bizly_Security_Design.md). Proposed controls and open product decisions keep that status.

- [Backend](./BACKEND.md) covers routes, domain operations and workers.
- [Frontend](./FRONTEND.md) covers screens, interactions, device readiness and offline states.
- [Database](./DATABASE.md) covers Supabase Postgres, durable device records, migrations and retention.
- [Security](./SECURITY.md) covers permissions, tenant isolation, sensitive data and defensive verification.

## Review baseline

- **2026-12-11 · `ed7c213`.** The backend TypeScript build, order-totals test and Drizzle schema generation passed. The current application source expects sequence-backed `id`, separate `uuid`, and the shared audit fields. [Schema](../../backend/drizzle/schema.ts) · [Migration](../../backend/drizzle/migrations/0002_record_identity_and_audit.sql).
- **Historical runtime evidence.** Earlier PostgreSQL smoke covered connected login, catalog, draft, confirmation, reversal, and stock on the pre-`0002` schema. That review verified hosted Supabase through `0001`. [Earlier E2E review](../E2E_REVIEW.md).
- **Current database review · `06aa75a`.** The module tracks JSON provisioning, parent migrations through `0006`, vendor migrations through `0005`, and the remaining PRD gaps. Current hosted migration state and browser acceptance are unverified. [Database review](./DATABASE.md).
- **Frontend gate.** The application TypeScript check still fails on the unused React import in `scroll-area.tsx`. Business UI and browser E2E must be verified after the relevant backend and frontend work. [Frontend backlog](./FRONTEND.md#m2-authentication-and-access-control).

The database worklist records partial service coverage for all seven architecture flows, including cash close and vendor lifecycle. Full PRD acceptance is pending for all seven.

## Next implementation sequence

1. **Database and access gates.** Settle `BLOCK-01` and `FOUND-01` for tenant, role, and location access. Confirm the hosted migration state and plan the rollout. Restore the frontend type-check in parallel. [Database findings](./DATABASE.md#findings-to-address-before-pilot) · [Security access work](./SECURITY.md#m2-authentication-and-access-control).
2. **First sale and offline proof.** Match PRD §18’s first-build scope, F-12, F-15, F-24 and F-26. Finish authoritative price and stock handling, then prove device-first sale, retry and reconciliation. Exercise the connected and disconnected flows, including the two-device shortage case. [Orders](./BACKEND.md#m7-orders-and-payment-recording) · [Offline work](./BACKEND.md#m15-offline-working-and-reconciliation).
3. **Trading completion.** Close setup, staff, payment, refund, audit, notifications, reports and day-close gaps with their UI and database work. Keep F-10, F-22 and F-23 as movable MVP scope only with the client approval specified in the PRD. [MVP scope](../../PRD/Bizly_Product_Requirements_Specification_v3.md#18-mvp-and-feature-prioritization).

## PRD flow coverage

All 12 role journeys, six business workflows and seven architecture flows have a row below. The numbered entries link to the layer worklists in the next table.

| PRD flow | Name | Required path and alternatives | Modules |
|---|---|---|---|
| J-1 | Vendor onboarding | Create Pending tenant and Owner → send, retry or resend activation → Owner sets password and becomes active after setup. Reject duplicates and allow soft cancellation. | M1, M2, M3, M11 |
| J-2 | Vendor setup | Owner sets profile, location, currency, taxes, charges and payment labels → catalog and staff → readiness gate opens. | M3, M4, M5, M6 |
| J-3 | Order | Choose type, menu and items → check stock and discount → confirm locally once → queue and issue bill → record manual payment → complete and report. Cover hold/resume, split, pay-later and draft recovery. | M5, M6, M7, M8, M10, M11, M15 |
| J-4 | Cancellation | Eligible order → reason → restock/waste → refund flag if paid → Owner alert for staff cancellation → analytics. Completed orders go to Return. | M9, M10, M11, M12 |
| J-5 | Return | Completed order → quantity, reason and restock choice → check window/cap → record proportional manual refund → sync, settle and report. | M6, M8, M9, M10, M15 |
| J-6 | Analytics view | Select one of five periods and location → scoped aggregation → authorized data and freshness. Hide restricted revenue and deny direct access. | M10 |
| J-7 | Account deletion and restore | Request or initiate deletion → reasoned confirmation → block logins → warn on day 25 → restore within retention or purge. Retry failed purge with data locked. | M1, M2, M11, M12, M15 |
| J-8 | Staff permission change | Owner saves grants → audit → next staff request uses new limits. Enforce plan limits when creating staff. | M2, M4, M12 |
| J-9 | Catalog bulk import | Select entity and CSV/XLSX → validate file and rows → upsert valid rows by natural key → show row results and retry corrections. Bad file causes no writes. | M5, M8, M13 |
| J-10 | Bill retrieval by QR | Scan permitted vendor bill → sign in if needed → view or download. Other devices wait for sync. Public menu QR is read-only and revocable. | M2, M7, M14, M15 |
| J-11 | Offline trading and reconnection | Approved Ready device continues sales, refunds and stock changes → waiting count → automatic upload → Owner handles conflicts. | M7, M8, M9, M15 |
| J-12 | Day close | Count cash, enter amount and difference note → check waiting records → close offline if necessary → Owner reviews after upload. | M15, M16 |
| W-00 | One workflow online and offline | Save transactional work locally first; send immediately if base answers, otherwise retry. Offline uses the last received settings and dated reports. Import, publishing, first-time setup and administration require a connection. | M3, M7, M8, M9, M10, M13, M14, M15, M16 |
| W-01 | Setup to first sale | Provision and activate → setup, prices, catalog and opening stock → assign Staff and approve device → finish download and show Ready → first sale. | M1, M2, M3, M4, M5, M6, M7, M8, M15 |
| W-02 | Sale | Choose type and items → validate stock and totals → check discount → confirm with stock write → record payment and bill → sync. Abandoned cart creates no sale. | M5, M6, M7, M8, M14, M15 |
| W-03 | Cancellation and return | Give reason → verify permission and status → restock or waste → record manual refund → sync. Show rejection reason and allow correction. | M8, M9, M12, M15 |
| W-04 | Stock | Receive, waste, adjust or count → record reason and movement → sync → surface low stock or shortage. | M8, M11, M15 |
| W-05 | Day close | Count → record difference → check waiting records → close in either mode → Owner review. | M10, M15, M16 |
| E2E-1 | Overall journey | Admin provisions → Owner activates and sets up → Staff and approved devices → sell, sync, review stock/cash/reports and repeat. | M1, M2, M3, M4, M5, M6, M7, M8, M10, M15, M16 |
| E2E-2 | Sign-in and device setup | Check tenant, role and plan online → Owner approves device → resume download if interrupted → Ready and personal-code unlock. | M2, M3, M4, M5, M6, M15 |
| E2E-3 | Sale and sync | Atomic local sale and stock → bill → durable receipt or waiting retry → apply once in dependency order → return outcome and changes. | M7, M14, M15 |
| E2E-4 | Cancel and return | Check reason, policy and remaining qty → append linked reversal → restock or waste → manual refund → sync and flag over-refund. | M8, M9, M12, M15 |
| E2E-5 | Stock and reconciliation | Same ref/content counts once, changed content is held → apply new movements → recalculate → keep both offline sales and flag shortage if needed. | M8, M10, M11, M13, M15 |
| E2E-6 | Day close and reports | Record count and difference offline or online → sync → summaries show data time and waiting devices. Staff blind-count where applicable. | M10, M15, M16 |
| E2E-7 | Suspension and deletion | Block access on suspension or deletion → hold waiting records → restore within window or purge records, summaries and files. Recovery copies expire within the proposed PRD window. | M1, M2, M12, M15 |

## Module links

| PRD module | Worklists |
|---|---|
| M1 Platform administration | [Backend](./BACKEND.md#m1-platform-administration) · [Frontend](./FRONTEND.md#m1-platform-administration) · [Database](./DATABASE.md#m1-platform-administration) · [Security](./SECURITY.md#m1-platform-administration) |
| M2 Authentication and access control | [Backend](./BACKEND.md#m2-authentication-and-access-control) · [Frontend](./FRONTEND.md#m2-authentication-and-access-control) · [Database](./DATABASE.md#m2-authentication-and-access-control) · [Security](./SECURITY.md#m2-authentication-and-access-control) |
| M3 Vendor setup and settings | [Backend](./BACKEND.md#m3-vendor-setup-and-settings) · [Frontend](./FRONTEND.md#m3-vendor-setup-and-settings) · [Database](./DATABASE.md#m3-vendor-setup-and-settings) · [Security](./SECURITY.md#m3-vendor-setup-and-settings) |
| M4 Staff management | [Backend](./BACKEND.md#m4-staff-management) · [Frontend](./FRONTEND.md#m4-staff-management) · [Database](./DATABASE.md#m4-staff-management) · [Security](./SECURITY.md#m4-staff-management) |
| M5 Catalog | [Backend](./BACKEND.md#m5-catalog) · [Frontend](./FRONTEND.md#m5-catalog) · [Database](./DATABASE.md#m5-catalog) · [Security](./SECURITY.md#m5-catalog) |
| M6 Pricing rules | [Backend](./BACKEND.md#m6-pricing-rules) · [Frontend](./FRONTEND.md#m6-pricing-rules) · [Database](./DATABASE.md#m6-pricing-rules) · [Security](./SECURITY.md#m6-pricing-rules) |
| M7 Orders and payment recording | [Backend](./BACKEND.md#m7-orders-and-payment-recording) · [Frontend](./FRONTEND.md#m7-orders-and-payment-recording) · [Database](./DATABASE.md#m7-orders-and-payment-recording) · [Security](./SECURITY.md#m7-orders-and-payment-recording) |
| M8 Inventory | [Backend](./BACKEND.md#m8-inventory) · [Frontend](./FRONTEND.md#m8-inventory) · [Database](./DATABASE.md#m8-inventory) · [Security](./SECURITY.md#m8-inventory) |
| M9 Cancellation and returns | [Backend](./BACKEND.md#m9-cancellation-and-returns) · [Frontend](./FRONTEND.md#m9-cancellation-and-returns) · [Database](./DATABASE.md#m9-cancellation-and-returns) · [Security](./SECURITY.md#m9-cancellation-and-returns) |
| M10 Financial analytics | [Backend](./BACKEND.md#m10-financial-analytics) · [Frontend](./FRONTEND.md#m10-financial-analytics) · [Database](./DATABASE.md#m10-financial-analytics) · [Security](./SECURITY.md#m10-financial-analytics) |
| M11 Notifications | [Backend](./BACKEND.md#m11-notifications) · [Frontend](./FRONTEND.md#m11-notifications) · [Database](./DATABASE.md#m11-notifications) · [Security](./SECURITY.md#m11-notifications) |
| M12 Audit and data lifecycle | [Backend](./BACKEND.md#m12-audit-and-data-lifecycle) · [Frontend](./FRONTEND.md#m12-audit-and-data-lifecycle) · [Database](./DATABASE.md#m12-audit-and-data-lifecycle) · [Security](./SECURITY.md#m12-audit-and-data-lifecycle) |
| M13 Bulk import | [Backend](./BACKEND.md#m13-bulk-import) · [Frontend](./FRONTEND.md#m13-bulk-import) · [Database](./DATABASE.md#m13-bulk-import) · [Security](./SECURITY.md#m13-bulk-import) |
| M14 QR and bill retrieval | [Backend](./BACKEND.md#m14-qr-and-bill-retrieval) · [Frontend](./FRONTEND.md#m14-qr-and-bill-retrieval) · [Database](./DATABASE.md#m14-qr-and-bill-retrieval) · [Security](./SECURITY.md#m14-qr-and-bill-retrieval) |
| M15 Offline working and reconciliation | [Backend](./BACKEND.md#m15-offline-working-and-reconciliation) · [Frontend](./FRONTEND.md#m15-offline-working-and-reconciliation) · [Database](./DATABASE.md#m15-offline-working-and-reconciliation) · [Security](./SECURITY.md#m15-offline-working-and-reconciliation) |
| M16 Cash session and day close | [Backend](./BACKEND.md#m16-cash-session-and-day-close) · [Frontend](./FRONTEND.md#m16-cash-session-and-day-close) · [Database](./DATABASE.md#m16-cash-session-and-day-close) · [Security](./SECURITY.md#m16-cash-session-and-day-close) |

## Other PRD flow coverage

- **Master end-to-end flow (§10).** Start at M1–M4, build the catalog and pricing in M5–M6, then use M7–M9 and M15 for selling, reversal and stock. M10–M12 cover reporting, alerts and lifecycle. M13 is the optional import branch. M14 covers both QR branches and M16 covers cash close.
- **Approvals and statuses (§10).** Vendor Pending/Active/Suspended/Pending Deletion/Purged (M1/M12), Order Draft/Confirmed/Completed/Cancelled/Partially Returned/Fully Returned (M7/M9), Upload Waiting/Sending/Confirmed/Needs attention (M15), Device Pending/Active/Suspended/Retired (M15), Exception Open/In review/Resolved (M8/M15).
- **Notification and communication flows (§16).** Vendor activation, Staff invitation, password reset, low stock, out of stock, staff cancellation, refund due, plan change and 7-day/1-day expiry warnings, account suspension/deletion/restore, day-25 purge warning, platform alerts, long-waiting or failed records, and stock or refund conflicts belong to M11 and their originating modules.
- **Architecture failure flows (§7).** No network or unavailable intake stays in device waiting mode. Slow processing retains receipts and shows freshness. Cell outage limits central impact. Bad records are held while independent records continue. Versioned intake must support older clients per the agreed compatibility window. Review M1, M10, M11 and M15 together.
- **Phase 2.** F-21 remains deferred in the existing tracker. Its open decisions stay with the PRD.

### Edge-case verification ownership

Record the outcome for every case in PRD §17 while closing `QA-01`. The following rows assign responsibility and make the fallback paths visible.

| PRD cases | Scenario | Modules |
|---|---|---|
| EC-01, EC-16 | Last-unit race and untracked stock | M7, M8, M15 |
| EC-02, EC-07, EC-08, EC-13, EC-15, EC-17, EC-36 | Draft price changed, rule snapshots, proportional refund, Owner-only no-charge, menu price scope, currency snapshots and offline price drift | M3, M5, M6, M7, M9, M10, M15 |
| EC-03, EC-04, EC-12, EC-19 | Discount grant changes, staff deactivation, plan expiry, duplicate Owner email | M1, M2, M4, M15 |
| EC-05, EC-06, EC-09 | Deleted catalog history, confirmation-day attribution, order number reuse | M5, M7, M10 |
| EC-10, EC-11 | Drafts frozen during deletion, restore outside retention | M1, M7, M12 |
| EC-14, EC-18 | Forbidden analytics deep link and no sales in period | M10 |
| EC-20, EC-30–EC-35, EC-37, EC-39–EC-41 | Local confirm interrupted, device lost/reset, competing refunds, clock error, low storage, another device’s unsynced order, repeated record failure and reachability changes | M7, M8, M9, M15 |
| EC-21–EC-25, EC-29 | Duplicate key, missing references, empty input, oversized input, unreadable rows and omitted prior rows | M13 |
| EC-26–EC-28 | Unpublished menu, unauthorized bill scan, empty public menu | M14 |
| EC-38 | Unconfirmed terminal payment stays unpaid or pay-later | M7 |
