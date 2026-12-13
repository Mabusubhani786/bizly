# Bizly Task Tracker: Pending Flow

See the [current implementation plan](./modules/IMPLEMENTATION_PLAN.md) for the latest code baseline, pending APIs, and workflow acceptance checks.

> Audit date: 2026-12-11 · `c4f4c3f`
> Sources: `PRD/Bizly_Product_Requirements_Specification_v3.md`, `PRD/Bizly_Architecture_and_E2E_Flow.md`, `backend/src`, `frontend/src`.
> [Completed work](./TASK_COMPLETED.md) · [E2E evidence and findings](./E2E_REVIEW.md) · [Module execution plan](./EXECUTION_PLAN.md)

## Super Admin update · 2026-12-12

PLAT-01 and PLAT-02 now have local implementation and verification for the Super Admin release. The platform workspace covers Overview, Vendors, and Plans, including provisioning, activation, manual subscription payments, expiry enforcement, lifecycle changes, and scheduled purge. The API, captured SMTP, and browser were exercised against disposable PostgreSQL. Location management and device onboarding are tracked in their vendor modules. Hosted migration, SMTP, and backup retention verification remain open. [Implementation and checks](./superpowers/plans/2026-12-12-super-admin-platform.md)

## How this file is maintained

1. Work top to bottom: a task is ready only when every `Depends on` task is done.
2. Tick sub-steps as they land. Do not mark the task done until its "Done when" line is true.
3. When a task completes, move its rows to `TASK_COMPLETED.md` and update both score tables.
4. New scope gets a new ID. Never silently widen an existing task.
5. Refs are PRD IDs: `F-xx` feature, `FR-xxx` functional requirement, `NFR-xxx`, `RULE-xx`, `AC-xx`, `E2E-x`.

## Score snapshot

Same counts as `TASK_COMPLETED.md`:

| Item | Total | ✅ | 🟡 | ⬜ | ⏸ |
|---|---:|---:|---:|---:|---:|
| Features | 28 | 0 | 15 | 12 | 1 |
| MVP features | 27 | 0 | 15 | 12 | 0 |
| Functional requirements | 85 | 5 | 20 | 60 | 0 |
| Non-functional requirements | 23 | 0 | 4 | 19 | 0 |
| Business rules | 29 | 2 | 8 | 19 | 0 |
| Acceptance criteria | 48 | 0 fully verified | 0 | 48 | 0 |
| Architecture parts | 10 | 0 | 3 | 7 | 0 |
| E2E flows | 7 | 0 | 5 | 2 | 0 |

---

## 1. Blocking findings (read before picking a task)

