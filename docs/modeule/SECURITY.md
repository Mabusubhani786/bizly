# Security module

Current controls include bearer validation, credential hashing, notification recipient scoping and RLS declarations. Role and tenant enforcement and approved-device checks remain pending. Proposed controls in the security companion retain their approval status.

Start with the [flow index](./README.md). Use the [pending tracker](../TASK_PENDING.md) for backlog IDs and the [review baseline](./README.md#review-baseline) for verification limits. Check off work when the corresponding behavior is verified. PRD acceptance also requires the linked layers.

## M1 Platform administration

**Flow** — Platform Admin authenticates → scopes action to platform metadata → provisions, suspends, restores or approves deletion.

**Current implementation** — Pending. A public database/uptime probe exists, with no restricted platform view or platform authorization policy. [Health handler](../../backend/src/controllers/health.controller.ts) · [Route index](../../backend/src/router/index.ts).

- [ ] Restrict admin access to named accounts and approved second-step authentication. Deny access to tenant financial and order records.
- [ ] Audit state changes, reasons and approvals. Confirm the proposed two-person deletion approval and admin activity alerts.

**Traceability** — `J-1`, `J-7`, `W-01`, `E2E-1`, `E2E-7`. **Backlog** — `PLAT-01`, `PLAT-02`. **PRD checks** — F-01–F-04 · AC-01–AC-06.

## M2 Authentication and access control

**Flow** — User signs in or recovers access → active account/tenant/role/device resolved → protected action allowed or denied.

**Current implementation** — Partial. JWT verification and hashed credentials and refresh tokens exist. Rotation compares the previous hash. `/auth/me` checks for an active user and at least one live refresh session, while the common bearer guard resolves neither the live session nor the action's role or tenant. [Auth controller](../../backend/src/controllers/jwt_user.controller.ts) · [Bearer guard](../../backend/src/helper/auth.guard.ts).

- [ ] The Atlas credentials file was removed from the current tree. Confirm rotation or revocation with its owner and review Git history exposure. Bootstrap accepts configured passwords. Enforce first-use password change and verify managed credentials in the release environment.
- [ ] Resolve the specific active session, then apply live role, location and tenant checks to protected routes, including lookups using numeric IDs or UUIDs. Add controlled reset links, attempt limits and audit. Review Owner second-step and leaked-password policy proposals.

**Traceability** — `J-1`, `J-7`, `J-8`, `J-10`, `W-01`, `E2E-1`, `E2E-2`, `E2E-7`, `J-3`, `J-11`. **Backlog** — `FOUND-01`, `FOUND-04`, `FE-02`, `FE-03`, `SEC-01`. **PRD checks** — F-05 · AC-07, AC-08, AC-11.

## M3 Vendor setup and settings

**Flow** — Owner edits settings → server verifies tenant, permission and field allowlist → changes are audited and versioned.

**Current implementation** — Partial. Business settings have a writable field allowlist. The backend lacks Owner-only write enforcement and server-side verification of the order location. [Business controller](../../backend/src/controllers/business.controller.ts) · [Order controller](../../backend/src/controllers/order.controller.ts).

- [ ] Protect Owner-only settings, payment labels, defaults and location assignments. Validate the configured tenant and location on ordering.
- [ ] Keep optional customer fields and sensitive setting data out of logs and public payloads.

**Traceability** — `J-1`, `J-2`, `W-00`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-05`, `OFF-06`. **PRD checks** — F-06, F-28 · AC-09.

## M4 Staff management

**Flow** — Owner edits Staff grants → validate plan and tenant → record change → next action uses current permissions.

**Current implementation** — Partial. Staff fields and role codes exist, but user writes still use only the common bearer guard. The server lacks same-tenant and privilege checks for changes to grants. [User controller](../../backend/src/controllers/user.controller.ts) · [Route index](../../backend/src/router/index.ts).

- [ ] Apply least privilege and deny self-escalation. Invalidate or re-evaluate stale permissions when a staff member changes status.
- [ ] Protect invitations and record permission changes safely. Preserve historical actor identities without retaining unnecessary secrets.

**Traceability** — `J-2`, `J-8`, `W-01`, `E2E-1`, `E2E-2`. **Backlog** — `FOUND-06`. **PRD checks** — F-07 · AC-10, AC-11.

## M5 Catalog

**Flow** — Authorized user edits tenant catalog → device gets permitted projection → public catalog remains explicitly published.

**Current implementation** — Partial. Catalog writes require a bearer token and use allowed inputs. Resource-level Owner, Staff and tenant policies remain pending. Public menu retrieval is absent. [Route index](../../backend/src/router/index.ts) · [Product controller](../../backend/src/controllers/product.controller.ts).

- [ ] Require scoped permissions for catalog writes and device reads. Validate uploads/URLs and preserve safe rendering of long or untrusted item fields.
- [ ] Ensure published menu projections expose only approved fields and exclude private catalog or stock fields.

**Traceability** — `J-2`, `J-3`, `J-9`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`. **Backlog** — `FOUND-01`, `SELL-01`, `SELL-07`. **PRD checks** — F-08–F-10 · AC-12–AC-14.

## M6 Pricing rules

**Flow** — Authorized pricing change → audit version → device snapshots permitted rules → central confirmation revalidates price and discount.

**Current implementation** — Pending. Rules are versioned, but confirmation does not enforce the actor's discount limit or derive price and rule inputs from current authorized data. [Order controller](../../backend/src/controllers/order.controller.ts) · [Order engine](../../backend/src/helper/order-engine.ts).

- [ ] Enforce pricing grants and staff discount limits centrally. Flag discrepancies from stale device rules according to the approved policy.
- [ ] Preserve evidence of overrides and rule versions without putting sensitive fields in operations logs.

**Traceability** — `J-2`, `J-3`, `J-5`, `W-01`, `W-02`, `E2E-1`, `E2E-2`, `W-00`, `E2E-3`. **Backlog** — `SELL-04`. **PRD checks** — F-11 · AC-15, AC-16, AC-18, AC-19.

## M7 Orders and payment recording

**Flow** — Staff confirms sale under account/device grants → atomic order/payment record → permissions constrain history and bill access.

**Current implementation** — Partial. Order creator is taken from token claims and draft edits are status-guarded. Access to order and bill contents lacks a resource policy scoped to tenant, role and location. [Order controller](../../backend/src/controllers/order.controller.ts) · [Route index](../../backend/src/router/index.ts).

- [ ] Verify actor, tenant and location at each write. Enforce completed-order immutability, scoped retry and protected payment attribution.
- [ ] Record offline payments only. Exclude full card details and protect customer, receipt and revenue information.

**Traceability** — `J-3`, `J-10`, `J-11`, `W-00`, `W-01`, `W-02`, `E2E-1`, `E2E-3`. **Backlog** — `SELL-01`, `SELL-02`, `SELL-03`. **PRD checks** — F-12–F-14 · AC-17–AC-23.

## M8 Inventory

**Flow** — Granted actor submits stock movement or count → server checks scope and integrity → discrepancy becomes an Owner exception.

**Current implementation** — Partial. Ledger routes are read-only and order writes pair stock changes with ledger rows. Generic product updates still allow direct balance writes. [Route index](../../backend/src/router/index.ts) · [Product controller](../../backend/src/controllers/product.controller.ts).

- [ ] Authorize adjustments, distinguish device and actor provenance, and protect append-only ledger records from alternate write paths.
- [ ] Alert on unusual adjustments, stale devices, shortages and device sequence gaps. Keep legitimate records available for review.

**Traceability** — `J-3`, `J-5`, `J-9`, `J-11`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `E2E-1`, `E2E-4`, `E2E-5`. **Backlog** — `SELL-05`, `OFF-04`. **PRD checks** — F-15, F-26 · AC-22, AC-23, AC-30, AC-41–AC-43.

## M9 Cancellation and returns

**Flow** — Cashier requests reversal → central policy validates reason, status, remaining qty and paid value → record refund or flag.

**Current implementation** — Partial. Return quantity is checked in the transaction. Action permissions, eligible lifecycle and refund value caps remain incomplete. [Order engine](../../backend/src/helper/order-engine.ts) · [Bearer guard](../../backend/src/helper/auth.guard.ts).

- [ ] Authorize cancellation, return and Owner overrides. Protect settlement, enforce caps under concurrency and audit manual decisions.
- [ ] Limit offline refund actions to the approved device/order scope and route conflicts to Owner review.

**Traceability** — `J-4`, `J-5`, `J-11`, `W-00`, `W-03`, `E2E-4`. **Backlog** — `SELL-06`. **PRD checks** — F-16, F-17 · AC-24–AC-26.

## M10 Financial analytics

**Flow** — User requests analytics → server evaluates role and revenue permission → response contains only allowed fields.

**Current implementation** — Pending. Revenue visibility is a stored flag without a reporting authorization policy. [Drizzle schema](../../backend/drizzle/schema.ts) · [Route index](../../backend/src/router/index.ts).

- [ ] Apply field-level revenue controls on queries, downloads and cached responses. Restrict staff breakdown to Owners.
- [ ] Ensure platform health and monitoring expose aggregate operational signals, with tenant business figures withheld.

**Traceability** — `J-3`, `J-4`, `J-5`, `J-6`, `W-00`, `W-05`, `E2E-1`, `E2E-5`, `E2E-6`, `J-12`. **Backlog** — `INS-01`. **PRD checks** — F-18 · AC-27–AC-29.

## M11 Notifications

**Flow** — Security-relevant event → scoped recipient → alerts, retries and delivery evidence.

**Current implementation** — Partial. Notification read and mark-read scope by the token subject. That is recipient scoping for these routes. Event delivery, alert rules and active session and tenant checks remain pending. [Notification controller](../../backend/src/controllers/notification.controller.ts).

- [ ] Protect recipients and message links by tenant and role. Minimize personal details in notifications and delivery logs.
- [ ] Alert on repeated sign-in failures, scope violations, unusual exports/refunds/adjustments, unsynced devices and abnormal admin behavior.

**Traceability** — `J-1`, `J-3`, `J-4`, `J-7`, `W-04`, `E2E-5`, `E2E-1`, `E2E-7`. **Backlog** — `FOUND-03`. **PRD checks** — F-19 · AC-30, PRD §16.

## M12 Audit and data lifecycle

**Flow** — Sensitive event is audited → incident containment or retention process → restore or purge under approval.

**Current implementation** — Partial. Audit is read-only and the schema has prepared row-level actor fields. Event writing, Owner scoping, retention and restore/purge enforcement are pending. [Audit controller](../../backend/src/controllers/audit-event.controller.ts) · [Identity migration](../../backend/drizzle/migrations/0002_record_identity_and_audit.sql).

- [ ] Maintain protected append-only history, including auth, staff, device, pricing, import/export, stock and lifecycle events. Keep sensitive data out of logs.
- [ ] Agree retention and launch privacy requirements, export/correction/deletion handling and recovery practices. Confirm who handles incidents, preservation of evidence and notification obligations.

**Traceability** — `J-4`, `J-7`, `J-8`, `W-03`, `E2E-4`, `E2E-7`, `J-5`. **Backlog** — `FOUND-02`, `PLAT-01`, `NFR-01`. **PRD checks** — F-03, F-20 · AC-03–AC-05, AC-31.

## M13 Bulk import

**Flow** — Owner submits import → scoped validation and content checks → writes only expected entities → audit and safe report.

**Current implementation** — Pending. No import surface, validator, role policy, or safely scoped result export. [Route index](../../backend/src/router/index.ts).

- [ ] Enforce type, size and row validation, role and tenant scope. Neutralize spreadsheet formulas in exported results.
- [ ] Leave unreadable or unsupported uploads unapplied and scope row reports, file retention and audit records.

**Traceability** — `J-9`, `W-00`, `E2E-5`, `W-04`. **Backlog** — `MOVE-01`. **PRD checks** — F-22 · AC-32–AC-35, AC-43.

## M14 QR and bill retrieval

**Flow** — Bill scan → authenticated same-vendor authorization. Public menu scan → read-only approved projection.

**Current implementation** — Pending. Bill and menu code fields exist but there is no bill authorization path or public projection/revocation control. [Drizzle schema](../../backend/drizzle/schema.ts) · [Route index](../../backend/src/router/index.ts).

- [ ] Use scoped order lookup, deny other-tenant retrieval with not-found behavior, and keep personal or financial data out of QR payloads.
- [ ] Use hard-to-guess revocable menu links, allowlist fields, and apply public traffic limits. Verify revoked pages stop serving.

**Traceability** — `J-10`, `W-00`, `W-02`, `E2E-3`. **Backlog** — `MOVE-02`. **PRD checks** — F-23 · AC-36–AC-38.

## M15 Offline working and reconciliation

**Flow** — Approve device → protect local snapshots and personal unlock → resync and revalidate centrally → retain flagged records.

**Current implementation** — Pending. Device approval, protected local storage, unlock expiry and central sync permission and integrity checks are missing. [Route index](../../backend/src/router/index.ts) · [Frontend session code](../../frontend/src/lib/session.ts).

- [ ] Confirm offline expiry and staff-owned-device policy. Use protected local storage, personal codes, screen lock, revocable approval and safe switching.
- [ ] Validate central scope, permission, content, order and duplicate references. Hold legitimate pending records for review on device or user suspension. Clear suspended device data on reconnect after pending records are handled.

**Traceability** — `J-3`, `J-5`, `J-7`, `J-10`, `J-11`, `J-12`, `W-00`, `W-01`, `W-02`, `W-03`, `W-04`, `W-05`, `E2E-1`, `E2E-2`, `E2E-3`, `E2E-4`, `E2E-5`, `E2E-6`, `E2E-7`. **Backlog** — `OFF-01`, `OFF-02`, `OFF-03`, `OFF-04`. **PRD checks** — F-24–F-26 · AC-39–AC-42, AC-45–AC-48.

## M16 Cash session and day close

**Flow** — Authorized Staff records blind count → approved close syncs → permitted Owner reviews.

**Current implementation** — Pending. There is no cash close action or enforcement of blind counting. [Route index](../../backend/src/router/index.ts).

- [ ] Hide the expected cash figure from Staff lacking revenue visibility in UI, API responses and local snapshots.
- [ ] Protect cash record provenance and integrity. Alert on suspicious gaps or repeated mismatches with minimal disclosure.

**Traceability** — `J-12`, `W-00`, `W-05`, `E2E-1`, `E2E-6`. **Backlog** — `OFF-05`. **PRD checks** — F-27 · AC-44.

## Cross-module pending work

- [ ] Treat declared RLS as schema evidence. Verify effective role grants and table access in an approved PostgreSQL test environment. Server-side authorization for the Supabase database connection remains a release dependency.
- [ ] Before pilot, verify tenant isolation across records, reports, files, imports and exports. Review protection in transit, at rest, on devices and in recovery copies, and confirm audit and duplicate controls.
- [ ] Before launch, verify proposed second-step controls and rate limits, incident drill, backup restore and recovery retention. Record security review evidence and resolve open approval items in the security companion.
- [ ] After launch, plan fraud monitoring and periodic access reviews. Include abuse and privacy regression checks in `QA-01` and operational evidence in `NFR-01`.
