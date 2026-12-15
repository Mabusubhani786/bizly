# Security module

The review covers the public API, tenant and platform sessions, per-vendor databases, device grants, Socket channels, storage and recovery boundaries. Implementation status comes from the checked-in routes, policies and fixtures. [Security PRD](../../PRD/Bizly_Security_Design.md) · [E2E verification](../E2E_REVIEW.md)

Policy decisions in the security PRD remain open where approval is required.

## M1 Platform administration

**Flow** — Platform Admin authenticates → scopes action to platform metadata → provisions, suspends, restores or approves deletion.

**Current implementation** — Separate platform sessions protect administration routes. Platform lifecycle events store actor and reason, and platform views expose operational metadata. [Platform auth](../../backend/src/controllers/platform-auth.controller.ts) · [Platform operations](../../backend/src/db/platform-operations.ts)

- [x] Verify authenticated administration, vendor session denial and lifecycle attribution in local fixtures.
- [ ] Resolve proposed administrator second-factor and two-person deletion approval. Check hosted operator privileges, alerting and the repository secret used by the external resume workflow.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — User signs in or recovers access → active account/tenant/role/device resolved → protected action allowed or denied.

**Current implementation** — Bearer verification, live registry routing, session-bound revocation, reset, first-use password change and tenant login lockout are implemented. [Organization routing](../../backend/src/router/organization-routing.ts)

Managed vendor APIs require `Authorization: Bearer <access_token>`, `X-User-Id` (user UUID), and `X-Client-Id` (vendor UUID). The middleware matches both headers against the signed claims, resolves the active vendor in the parent registry, then checks the active session and user in that vendor’s database. Sign-in, token refresh and `/auth/me` return `vendor_id` and `vendor_name`. The name is the vendor’s business display name. Older browser sessions acquire the claims through refresh.

- [x] Verify rotation and recovery link consumption, active account checks and cross-tenant rejection locally.
- [ ] Decide and verify legacy session retirement and idle timeout. Add shared rate controls for platform sign-in, recovery and public endpoints. Confirm rotation of previously shared database and bootstrap credentials and review history exposure.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Owner edits settings → server verifies tenant, permission and field allowlist → changes are audited and versioned.

**Current implementation** — Managed settings writes are Owner-scoped and use explicit fields. Order entry resolves an active location and applies Staff location checks. [Business controller](../../backend/src/controllers/business.controller.ts) · [Order controller](../../backend/src/controllers/order.controller.ts)

- [x] Apply Owner, tenant and location checks to profile changes and order creation.
- [ ] Verify hosted image signing, storage path isolation and stale site grants. Confirm sensitive fields remain filtered from snapshots and logs.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Owner edits Staff grants → validate plan and tenant → record change → next action uses current permissions.

**Current implementation** — Tenant policies deny Staff management actions, resolve current grants and restrict Staff self-record access. [Tenant access](../../backend/src/router/tenant-access.ts)

- [x] Verify Owner-only invitations and Staff authorization in registry-mode fixtures.
- [ ] Verify revoked access on active sessions, on reconnect and after a cached device grant expires. Finish audit coverage for permission changes.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Authorized user edits tenant catalog → device gets permitted projection → public catalog remains explicitly published.

**Current implementation** — Catalog writes are Owner-scoped, with a narrow Staff availability grant. Public menus use a separate allowlisted projection. [Tenant access](../../backend/src/router/tenant-access.ts) · [Public menu](../../backend/src/controllers/menu-publication.controller.ts)

- [x] Restrict Staff product writes by permission and field. Serve published menu fields through the public projection.
- [ ] Verify media and projection isolation across two vendors and that revocation and caches cannot leak unpublished data.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Authorized pricing change → audit version → device snapshots permitted rules → central confirmation revalidates price and discount.

**Current implementation** — Connected confirmation checks the active user, current Staff location scope and discount caps in the same transaction as the order update. The receipt processor flags cap and pricing differences, including changed terms for a matching active central rule version. [Connected order engine](../../backend/src/helper/order-engine.ts) · [Device sale application](../../backend/src/db/sync-orders.ts)

- [x] Check connected discount limits and retain device exceptions for Owner review.
- [x] Check connected discount caps and active location against locked confirmation data.
- [ ] Bind offline validation to trusted historical revisions and align connected repricing with them. Verify stale permission changes and audit override decisions.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — Staff confirms sale under account/device grants → atomic order/payment record → permissions constrain history and bill access.

**Current implementation** — Registry mode checks live identity, order location and action permission. The engine limits generic edits to drafts and records payment labels. [Tenant access](../../backend/src/router/tenant-access.ts) · [Order engine](../../backend/src/helper/order-engine.ts)

- [x] Verify Staff location isolation and approved manual payment labels without card details.
- [x] Reject reuse of a confirmation reference with a changed discount on the same order. Record the confirmation actor and status transition without copying the order or customer fields into the audit entry.
- [ ] Verify completed-order protections across REST, device, bill and export paths. Review customer and revenue exposure for each role.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Granted actor submits stock movement or count → server checks scope and integrity → discrepancy becomes an Owner exception.