| # | Severity | Finding | Evidence | Task |
|---|---|---|---|---|
| B-1 | Critical | The code is single-business, not multi-vendor. There is one `business` document with fixed `_id: "business"`; `customer`, `plan`, `role`, `location`, `payment`, `cancellation` and `return` collections were deliberately removed. The PRD requires many vendors, plans, tenant lifecycle and strict isolation. | `backend/src/schemas/business.schema.ts`, `schemas/index.ts` comments, `db/drop-legacy.ts` | `BLOCK-01` |
| B-2 | Critical | No authorization. `requireAuth` verifies the JWT only. No route checks role, permission, tenant, location, discount limit, or revenue visibility. `roleCan()` is defined and never called. Any signed-in user can create users, edit business settings and read the audit log. | `helper/auth.guard.ts`, `modules/role.definitions.ts`, `router/index.ts` | `FOUND-01` |
| B-3 | Critical | No offline layer. No device store, waiting queue, sync intake, processor, device approval, or reconciliation. The PRD's highest-risk MVP scope is absent. | `frontend/src`, `backend/src` | `OFF-01`..`OFF-05` |
| B-4 | High | Notification and audit collections have read APIs but no writers. No low-stock alert or audit event can ever be created. | `controllers/notification.controller.ts`, `controllers/audit-event.controller.ts` | `FOUND-02`, `FOUND-03` |
| B-5 | High | The frontend tenant sign-in route calls `/customers/validate` and `/customers/:code`, which no longer exist in the backend. That page cannot resolve a tenant. | `frontend/src/lib/api.ts`, `hooks/use-customer.ts`, `routes/__authLayout/$customer_code/sign-in.tsx` | `FE-02` |
| B-6 | High | There is no location create/update endpoint. `business` update explicitly excludes `locations` and `payment_methods`, so a new vendor cannot create the first location its orders require. | `controllers/business.controller.ts` | `FOUND-05` |
| B-7 | High | The confirm engine never writes per-line `discount_minor`, `tax_minor` or `total_minor`. Return refunds read `line.total_minor`, so a return can compute a zero or client-controlled refund. | `helper/order-engine.ts`, `schemas/order.schema.ts` | `SELL-04` |
| B-8 | High | `Product.stock` is writable through the generic product update, bypassing the stock ledger. | `controllers/product.controller.ts`, `helper/rest.controller.ts` | `SELL-05` |
| B-9 | High | Generic order mutations have no draft-state guard. The delete fallback removes order history outside the transaction engine. | `controllers/order.controller.ts`, `helper/order-engine.ts` | `SELL-03` |
| B-10 | Critical | MongoDB Atlas credentials are tracked. Rotation status is unknown. | Review evidence in [E2E review](./E2E_REVIEW.md#findings) | `SEC-01` |
| B-11 | High | Unpaid cancellation sets refund due. Returns accept Confirmed orders and have no return window check. | `helper/order-engine.ts` | `SELL-06` |
| B-12 | High | Frontend TypeScript fails and lint reports two errors. | [Verification](./E2E_REVIEW.md#verification-record) | `FE-03` |
| B-13 | Medium | Sign-in advertises username, but only email works. The account footer displays “User” for the seeded Owner. | `components/auth/sign-in-form.tsx`, `routes/__mainLayout.tsx`, `controllers/jwt_user.controller.ts` | `FE-03` |
| B-14 | Medium | Refresh can call back into session recovery and has no single-flight guard. | `frontend/src/lib/api.ts` | `FE-03` |
| B-15 | High | Bootstrap permits a built-in password and normal sign-in does not enforce the stored first-use rotation flag. | `db/post-install.ts`, `controllers/jwt_user.controller.ts` | `SEC-01`, `FOUND-04` |

---

## 2. Feature matrix (F-01..F-28)

| Feature | Name | Status | FR coverage | Task |
|---|---|---|---|---|
| F-01 | Vendor Account Provisioning | ⬜ | FR-001..003 ⬜ | PLAT-01 |
| F-02 | Subscription Plan Management | ⬜ | FR-004..006, 059, 060 ⬜ | PLAT-01 |
| F-03 | Vendor Suspension, Soft Delete & Restore | ⬜ | FR-007..010 ⬜; FR-058 🟡 | PLAT-01 |
| F-04 | Platform Health Dashboard | 🟡 | FR-011 ⬜ | PLAT-02 |
| F-05 | Authentication & Session Management | 🟡 | FR-012 🟡; FR-013..015 ⬜ | FOUND-04 |
| F-06 | Vendor Profile & Business Settings | 🟡 | FR-016, 017 🟡 | FOUND-05 |
| F-07 | Staff Management & Permissions | 🟡 | FR-019 ✅; FR-018, 021 🟡; FR-020 ⬜ | FOUND-06 |
| F-08 | Category Management | 🟡 | FR-022 🟡 | FOUND-01 |
| F-09 | Product Management | 🟡 | FR-024 ✅; FR-023 🟡; FR-025 ⬜ | SELL-01 |
| F-10 | Special Menus | 🟡 | FR-026 🟡; FR-027 ⬜ | SELL-07 |
| F-11 | Discount, Tax & Charge Configuration | 🟡 | FR-028, 030 🟡; FR-029 ⬜ | SELL-04 |
| F-12 | Order Creation | 🟡 | FR-031, 036 ✅; FR-034, 035 🟡; FR-032, 033, 037 ⬜ | SELL-01 |
| F-13 | Order Lifecycle & Editing | 🟡 | FR-038..040 ⬜ | SELL-03 |
| F-14 | Payment Recording | 🟡 | Cash, UPI and Card recorded by backend. Checkout integration pending. | SELL-02 |
| F-15 | Inventory Tracking | 🟡 | FR-043, 044, 046 🟡; FR-045 ⬜ | SELL-05 |
| F-16 | Order Cancellation | 🟡 | FR-047, 048 🟡 | SELL-06 |
| F-17 | Returns | 🟡 | FR-050, 051 🟡; FR-049 ⬜ | SELL-06 |
| F-18 | Financial Analytics | ⬜ | FR-052..055 ⬜ | INS-01 |
| F-19 | Notifications | 🟡 | FR-056 ⬜ | FOUND-03 |
| F-20 | Audit Log | 🟡 | FR-057 ⬜; FR-058 🟡 | FOUND-02 |
| F-21 | Differentiators (Phase 2) | ⏸ | Not MVP | none |
| F-22 | Bulk Data Import | ⬜ | FR-061..067 ⬜ | MOVE-01 |
| F-23 | QR Codes & Bill Retrieval | ⬜ | FR-068..074 ⬜ | MOVE-02 |
| F-24 | Offline Working & Upload Queue | ⬜ | FR-075..078, 084, 085 ⬜ | OFF-01, OFF-02 |
| F-25 | Device Approval & Offline Sign-in | ⬜ | FR-079 ⬜ | OFF-03 |
| F-26 | Multi-Device Reconciliation & Exceptions | ⬜ | FR-080, 081 ⬜ | OFF-04 |
| F-27 | Cash Session & Day Close | ⬜ | FR-082 ⬜ | OFF-05 |
| F-28 | Vendor Type Templates | ⬜ | FR-083 ⬜ | OFF-06 |

---

## 3. Functional requirement gaps

### 3.1 Partial requirements: finish these first

| FR | Feature | What exists | What is missing | Task |
|---|---|---|---|---|
| FR-012 | F-05 | Credentials, JWT session, refresh, revoke, active-user check at sign-in | Tenant scope in the session (no tenant exists); deactivated/suspended user refused on every request, not only sign-in; idle timeout | FOUND-04 |
| FR-016 | F-06 | Profile, timezone, currency, receipt text, negative-stock policy, week start, return window | Location CRUD, Owner-only guard, plan limits and setup wizard gate | FOUND-05 |
| FR-017 | F-06 | Order requires a location ref, and the seed creates one default location | Resolve active location and enforce the setup gate | FOUND-05 |
| FR-018 | F-07 | Staff records can store role, grants, discount limit and assigned locations | Owner-only provisioning and validated location assignments | FOUND-06 |
| FR-021 | F-07 | Status can change and order actor snapshots are stored | Owner-only management and immediate enforcement for active sessions | FOUND-06 |
| FR-022 | F-08 | Category CRUD, sort order, deactivation and soft deletion paths | Owner authorization and per-tenant uniqueness | FOUND-01 |
| FR-023 | F-09 | Product CRUD, soft delete and no configured count cap | Owner authorization and remaining field/reference validation | FOUND-01, SELL-01 |
| FR-028 | F-11 | Discount, tax and charge configuration fields and CRUD | Owner authorization and authoritative applicability validation | FOUND-01, SELL-04 |
| FR-030 | F-11 | Editing rule config does not directly update stored order totals | Full server-owned snapshots and lifecycle protection | SELL-03, SELL-04 |
| FR-026 | F-10 | Menu CRUD, items, optional menu price, active flag | Schedule, order-type applicability, menu price actually applied at order entry | SELL-07 |
| FR-034 | F-12 | Confirm assigns number, bill code, totals snapshot, stock movements, idempotency | Works only while online; no device-first save; no bill output | SELL-01 |
| FR-035 | F-12 | Same-key serial confirmation returned the same record in the API smoke | Device references, concurrent retries and key-to-content binding | SELL-01, OFF-02 |
| FR-043 | F-15 | Track flag, stock, threshold on product | Opening-stock ledger entry; adjustment endpoint with reason | SELL-05 |
| FR-044 | F-15 | Ledger rows on confirm, cancel, return | Device field; manual adjustments; product update cannot bypass ledger | SELL-05 |
| FR-046 | F-15 | Guarded decrement always blocks negative stock | Business block/warn/allow policy is ignored; post-reconciliation exceptions absent | SELL-05 |
| FR-047 | F-16 | Cancel with reason, restock of unreturned units, refund flag | Restock vs waste choice; permission check; refund settlement; audit; Owner notification | SELL-06 |
| FR-048 | F-16 | `refund_pending` and refund amount set | Mark-refund-settled endpoint and daily reminder | SELL-06 |
| FR-050 | F-17 | Proportional refund from line totals | Per-line totals are not written by the engine (B-7); Owner-only adjustment; settled state | SELL-04, SELL-06 |
| FR-051 | F-17 | Dedicated return endpoint rejected a quantity above the remaining amount in the smoke | Protect order data through all write entry points and exercise concurrent returns | SELL-03, SELL-06 |
| FR-058 | F-03/F-20 | Soft delete on category, product, menu; no DELETE route for users; immutable ledger/audit | No tenant purge path; no hard-delete policy end to end | PLAT-01 |

### 3.2 Not started: grouped by feature

Every FR below is ⬜. Groups are owned by the task in the last column.

| Feature | FRs | Scope | Task |
|---|---|---|---|
| F-01 | FR-001, FR-002, FR-003 | Vendor creation, 72 h activation link, resend, unique Owner email | PLAT-01 |
| F-02 | FR-004, FR-005, FR-006, FR-059, FR-060 | Plan CRUD, assignment, manual payment record, downgrade block, limit enforcement, expiry read-only | PLAT-01 |
| F-03 | FR-007, FR-008, FR-009, FR-010 | Suspend, soft delete, restore, daily purge job, audited reasons | PLAT-01 |
| F-04 | FR-011 | Health dashboard: vendor counts, plans, uptime, errors, latency, jobs, no business content | PLAT-02 |
| F-05 | FR-013, FR-014, FR-015 | Password reset (60 min), 5-failure lock (15 min), role/tenant check on every action | FOUND-04, FOUND-01 |
| F-07 | FR-020 | Permission change effective on next request | FOUND-06 |
| F-09 | FR-025 | Unavailable / out-of-stock product cannot be added to an order | SELL-01 |
| F-10 | FR-027 | Menu with zero products cannot be activated | SELL-07 |
| F-11 | FR-029 | Charges auto-apply by order type | SELL-04 |
| F-12 | FR-032, FR-033, FR-037 | Live totals, discount-limit rejection, printable/PDF bill | SELL-01, SELL-04 |
| F-13 | FR-038, FR-039, FR-040 | Logged transitions, edit with delta stock and audit, completed is immutable | SELL-03 |
| F-14 | FR-041 | Connect checkout to manual Cash, UPI and Card recording | SELL-02 |
| F-15 | FR-045 | Low-stock notification once per crossing | SELL-05 |
| F-17 | FR-049 | Returns only from completed orders inside the window | SELL-06 |
| F-18 | FR-052, FR-053, FR-054, FR-055 | Five periods, location filter, all metrics, revenue visibility, Owner-only staff view | INS-01 |
| F-19 | FR-056 | All notification events in PRD §16, in-app and email | FOUND-03 |
| F-20 | FR-057 | Audit writes for PRD §8 events; filter by date, user, event | FOUND-02 |
| F-22 | FR-061..FR-067 | CSV/XLSX import, per-row report, upsert, never delete, exact money, whole-file rejection, tenant scope | MOVE-01 |
| F-23 | FR-068..FR-074 | Bill QR (code only), bill retrieval, menu publish, allow-listed public payload, read-only, revoke, no data in QR | MOVE-02 |
| F-24 | FR-075, FR-076, FR-077, FR-078, FR-084, FR-085 | Offline sale/refund/stock/day close, device-first save, auto upload, idempotent references, immediate online send, mode indicator | OFF-01, OFF-02 |
| F-25 | FR-079 | Device approve/suspend/retire, offline unlock | OFF-03 |
| F-26 | FR-080, FR-081 | Order-independent stock result, exception types and review | OFF-04 |
| F-27 | FR-082 | Opening float, cash in/out, closing count, difference note | OFF-05 |
| F-28 | FR-083 | Vendor-type templates that only pre-fill | OFF-06 |

---

## 4. Non-functional requirements

| NFR | Status | Gap | Task |
|---|---|---|---|
| NFR-PERF-1 (0.3 s item/totals) | ⬜ | No benchmark | QA-01 |
| NFR-PERF-2 (1 s p95 confirm) | ⬜ | No benchmark | QA-01 |
| NFR-PERF-3 (3 s analytics) | ⬜ | Analytics absent | INS-01, QA-01 |
| NFR-SCAL-1 (1,000 vendors / 50 orders per s) | ⬜ | Single-business design; no load test. Architecture companion targets 2,000 sales/s, so the PRD number must be updated. | BLOCK-01, QA-01 |
| NFR-AVL-1 (99.9 %) | ⬜ | No deployment or monitoring | NFR-01 |
| NFR-REL-1 (order + stock all or nothing) | 🟡 | Transactions on confirm/cancel/return; no test proving it | QA-01 |
| NFR-SEC-1 (tenant isolation) | ⬜ | No tenants; no isolation test | BLOCK-01, FOUND-01 |
| NFR-SEC-2 (protect data, passwords, attempts) | 🟡 | bcrypt and JWT; no lockout, no transport/storage policy, no device protection | FOUND-04, NFR-01 |
| NFR-SEC-3 (platform staff privacy) | ⬜ | No role enforcement | FOUND-01 |
| NFR-SEC-4 (public menu allow-list) | ⬜ | Public menu absent | MOVE-02 |
| NFR-PRIV-1 (customer data minimized) | 🟡 | Optional fields; no purge | PLAT-01 |
| NFR-ACC-1 (accessibility) | ⬜ | No audit | FE-01 |
| NFR-USE-1 (6 taps) | ⬜ | No order UI | FE-01 |
| NFR-MNT-1 (vendor-configurable rules) | 🟡 | Pricing rules and settings are configurable; no UI | SELL-04, FE-01 |
| NFR-OBS-1 (monitoring and alerts) | ⬜ | Only a `/health` probe | PLAT-02, NFR-01 |
| NFR-OFF-1 (7 days / 2,000 sales offline) | ⬜ | No offline layer | OFF-01 |
| NFR-OFF-2 (no loss or duplication) | ⬜ | No offline layer | OFF-02 |
| NFR-OFF-3 (upload in 5 min) | ⬜ | No offline layer | OFF-02 |
| NFR-OFF-4 (device privacy) | ⬜ | No device layer | OFF-03 |
| NFR-OFF-5 (online record within 10 s) | ⬜ | No sync metric | OFF-02 |
| NFR-BKP-1 (daily copy, 4 h restore) | ⬜ | No backup or restore procedure | NFR-01 |
| NFR-RET-1 (30-day retention then purge) | ⬜ | No tenant lifecycle | PLAT-01 |
| NFR-COMP-1 (data-protection law) | ⬜ | Launch region open (OQ-10) | BLOCK-01 |

---

## 5. Acceptance criteria

No complete acceptance scenario was recorded in this audit. Local smoke covers parts of AC-07, AC-09, AC-19, AC-22–24 and AC-26. See the [flow review](./E2E_REVIEW.md#verification-record) for exact data and results.

| AC range | Feature area | Status | Verifying task |
|---|---|---|---|
| AC-01..06 | Vendor provisioning, plans, suspension, health | ⬜ | PLAT-01, PLAT-02 |
| AC-07..11 | Auth, suspended tenant, setup wizard, staff limits | ⬜ | FOUND-04, FOUND-05, FOUND-06 |
| AC-12..16 | Categories, unlimited products, menus, charges, snapshots | ⬜ | SELL-04, SELL-07 |
| AC-17..21 | Order type, totals, discount limit, immutable completed, payment change | ⬜ | SELL-01..SELL-04 |
| AC-22..26 | Stock ledger, oversell guard, cancel refund, return proportion and cap | ⬜ | SELL-05, SELL-06 |
| AC-27..29 | Five periods, revenue visibility, dine-in vs take-away | ⬜ | INS-01 |
| AC-30..31 | Low-stock notification, audit before/after | ⬜ | FOUND-02, FOUND-03 |
| AC-32..35 | Import success, per-row failure, upsert, whole-file rejection | ⬜ | MOVE-01 |
| AC-36..38 | Bill QR, public menu, no data leak, revoked link | ⬜ | MOVE-02 |
| AC-39..48 | Offline trading, reconnection, reconciliation, blind close, device suspension, 10 s online | ⬜ | OFF-01..OFF-05, QA-01 |

---

## 6. Architecture and E2E flow gaps

### 6.1 Architecture parts

| Part | Status | Gap | Task |
|---|---|---|---|
| Device records | ⬜ | No local database on the device | OFF-01 |
| Waiting list | ⬜ | No upload queue | OFF-01 |
| Sync agent | ⬜ | No sync client | OFF-02 |
| Front door | 🟡 | JWT auth exists; no rate limiting, no vendor/device check, no public-menu cache | FOUND-01, OFF-02, MOVE-02 |
| Sync intake | ⬜ | No intake endpoint | OFF-02 |
| Durable queue | ⬜ | No queue | OFF-02 |
| Record processor | 🟡 | Order engine applies records, but only from direct online calls; no queue, no dedupe store | OFF-02 |
| Stock ledger | 🟡 | Ledger and guarded stock exist; no reconciliation or exceptions | OFF-04 |
| Analytics builder | ⬜ | No summaries | INS-01 |
| Jobs (import, purge, reminders) | ⬜ | No scheduler | PLAT-01, MOVE-01 |

### 6.2 E2E flows

| Flow | Status | Gap | Task |
|---|---|---|---|
| E2E-1 Overall journey | 🟡 | Sign-in, catalog and selling core exist; staff, device approval and reports do not | PLAT-01, FOUND-06 |
| E2E-2 Sign-in and device setup | 🟡 | Online browser sign-in, reload and logout verified. No device approval, Ready state or offline unlock. | FOUND-04, OFF-03 |
| E2E-3 Sale and sync | 🟡 | Online confirm and same-key replay verified locally. Device-first save, waiting queue and processor are absent. | OFF-01, OFF-02 |
| E2E-4 Cancel and return | 🟡 | Cancel/return API exists; permission, refund rules and exception review do not | SELL-06 |
| E2E-5 Stock and reconciliation | 🟡 | Ledger exists; repeat-reference handling, exceptions and Owner review do not | OFF-04 |
| E2E-6 Day close and reports | ⬜ | No cash session, no analytics | OFF-05, INS-01 |
| E2E-7 Suspension and deletion | ⬜ | No tenant lifecycle | PLAT-01 |

---

## 7. Task backlog

Status marks: ⬜ not started, 🟡 in progress.

### Phase 0: Decisions and foundations (blocking)

#### SEC-01 ⬜ Rotate committed credentials and secure bootstrap

- **Refs:** B-10, B-15, F-05, NFR-SEC-2
- **Depends on:** access to the database credential owner. Start independently of `BLOCK-01`.
- **Scope:** Rotate or revoke the committed credential and verify dependent services. Remove the tracked copy and assess Git exposure. Require external bootstrap credentials and first-use rotation.
- **Done when:** the owner confirms retirement of the old credential, services use the managed replacement and bootstrap cannot enter the app with an unchanged temporary password.


#### BLOCK-01 ⬜ Tenant architecture and open PRD requirements

- **Refs:** PRD §1, §14; Architecture §5, §8; NFR-SEC-1, NFR-SEC-3, RULE-01, RULE-14
- **Depends on:** none
- **Current state:** The [technology stack](./TECH_STACK.md) records the database-per-vendor decision. Provisioning and verified vendor connections exist. Live route integration and isolation verification are tracked in `FOUND-01`.
- **Scope:**
  - [x] Document the `bizly` platform database, database-per-vendor isolation and the initial single-cluster deployment.
  - [ ] Update the PRD's NFR-SCAL-1 to match the Architecture companion (it says the v3 spec must be updated).
  - [ ] Resolve OQ-18 (offline-first approval), OQ-07 (stock per location), OQ-20 (oversell policy), OQ-21 (offline days).
- **Done when:** the tenancy decision is recorded and the open PRD requirements above are resolved.

#### FOUND-01 ⬜ Authorization and tenant scoping on every route

- **Refs:** F-05, FR-015; PRD §14 permission matrix; RULE-01, RULE-14; NFR-SEC-1, NFR-SEC-3; AC-06, AC-11, AC-28
- **Depends on:** BLOCK-01
- **Why:** Authentication without authorization lets any user do any action. This is the highest-severity code finding.
- **Scope:**
  - [ ] Add a guard that resolves role + permissions + tenant from the session on each request.
  - [ ] Enforce `roleCan()` per route (Super Admin never reaches business routes; Staff only granted actions; Owner within own tenant).
  - [ ] Scope every query by tenant (and location where required). Another tenant's id returns 404, not 403.
  - [ ] Hide/refuse Owner-only actions: staff edits, pricing rules, business settings, audit log, publish/regenerate menu.
  - [ ] Enforce discount limit (RULE-04) and revenue visibility (RULE-11) in the order/analytics paths.
  - [ ] Add isolation tests: two vendors, cross-tenant read/write attempts on every collection.
  - [ ] Remove or gate the legacy JWT alias routes and public role listing if they leak more than labels.
- **Done when:** a Staff token cannot perform an Owner action, a Super Admin token cannot read business data, and a cross-tenant request returns not found.

#### FOUND-02 ⬜ Audit writer and query

- **Refs:** F-20, FR-057; RULE-15..17 audit; AC-31; PRD §8 audit events
- **Depends on:** FOUND-01
- **Why:** The schema and read API exist, but nothing ever writes an audit event.
- **Scope:**
  - [ ] One audit service used by auth, staff/permission changes, discount overrides, price changes, order edit/cancel/return, stock adjustment, account status changes.
  - [ ] Record actor, action, entity, before/after safe projection, timestamp, IP.
  - [ ] Never write credentials or full request bodies.
  - [ ] Filters: date, user, event type. Owner sees own tenant only; Super Admin sees platform events with no business content.
  - [ ] Test: a discount override and a price change each produce exactly one event with before/after.
- **Done when:** AC-31 passes and the audit trail covers every event listed in F-20.

#### FOUND-03 ⬜ Notification engine (in-app + email)

- **Refs:** F-19, FR-056; PRD §16; AC-30
- **Depends on:** FOUND-01
- **Why:** Notifications have a read API only.
- **Scope:**
  - [ ] Event producers: low stock, out of stock, order cancelled by staff, refund due, plan expiry, account status, purge warning, platform alerts, waiting/failed records, stock shortage/refund conflict.
  - [ ] In-app delivery with per-recipient read state.
  - [ ] Email adapter with retry ×3 and manual resend; a failed email never blocks the business action.
  - [ ] Once-per-crossing rule for low stock.
  - [ ] Daily reminder for unresolved refund-due.
- **Done when:** confirming an order that crosses a threshold creates exactly one low-stock notification for the Owner, and a failed email is retried without losing the order.

#### FOUND-04 ⬜ Complete authentication lifecycle

- **Refs:** F-05, FR-012..015; AC-07, AC-08
- **Depends on:** BLOCK-01, FOUND-01
- **Why:** Sign-in/refresh/revoke work. Invite, reset, lockout and per-request status checks do not.
- **Scope:**
  - [ ] Owner creation/invite and staff invite using `one_time_token` (hashed, single use, 72 h).
  - [ ] Password reset link, single use, 60 min.
  - [ ] 5 failed logins → 15-minute lock; reset the counter on success.
  - [ ] Refuse suspended/pending-deletion tenant and deactivated user on every request, not only sign-in.
  - [ ] Enforce `must_change_password` before other screens.
  - [ ] Idle timeout per decision (PRD assumes 30 min) without discarding offline records.
  - [ ] No password hash ever leaves the server.
- **Done when:** AC-07 and AC-08 pass, and a deactivated user's existing token stops working on the next request.

#### FOUND-05 ⬜ Business and location settings + setup gate

- **Refs:** F-06, FR-016, FR-017; AC-09
- **Depends on:** BLOCK-01, FOUND-01
- **Why:** The seed has a default location, while order creation does not validate active location or setup status. Generic profile updates expose embedded settings without explicit operations.
- **Scope:**
  - [ ] Location CRUD (embedded in business), default location, active/deactivate with open-order guard.
  - [ ] Setup wizard state; block order creation until one location and one product exist.
  - [ ] Currency/tax changes never rewrite existing orders (snapshot already exists).
  - [ ] Owner-only guard and plan limit check on locations.
- **Done when:** AC-09 passes and a fresh install can go from zero to a first order through the API.

#### FOUND-06 ⬜ Staff invite, permission enforcement and limits

- **Refs:** F-07, FR-018..021; AC-10, AC-11
- **Depends on:** FOUND-01, FOUND-04
- **Why:** Fields exist, but no invite and no enforcement.
- **Scope:**
  - [ ] Invite staff, resend invite, reset password, deactivate/reactivate.
  - [ ] Effective on next request.
  - [ ] Staff cannot edit own permissions.
  - [ ] Defaults 0 % discount and revenue off on creation.
  - [ ] Plan staff limit enforced.
  - [ ] Historic order attribution preserved.
- **Done when:** AC-10 and AC-11 pass.

### Phase 1: Core selling correctness

#### SELL-01 ⬜ Order draft correctness, live totals, availability, discount limit, bill

- **Refs:** F-12, FR-025, FR-032, FR-033, FR-034, FR-037; AC-17, AC-18, AC-19
- **Depends on:** FOUND-01, FOUND-05, FOUND-06, SELL-04
- **Scope:**
  - [ ] Calculate and return totals on every draft change (shared with SELL-04).
  - [ ] Reject unavailable / out-of-stock items per policy.
  - [ ] Reject discount above the actor's limit; show the limit.
  - [ ] Snapshot rules and totals on confirm; keep idempotency.
  - [ ] Bill render: print view, PDF, vendor details, order number, type, items, discounts, taxes, charges, total, payment status.
  - [ ] Hold/resume draft; duplicate confirm produces one order.
- **Done when:** AC-17, AC-18 and AC-19 pass.

#### SELL-02 ⬜ Manual settlement status

- **Refs:** F-14, FR-041, FR-042; AC-21
- **Depends on:** SELL-01
- **Scope:**
  - [x] Record Cash, UPI or Card and mark the order Paid through the REST route or device settlement workflow.
  - [ ] Wire the three fixed choices into checkout and display the recorded payment on the receipt.
- **Done when:** the receipt shows the recorded status and checkout follows the [revised payment scope](./TECH_STACK.md#payment-scope).

#### SELL-03 ⬜ Order lifecycle, completion, immutability, edit delta, audit

- **Refs:** F-13, FR-038..040; AC-20
- **Depends on:** SELL-01, FOUND-02
- **Scope:**
  - [ ] Explicit transition endpoint for complete (and optional preparing/ready if enabled).
  - [ ] Reject generic updates that skip the state machine; confirmed/completed content changes only through the engine.
  - [ ] Edit a non-completed order: recompute totals, adjust stock by delta, write audit.
  - [ ] Completed order immutable except return.
  - [ ] Every transition logged with actor and time.
- **Done when:** AC-20 passes and a direct PUT cannot mutate a confirmed order.

#### SELL-04 ⬜ Totals engine correctness: targets, order types, proportional allocation, line totals

- **Refs:** F-11, FR-028, FR-029, FR-032; RULE-03, RULE-04, RULE-05, RULE-26; AC-15, AC-16, AC-18
- **Depends on:** FOUND-01
- **Why:** The engine applies every rule to the whole order. It ignores `targets`, `applies_to` and `order_types`. It never writes per-line totals, which breaks returns.
- **Scope:**
  - [ ] Match tax targets to product/category; match discounts to scope.
  - [ ] Filter charges by order type.
  - [ ] Allocate order-level discount across lines proportionally before tax; store per-line discount, tax and total.
  - [ ] Keep integer minor units and basis points; rounding remainder stored.
  - [ ] Golden tests for AC-18, inclusive tax, mixed tax rates, partial returns.
- **Done when:** AC-15, AC-16 and AC-18 pass, and a return of a discounted, taxed line refunds the correct proportional amount.

#### SELL-05 ⬜ Inventory adjustments, low stock, policy, exceptions

- **Refs:** F-15, FR-043..046; AC-22, AC-23, AC-30
- **Depends on:** SELL-04, FOUND-03
- **Scope:**
  - [ ] Adjustment endpoint (purchase, wastage, correction) that writes ledger entries, never edits stock.
  - [ ] Block product stock writes that bypass the ledger.
  - [ ] Block/warn/allow policy read at confirm.
  - [ ] Low-stock and out-of-stock notifications once per crossing.
  - [ ] Post-reconciliation shortage exception.
- **Done when:** AC-22, AC-23 and AC-30 pass.

#### SELL-06 ⬜ Cancellation and return completion

- **Refs:** F-16, F-17, FR-047..051; AC-24, AC-25, AC-26
- **Depends on:** SELL-03, SELL-04, FOUND-02, FOUND-03
- **Scope:**
  - [ ] Restock vs waste choice on cancel.
  - [ ] Cancel excludes order from revenue and notifies the Owner when staff did it.
  - [ ] Refund-due flag plus settle endpoint and reminder.
  - [ ] Return only from completed orders, inside the configured window.
  - [ ] Refund proportional to paid amount; Owner-only adjustment.
  - [ ] Mark refund settled.
- **Done when:** AC-24, AC-25 and AC-26 pass.

#### SELL-07 ⬜ Special menus at order entry

- **Refs:** F-10, FR-026, FR-027; AC-14
- **Depends on:** SELL-01
- **Scope:**
  - [ ] Activation requires at least one product.
  - [ ] Menu price overrides only inside the menu.
  - [ ] Schedule and order-type applicability.
  - [ ] Inactive/out-of-schedule menus hidden; deactivated products hidden inside menus.
- **Done when:** AC-14 passes.

### Phase 2: Offline-first (highest risk; build early per PRD §18)

#### OFF-01 ⬜ Device records and waiting list

- **Refs:** F-24, FR-075, FR-076, FR-085; RULE-28; NFR-OFF-1, NFR-OFF-2; AC-39
- **Depends on:** SELL-01..SELL-06
- **Scope:**
  - [ ] Local store on the device (IndexedDB or equivalent) for sales, drafts, payments, cancellations, returns, stock movements, day close.
  - [ ] Save locally before any send; atomic local write of order + stock movement.
  - [ ] Queue states: waiting, sending, confirmed, needs attention; staff cannot delete.
  - [ ] Mode indicator and waiting count.
  - [ ] Sign-out/device retirement warns while records wait.
- **Done when:** a full day of sales with no connection loses nothing on restart.

#### OFF-02 ⬜ Sync intake, durable queue, processor, idempotent references

- **Refs:** F-24, FR-077, FR-078, FR-084, FR-085; RULE-19..22, RULE-29; NFR-OFF-2, NFR-OFF-3, NFR-OFF-5; AC-40, AC-46, AC-47, AC-48
- **Depends on:** OFF-01, FOUND-01
- **Scope:**
  - [ ] Intake endpoint: validate format and permission, persist safely, return receipt.
  - [ ] Durable queue; processor applies in dependency order per vendor.
  - [ ] Unique reference per record; same reference + same content ignored; same reference + different content held for review.
  - [ ] Send immediately when online; retry with backoff; manual start.
  - [ ] Device retries until applied or flagged.
  - [ ] Backpressure and batch size limits.
- **Done when:** AC-40, AC-46, AC-47 and AC-48 pass under repeated disconnection and restart.

#### OFF-03 ⬜ Device approval and offline sign-in

- **Refs:** F-25, FR-079; RULE-24, RULE-25; AC-45
- **Depends on:** OFF-02, FOUND-04
- **Scope:**
  - [ ] Device lifecycle: pending, active, suspended, retired.
  - [ ] Owner approves; personal short code unlocks offline.
  - [ ] Every record carries user and device.
  - [ ] Shared-device quick switch.
  - [ ] Suspended device records held for review, not discarded.
- **Done when:** AC-45 passes.

#### OFF-04 ⬜ Reconciliation and exceptions

- **Refs:** F-26, FR-080, FR-081; RULE-20, RULE-21, RULE-23; AC-41, AC-42, AC-43
- **Depends on:** OFF-02
- **Scope:**
  - [ ] Same final stock whatever order records arrive in.
  - [ ] Exception types: negative stock, over-refund, outdated price/tax, wrong device time, suspended user/account.
  - [ ] Owner accepts, counts, adjusts, records waste, resolves; resolution adds records, never rewrites.
  - [ ] Counts follow RULE-23.
- **Done when:** AC-41, AC-42 and AC-43 pass.

#### OFF-05 ⬜ Cash session and day close

- **Refs:** F-27, FR-082; RULE-27; AC-44
- **Depends on:** SELL-02, SELL-06
- **Scope:**
  - [ ] Opening float, cash in/out, counted cash, expected, difference note.
  - [ ] One open session per drawer.
  - [ ] Blind count for staff without revenue visibility.
  - [ ] Close allowed offline; Owner review after upload.
- **Done when:** AC-44 passes.

#### OFF-06 ⬜ Vendor type templates

- **Refs:** F-28, FR-083
- **Depends on:** FOUND-05
- **Scope:**
  - [ ] Templates pre-fill categories, units, taxes, charges, bill layout, stock policy.
  - [ ] Never overwrite Owner edits.
  - [ ] Services carry no stock.
- **Done when:** choosing a template and editing it keeps every edit.

### Phase 3: Platform administration

#### PLAT-01 ⬜ Vendor lifecycle, plans, suspension, restore, purge

- **Refs:** F-01, F-02, F-03, FR-001..010, FR-058..060; RULE-09, RULE-10, RULE-13; NFR-RET-1; AC-01..05
- **Depends on:** BLOCK-01, FOUND-01, FOUND-04, FOUND-03, FOUND-02
- **Scope:**
  - [ ] Create vendor + Owner, Pending, activation email, resend, 72 h expiry, unique email.
  - [ ] Plan CRUD, assign, manual payment record, downgrade block, limit enforcement, expiry grace then read-only.
  - [ ] Suspend, soft delete with reason, restore within 30 days, daily purge, content-free purge record.
  - [ ] Super Admin sees account metadata only.
- **Done when:** AC-01..05 pass.

#### PLAT-02 ⬜ Platform health dashboard

- **Refs:** F-04, FR-011; AC-06; NFR-OBS-1
- **Depends on:** PLAT-01
- **Scope:**
  - [ ] Aggregate counts only: vendor statuses, plan spread, uptime, error rate, latency, job status, order count without amounts.
  - [ ] No vendor-identifiable business content.
  - [ ] A failed widget shows unavailable while others load.
- **Done when:** AC-06 passes.

### Phase 4: Insight, import and QR

#### INS-01 ⬜ Financial analytics, five periods

- **Refs:** F-18, FR-052..055; RULE-07, RULE-11; AC-27, AC-28, AC-29
- **Depends on:** SELL-03, SELL-06, FOUND-01
- **Scope:**
  - [ ] Exactly five periods in vendor timezone, location filter.
  - [ ] Metrics from F-18, reconciled to orders, returns and cancellations.
  - [ ] Returns in the return period; sales in the sale period.
  - [ ] Staff without revenue visibility get nothing by any route; sales-by-staff Owner only.
  - [ ] Show data freshness and devices with waiting records.
  - [ ] Prepared summaries if volume requires it (Architecture §5).
- **Done when:** AC-27, AC-28 and AC-29 pass.

#### MOVE-01 ⬜ Bulk CSV/XLSX import

- **Refs:** F-22, FR-061..067; RULE-15, RULE-16; AC-32..35
- **Depends on:** FOUND-01, SELL-05
- **Scope:**
  - [ ] CSV and XLSX, header row, size limit, `.xls` rejected.
  - [ ] Entities: category, product, menu, inventory with the PRD column contracts.
  - [ ] Per-row validation and report; a bad row never blocks good rows.
  - [ ] Upsert on natural key; never delete; stock columns become adjustments, never overwrite.
  - [ ] Whole-file rejection for unreadable/unsupported/missing columns.
  - [ ] Exact money values.
- **Done when:** AC-32, AC-33, AC-34 and AC-35 pass.

#### MOVE-02 ⬜ Bill QR and public read-only menu QR

- **Refs:** F-23, FR-068..074; RULE-17, RULE-18; AC-36, AC-37, AC-38
- **Depends on:** SELL-01, SELL-03, SELL-07
- **Scope:**
  - [ ] Bill QR contains only the bill code; authenticated retrieval; download.
  - [ ] Publish/unpublish/regenerate a hard-to-guess menu link.
  - [ ] Public response allow-list only: menu name/description, product name/description/price/image. No SKU, stock, cost, tenant, orders, revenue.
  - [ ] Read-only: no cart, checkout, ordering, account.
  - [ ] Revoked link → not found.
- **Done when:** AC-36, AC-37 and AC-38 pass.

### Frontend work across delivery phases

#### FE-03 ⬜ Restore frontend gates and align session UI

- **Refs:** B-12, B-13, B-14, F-05
- **Depends on:** none for build/lint and current account display. Coordinate session changes with `FOUND-04`.
- **Scope:** Restore the TypeScript and lint gates, align account name and email on the wire, align the sign-in label with supported identifiers, and unify refresh/logout recovery.
- **Done when:** production build and lint pass and sign-in, named account display, rotation, expired-session handling and logout are verified.


#### FE-01 ⬜ Build the 21-page workspace

- **Refs:** `proj_prd/Bizly_Pages_and_Menus_Final.md`; NFR-ACC-1, NFR-USE-1
- **Depends on:** the backend task for each page
- **Scope:**
  - [ ] Auth: sign-in, forgot/reset/activate, error pages, my account.
  - [ ] Setup wizard.
  - [ ] Orders: new/edit, list, detail tabs (summary, bill, history).
  - [ ] Catalog: products, categories, menus, menu editor.
  - [ ] Inventory: stock and ledger.
  - [ ] Settings: business, pricing, staff, audit.
  - [ ] Dashboard with five periods.
  - [ ] Admin: system overview, owner account.
  - [ ] Public menu.
  - [ ] Role-aware menu built from server data; direct URL without permission shows 403.
- **Done when:** every page in the page inventory is reachable for its role and every action calls a real endpoint.

#### FE-02 ⬜ Remove the stale customer-code sign-in flow

- **Refs:** B-5; F-05
- **Depends on:** FOUND-04
- **Scope:**
  - [ ] Remove `/customers/*` calls and `Customer` types, or replace them with the single-business equivalent.
  - [ ] Remove the `/{customer_code}/sign-in` route if there is no tenant code.
  - [ ] Keep one sign-in implementation.
- **Done when:** the application TypeScript check passes and no frontend code references a removed backend route.

### Phase 6: Quality and operations

#### QA-01 ⬜ PRD test suite

- **Refs:** all 48 ACs; NFR-PERF-1..3, NFR-SCAL-1, NFR-REL-1, NFR-SEC-1
- **Depends on:** each feature's task
- **Scope:**
  - [ ] Unit: totals golden cases, discount allocation, return proportion.
  - [ ] Integration: confirm/cancel/return transactions, idempotency, over-return.
  - [ ] Isolation: every collection, every role.
  - [ ] Offline: disconnect, restart, retry, duplicate references, reconciliation order.
  - [ ] Load: the agreed sales-per-second target.
  - [ ] Accessibility check of core screens.
- **Done when:** every AC row has an automated or documented manual result.

#### NFR-01 ⬜ Operations: deployment, monitoring, backup, retention, compliance

- **Refs:** NFR-AVL-1, NFR-SEC-2, NFR-OBS-1, NFR-BKP-1, NFR-RET-1, NFR-COMP-1
- **Depends on:** PLAT-01
- **Scope:**
  - [ ] Deployment and 99.9 % availability plan.
  - [ ] Alerting for notification, deletion and order-recording failures.
  - [ ] Daily backup, restore drill, 4 h target, 35-day copy expiry.
  - [ ] 30-day tenant retention and purge monitored.
  - [ ] Data-protection review for the launch region.
- **Done when:** a restore drill passes and alerts fire on a simulated failure.

---

## 8. Recommended execution flow

Follow the [module execution plan](./EXECUTION_PLAN.md) and use the [module worklists](./modules/README.md) for layer-specific flows and checklists. Start `SEC-01`, `BLOCK-01` and the frontend verification work in parallel. Deliver authorization, authoritative order writes and pricing, then prove the device-first sale and reconciliation slice early. Apply each module’s acceptance checks as its changes land.

## 9. Suggested commit policy while this tracker is active

One task per branch, one commit per ticked sub-step, and the tracker update in the same commit as the code. That keeps `TASK_COMPLETED.md` and `TASK_PENDING.md` honest without a separate bookkeeping pass.