**Current implementation** — Device receipts and stock projections retain actor and source. Stock balance reads require inventory scope for Staff. Legacy product stock still has an update path. [Tenant access](../../backend/src/router/tenant-access.ts) · [Stock application](../../backend/src/db/sync-stock.ts)

- [x] Apply location-scoped device provenance and retain stock conflict evidence.
- [ ] Protect all stock writes through the stock journal and verify exception access, correction provenance and repeated adjustments.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Cashier requests reversal → central policy validates reason, status, remaining qty and paid value → record refund or flag.

**Current implementation** — Connected Staff cancellation and return checks use separate grants. Owner-only settlement and device refund caps are implemented. [Tenant access](../../backend/src/router/tenant-access.ts) · [Order engine](../../backend/src/helper/order-engine.ts)

- [x] Verify paid cancellations, refunds and settlement in local platform tests.
- [ ] Verify revoked grants, refund caps under concurrent online and offline writes, audit attribution and Owner adjustments across historical records.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — User requests analytics → server evaluates role and revenue permission → response contains only allowed fields.

**Current implementation** — Analytics requires Staff Revenue Visibility and scopes results by location. Platform health is limited to operational summaries. [Tenant access](../../backend/src/router/tenant-access.ts) · [Workspace analytics](../../backend/src/controllers/workspace.controller.ts)

- [x] Apply role and location gating to the Analytics route.
- [ ] Verify all periods and export or cache paths for cross-vendor denial and financial field exposure. Keep future Staff breakdown Owner-only.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Security-relevant event → scoped recipient → alerts, retries and delivery evidence.

**Current implementation** — Inbox reads and mark-read filter by recipient within the vendor. Delivery is handled by platform and trading workers. [Inbox controller](../../backend/src/controllers/notification.controller.ts) · [Delivery](../../backend/src/db/workflow-delivery.ts)

- [x] Scope inbox delivery and access to the recipient, and use single-use account links.
- [ ] Verify hosted SMTP and recipient isolation. Complete approved alerts for login failures, unsynced devices and abnormal operational activity.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Sensitive event is audited → incident containment or retention process → restore or purge under approval.

**Current implementation** — Tenant audit entries and parent lifecycle evidence are available. The scheduled purge deletes scoped tenant data and retains a content-free receipt. [Audit controller](../../backend/src/controllers/audit-event.controller.ts) · [Purge worker](../../backend/src/db/platform-worker.ts)

- [x] Exercise vendor lockout, restore and purge locally.
- [ ] Complete append-only enforcement, event and safe-field coverage, retention approval, incident ownership and hosted recovery and deleted-device cleanup.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Owner submits import → scoped validation and content checks → writes only expected entities → audit and safe report.

**Current implementation** — Owner-only import routes enforce content, size and row checks. Reports are tenant-local. [Import controller](../../backend/src/controllers/import.controller.ts)

- [x] Verify preflight and scoped row results, including mixed valid and invalid rows.
- [ ] Verify formula handling in browser exports, limits for malformed workbooks, and retention and isolation of report downloads.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Bill scan → authenticated same-vendor authorization. Public menu scan → read-only approved projection.

**Current implementation** — Bill lookup checks tenant membership and Staff location. Menus use opaque revocable tokens and a public projection. [Receipt lookup](../../backend/src/db/receipt-lookup.ts) · [Menu publication](../../backend/src/controllers/menu-publication.controller.ts)

- [x] Verify protected bill access and public menu revocation locally.
- [ ] Verify hosted public traffic limits and that caches stop serving revoked menu links. Check scans and printed QR content for sensitive fields.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

**Flow** — Approve device → protect local snapshots and personal unlock → resync and revalidate centrally → retain flagged records.

**Current implementation** — Device approval, signed grants, scoped receipt validation and held uploads exist. Realtime tokens are short-lived with vendor and location topics. [Device setup](../../backend/src/db/device-setup.ts) · [Realtime security](REALTIME_PLAN.md#realtime-work-by-layer)

- [x] Verify grant scope, local receipt ordering and tenant isolation.
- [ ] Complete protected local storage, PIN unlock and safe switching. Verify expiry and suspended-device cleanup, private-only channels, effective hosted RLS and denial of browser publishing.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Authorized Staff records blind count → approved close syncs → permitted Owner reviews.

**Current implementation** — Cash review hides expected cash and differences from Staff without Revenue Visibility. Receipt processing keeps count and movement history. [Cash review](../../backend/src/db/sync-cash.ts)

- [x] Verify blind cash close and scoped review locally.
- [ ] Verify blind totals stay hidden in browser storage and snapshots through reconnect. Test drawer attribution after late payments and refunds.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Security execution order

1. Verify effective hosted runtime and worker grants, RLS and two-vendor denial across reads, writes, reports, imports, exported files and storage. Confirm deployment logging omits credentials and tokens.
2. Exercise revocation, recovery, credential rotation, approved-device expiry, local protected storage and Realtime authorization. Keep Management API tokens, worker credentials and Realtime signing credentials scoped and server-side.
3. Resolve PRD policy choices for second-factor authentication, device ownership and expiry, audit retention and incident response. Verify hosted backup recovery, support responsibility and alert delivery before launch.
