# Bizly partial implementation and verification plan

Baseline: [Bizly QA Inventory](../docs/Bizly-QA-Inventory.xlsx) at `5be9cbc`, [PRD v3](../PRD/Bizly_Product_Requirements_Specification_v3.md), and [E2E review](../docs/E2E_REVIEW.md). This plan tracks all **14 partial features, 26 partial functional requirements, 5 partial nonfunctional requirements, 10 partial business requirements, 8 partial business rules, 10 partially covered acceptance criteria**, and the partial Realtime work item in the workbook. FR-055 is included as a dependency of closing F-18.

Use this file to record implementation and verification. For each checked item, add the commit, test result, and environment. For hosted tests, also record the service and date. A task stays open while a product decision or acceptance check remains unresolved.

## Approach

The workbook remains the inventory. This file groups related requirements into small tasks that can be verified through an existing user or operational workflow. This avoids duplicating the same sales, stock, or replay change under several requirement IDs. The order and priorities below are proposed.

Keep the existing Fastify routes, vendor databases, receipt queue and React workspace. Reuse the authoritative pricing, receipt, stock and permission paths. Introduce shared logic where connected and offline behavior must agree. Keep API responses compatible with existing clients and preserve historical orders and receipts through any data changes.

## Release scope and verification baseline

The proposed release covers all 27 specified features and 85 functional requirements in PRD v3, including offline work in F-24–F-27. F-21 needs a scope decision because Section 37 is missing and multi-currency and AI forecasting have no confirmed requirements. Billing uses manual payment recording as specified in the PRD. [PRD v3, F-21](../PRD/Bizly_Product_Requirements_Specification_v3.md#f-21-differentiators-phase-2-r-pending-section-37)

Local baseline for `5be9cbc` on December 17, 2026:

| Check | Result |
|---|---|
| Backend unit tests and build | Passed. |
| Disposable PostgreSQL workflows | Passed, including tenant isolation and maintenance checks. |
| Platform API integration | Passed, including billing, activation, notification retry, device holds, and lifecycle operations. |
| Frontend production build and lint | Build passed. Lint reported zero errors and 17 warnings. |
| Platform Chrome workflow | First run stopped when the setup dialog stayed open after Escape. The retry passed setup and stopped at the assertion that the category toggle should stay disabled during its update. Both assertions need a passing run before browser E2E sign-off. [Browser spec](../frontend/tests/super-admin.spec.ts) |

## Partial features

| ID | Already working | Remaining work | Tasks |
|---|---|---|---|
| F-05 | Separate platform and vendor sessions, customer-code routing, recovery, vendor lockout and token rotation. | Platform sign-in protections, session policy and full access checks. | PF-01–04 |
| F-09 | Catalog CRUD, variants, stock tracking and availability. | Verify catalog snapshots, unlimited catalog behavior and stock checks in both checkout modes. | PF-06, PF-10, PF-15 |
| F-10 | Menu CRUD, ordered products, publishing and revocation. | Reject empty activation; select eligible menus and apply schedule and price rules at checkout. | PF-05–06 |
| F-11 | Configurable rules and server-side totals with line allocations. | Show authoritative live totals and verify rounding, applicability and price changes. | PF-07 |
| F-12 | Connected drafts, transactional confirmation, inventory update and protected bill. | Live totals, local-first browser sale and bill before upload. | PF-07, PF-10–12 |
| F-13 | Connected transitions, draft edits and completed-order restrictions. | Confirmed-order edit policy, stock delta and transition audit. | PF-08, PF-23 |
| F-15 | Tracked products, location balances, connected ledger, inventory imports and receipt stock logic. | Consistent movement history, stock adjustments and local shortage handling. | PF-10, PF-14–15 |
| F-17 | Connected returns, restocking and manual refund settlement. | Confirm return window and Owner overrides; support permitted offline returns. | PF-16–17 |
| F-18 | Five periods, location/currency scoping and sales dashboard. | Reconcile totals, add value by order type and Owner-only sales by staff. | PF-18–19 |
| F-19 | Inbox, email outbox, low-stock, reversal and refund notices. | Complete recipient/event coverage and verify delivery, retry and user-scoped invalidation. | PF-20–22 |
| F-20 | Tenant audit history and platform lifecycle records. | Validate audit coverage, filters and record retention. | PF-23–25 |
| F-24 | Server receipt ingestion, deduplication, held records and local cash queue. | Store and recover sales locally; sync automatically and show queue state. Extend local stock/refund capture. | PF-10–14, PF-17 |
| F-25 | Device registration, approval, grants and snapshots. | Offline unlock, expiration, revocation and retention of queued records. | PF-04, PF-09, PF-13 |
| F-26 | Count cutoffs, ordered receipts, exception and review paths. | Verify replay ordering and complete representative exception prevention and resolution flows. | PF-13, PF-15, PF-26 |

## Tasks and checkpoints

### Release controls

| Task | Acceptance criteria | Dependencies | Verify / likely files |
|---|---|---|---|
| ☑ **PF-01 Platform login throttling** | Enforce an agreed attempt policy across platform API instances. Valid sign-ins recover after the defined window; failures have consistent responses. | None | Local platform integration passed on December 17, 2026 with parent migration 0014 and a disposable PostgreSQL admin. Evidence is in the implementation commit that updates this plan. |
| ☑ **PF-02 Platform MFA** | Require the approved second factor for platform sign-in and document recovery. Platform routes require a fully authenticated session. | Configure the platform origin when deploying. | Local Chrome verified recovery enrollment, rejection of the previous session, password-only challenges, and subsequent passkey sign-in. Parent migration 0015 passed in the disposable database on December 17, 2026. |
| ☐ **PF-03 Role and tenant access** | Two vendors cannot access each other’s records. Check Owner/Staff grants, assigned locations and revoked access. Confirm platform health exposes only approved aggregate data; apply the agreed denial semantics. | Agreement on allowed aggregates and denial contract | Platform and DB integration. `organization-routing.ts`, `tenant-access.ts`, platform overview. |
| ☐ **PF-04 Session and device protection** | Apply the agreed idle timeout and legacy session retirement. Verify grant expiry, revocation and privacy of local data. Confirm old credentials are rotated and demo reset is restricted to demo targets. | Session and device retention decisions | Auth checks, fixture sign-out/recovery and defensive configuration review. `jwt_user.controller.ts`, `device-lifecycle.controller.ts`, demo reset script. |

**Checkpoint.** Platform sign-in, vendor login, and two-vendor isolation pass. Release controls have recorded policy decisions and evidence.

### Catalog and connected checkout

| Task | Acceptance criteria | Dependencies | Verify / likely files |
|---|---|---|---|
| ☑ **PF-05 Menu activation and public scan** | Reject activation without sellable items. A valid published QR opens a read-only menu without signing in and returns only approved display fields. Revoked URLs stop serving the prior menu. | None | Disposable DB and local Chrome passed on December 17, 2026. Chrome opens the same anonymous URL used by the QR and verifies revocation. Evidence is in the implementation commit that updates this plan. |
| ☐ **PF-06 Special menu selection** | Eligible menus are selectable according to schedule. Menu price applies only to its items; later catalog edits preserve confirmed snapshots. Verify catalog limits do not cap normal creation. | PF-05; agree price precedence and schedule rules | Pricing unit tests and browser selection. `vendor-order-form.tsx`, order pricing API. |
| ☐ **PF-07 Authoritative live totals** | Item, order-type or discount changes refresh the preview without stale totals. Unchanged inputs produce the same minor-unit totals at preview and confirm. Handle changed rules and staff caps explicitly. | PF-06 for menu-specific pricing; OQ-11 | `npm --prefix backend test` and browser checkout. `order-totals.ts`, `order.controller.ts`, `vendor-order-form.tsx`. |
| ☐ **PF-08 Confirmed-order edits** | Apply the approved edit rules. Permitted edits update totals, stock delta and audit atomically; rejected edits preserve all prior data. Completed orders remain protected. | PF-07 and lifecycle decision | DB fixture: allowed edit, replay, failed stock validation and completed-order rejection. `order-engine.ts`, order details UI. |

**Checkpoint.** Connected checkout passes menu, preview, confirmation, payment and edit checks. Verify legacy drafts and existing confirmed orders.

### Device-first sale and durable sync

| Task | Acceptance criteria | Dependencies | Verify / likely files |
|---|---|---|---|
| ☐ **PF-09 Approved device unlock** | A ready device unlocks after reload without network within its grant window. Incomplete snapshots, retired devices and expired unlocks cannot start new work. Waiting receipts are retained. | PF-04 | Browser reload offline, expired grant and later reconnect. `device-lifecycle.controller.ts`, `device-db.ts`, workspace access route. |
| ☐ **PF-10 Local sale capture** | Atomically save order, stock movement and stable reference before network use. Block known shortages when configured. Cached prices and permissions are validated against their trusted version. | PF-07, PF-09 | Browser with API unavailable and failed local writes. `vendor-order-form.tsx`, `device-db.ts`, stock projection. |
| ☐ **PF-11 Local bill and timing** | The saved sale can show and print its bill before syncing. The QR opens the correct authorized bill when available. Measure connected and offline capture against the PRD p95 on representative phones. | PF-10; agreed bill numbering | Browser print/save PDF, QR authorization and benchmark. `bill.$code.tsx`, bill lookup, local receipt view. |
| ☐ **PF-12 Reconnect and outage behavior** | Connected receipts upload automatically. Unreachable service or repeated connection loss leaves receipts durable across restart, with exactly one application. Show mode, waiting count, last successful upload and failures; support manual retry. | PF-10 | Network interruption, browser restart, crash/replay and upload timing against AC-46/47. `device-db.ts`, sync UI, receipt intake. |
| ☐ **PF-13 Held receipts during lifecycle changes** | Apply the approved rules for expired, suspended and deleted tenants/devices. Preserve qualifying waiting receipts for review until purge. Verify device copies are cleared under the approved policy when a purged device reconnects. | PF-04, PF-09, PF-12 | DB lifecycle fixture and browser reconnect. `vendor-lifecycle.ts`, device lifecycle routes, local cleanup. |
| ☐ **PF-14 Traceable stock adjustments** | A permitted adjustment creates one durable stock movement with location, reason, actor and device where applicable. Retries do not duplicate it and unknown results remain reviewable. | PF-10, PF-12 | Browser submit/retry and DB ledger reconciliation. Inventory workspace, stock APIs, receipt processor. |
| ☐ **PF-15 Consistent stock projections** | Connected and device movements retain equivalent provenance. Applying the same movement set in either order yields the same stock and exception count. Historical count cutoffs behave as specified. | PF-08, PF-14 | Both AC-41 arrival orders, delayed counts and rollback fixtures. Stock ledger and DB workflow suite. |
| ☐ **PF-16 Return window and override** | Enforce the approved timing and role policy. The default refund is proportional; permitted Owner adjustments are recorded and caps still apply. | OQ-04; PF-07 for monetary fixtures | Browser Owner/Staff scenarios and DB partial-return fixtures. `order-engine.ts`, return panel. |
| ☐ **PF-17 Permitted offline returns** | A supported return saves locally, replays once and holds invalid or conflicting refunds for review. Restocking follows the same movement rules. External settlement remains manual. | PF-12, PF-15, PF-16; OQ-19 | Offline return, reconnection, over-refund and cross-device-policy fixtures. Device store and reversal processor. |

**Checkpoint.** An approved browser makes a sale without a connection, opens the bill, restarts and syncs once. Run the stock conflict and return scenarios against a disposable fixture.

### Reporting, delivery and audit

| Task | Acceptance criteria | Dependencies | Verify / likely files |
|---|---|---|---|
| ☐ **PF-18 Analytics reconciliation** | All five periods reconcile in the vendor timezone. Cancellations are excluded, returns use the correct period, and order type shows both count and value. | Stable accounting rules from PF-07 and PF-16 | Seed sales, returns and cancellations around period boundaries; run across locations and currencies. `workspace.controller.ts`, analytics UI. |
| ☐ **PF-19 Analytics permissions and staff view** | Owner sees sales by staff. Staff grants control analytics and monetary fields across dashboard, API, bill, export and cash views according to the agreed policy. | PF-03, PF-18 | Run Owner and Staff fixtures for both revenue settings and a restricted location. `tenant-access.ts`, analytics controller and dashboard. |
| ☐ **PF-20 Notification event matrix** | Every agreed event routes to the correct recipients and creates one notice. Verify low-stock crossings, cancellations, refunds and lifecycle notices. | Stable stock and reversal events from PF-15–17 | DB and platform integration with retry fixtures. `workflow-delivery.ts`, notification controller. |
| ☐ **PF-21 Provider delivery and alerts** | Staging confirms SMTP, private Storage and operator alerts for failure events. Retry preserves event deduplication and inbox read state. Record the approved service-availability measurement. | PF-20 and staging provider access | Local capture followed by staging with test accounts. Platform worker, notification outbox and monitoring. |
| ☐ **PF-22 Live Realtime handoff** | Private subscriptions receive only scope-appropriate invalidations. Reconnect refetches committed data and preserves pending local receipts. | PF-03, PF-12, PF-20 and staging | Exercise two tenants and locations on hosted Realtime. `use-receipt-realtime.ts`, Realtime token controller and outbox. |
| ☐ **PF-23 Audit event coverage** | Verify order transitions, price or discount overrides, access changes and reversals include actor, time and required changes. History remains append-only. | PF-08, PF-16 | Assert before/after snapshots and permission checks in integration fixtures. Order engine and audit writer. |
| ☐ **PF-24 Owner audit filters** | Owner can filter by date, actor and event type and paginate. Staff and other tenants have no unauthorized access. | PF-03, PF-23 | Browser filter combinations and API role tests. `audit-event.controller.ts`, audit workspace. |
| ☐ **PF-25 Soft-deletion inventory** | Check each business record route against the retention policy. Hidden records remain resolvable for authorized history through purge; distinguish approved hard-delete cases. | PF-03; approved policy exceptions | DB checks for existing links, soft delete, restore and purge. REST controller and lifecycle fixtures. |
| ☐ **PF-26 Exception review** | Owner can review and resolve expected stock, refund, pricing, timestamp and suspended-actor cases. Resolution records actor and reason, leaves the original receipt intact, and is safe to retry. | PF-13, PF-15, PF-17, PF-23 | DB replay cases and Owner Chrome workflow. Reconciliation controller, receipt processor, review panel. |

**Checkpoint.** Reporting, audit and notification checks pass with two isolated vendors. Record which tests passed locally and which passed against staging providers.

## Requirement traceability

| Workbook rows | Closing tasks |
|---|---|
| FR-011, FR-015 | PF-03 |
| FR-025 | PF-06, PF-10, PF-15 |
| FR-026, FR-027 | PF-05–06 |
| FR-032 | PF-07 |
| FR-034 | PF-10–12 |
| FR-038, FR-039 | PF-08, PF-23 |
| FR-044, FR-046 | PF-10, PF-14–15 |
| FR-049, FR-050 | PF-16–17 |
| FR-053, FR-054, FR-055 | PF-18–19 |
| FR-056 | PF-20–22 |
| FR-057, FR-058 | PF-23–25 |
| FR-075, FR-076, FR-077 | PF-10, PF-12, PF-14, PF-17 |
| FR-079 | PF-04, PF-09, PF-13 |
| FR-080, FR-081 | PF-13, PF-15, PF-26 |
| FR-084, FR-085 | PF-10, PF-12 |
| NFR-PERF-2, NFR-AVL-1 | PF-10–12, PF-21 |
| NFR-SEC-2 | PF-01–04, PF-09 |
| NFR-OBS-1 | PF-20–21 |
| NFR-OFF-2 | PF-09–13 |
| BR-003, BR-005, BR-007 | PF-05–07, PF-19 |
| BR-008, BR-009, BR-010 | PF-14–18, PF-23 |
| BR-015, BR-016, BR-017, BR-018 | PF-09–15, PF-23–24, PF-26 |
| RULE-03, RULE-07, RULE-08, RULE-09 | PF-07, PF-14–15, PF-18, PF-25 |
| RULE-20, RULE-21, RULE-24, RULE-25 | PF-09, PF-12–15, PF-26 |
| AC-27, AC-28, AC-29, AC-31 | PF-18–19, PF-23 |
| AC-36, AC-37, AC-40, AC-41, AC-46, AC-47 | PF-05, PF-11–12, PF-15 |
| X-07 | PF-22 |

## Decisions and verification

### Release rules

These rules govern the remaining work. The checkpoint table records implementation and acceptance separately.

| Area | Rule |
|---|---|
| Platform sign-in | Count failures by platform account across API instances, including sign-ins by email and username. Five failures within 15 minutes lock sign-in for 15 minutes. Successful sign-in resets the counter. Failed, unknown and locked accounts receive the same response. Platform access and refresh expire after 30 minutes of inactivity. |
| Platform MFA and recovery | Require phishing-resistant MFA for platform administrators. Establish enrollment and an audited, identity-verified recovery path before enforcing it. Revoke existing sessions when MFA is enabled or reset. Keep platform and vendor credentials separate. |
| Access | Authorize each operation in the API using tenant, role, grant and assigned location. Return 404 for out-of-scope records and 403 for denied capabilities. Platform health shows service status and aggregate counts. Sales by staff is Owner-only. |
| Device lifecycle | Require a ready device, a verified snapshot and an unexpired user grant for offline capture. New approvals have a seven-day maximum. Screen lock preserves locally waiting receipts. Expiry, suspension and pending deletion block new capture. Keep waiting receipts until review or confirmed purge. On confirmed purge, clear that device's tenant-scoped data. |
| Catalog and menu | A menu must contain at least one available, undeleted item to activate. Evaluate a menu schedule in the vendor's timezone. A selected eligible menu's item price takes precedence for that item. Save applied prices, rules and versions on confirmation so historical bills remain stable. |
| Totals | Use the existing minor-unit order engine for preview and confirmation. Preserve its discount, tax and charge ordering and staff discount limits. Surface a changed price or rule for review before confirming unsaved work. Additional regional rounding rules require fixtures. |
| Confirmed orders | Permit editing of unpaid confirmed orders by the Owner or Staff with the order-edit grant at the assigned location. Apply order edits, stock deltas and audits in one transaction. Protect settled and completed orders from edits. |
| Returns | Default to the existing configured return window of seven days and the proportional refund. Owner adjustments require a reason and remain within the amount paid and quantity caps. Offline returns are limited to the device that recorded the sale. Cross-device returns require a connection. |
| Offline stock and billing | Block shortages known to the device and reconcile conflicts between independently operating devices. Use a unique per-device sequence for local bills and preserve the same reference through retries. Confirm local numbering requirements before production issuance. |
| Audit and retention | Record actor, timestamp and required before/after values for financial and access changes. Keep business history available to authorized users until scheduled purge. Filter audit calendar dates in UTC and paginate with a unique tie-breaker. |

The account-based throttling decision follows the [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#login-throttling).

### Implementation evidence

| Task | Working-tree change | Remaining acceptance |
|---|---|---|
| PF-01, PF-04 | Platform login throttling and idle expiry were verified in the preceding change. Vendor migration 0020 adds a separate activity timestamp for the same 30-minute idle window. Device clients retain a lifecycle-only grant for purge detection. | Verify hosted rollout, standalone legacy session retirement and local purge after a long disconnection. |
| PF-02 | Parent migration 0015 adds passkey enrollment, sign-in and operator-assisted recovery. Enrollment or recovery revokes old sessions and records a platform audit event. | Enable the platform origin and verify administrator recovery in the target environment. |
| PF-05 | Menu writes and imports validate sellable items. Deactivation or deletion revokes public links and clears publication state. Local Chrome verified public display and revocation. | None for this checkpoint. |
| PF-06, PF-07 | Connected checkout selects menus by the workspace's local weekly schedule. Menu prices override applicable products only. The draft supports manual discounts and checks submitted quote totals at save. | Verify offline menu selection, catalog scale, and price or rule changes that leave aggregate totals unchanged. |
| PF-08 | Connected unpaid confirmed orders can be revised with a version check. The transaction updates totals, inventory, and audit history. Paid, completed and device-origin orders stay protected from this edit route. | Verify permitted Staff editing with assigned and unassigned locations and the remaining browser edit scenarios. |
| PF-09 | Device approval rejects offline windows longer than seven days. The disposable PostgreSQL workflow verified rejection and subsequent normal approval. | Offline workspace unlock, reload and expiry verification remain open. |
| PF-10–13, PF-17 | An already-open approved device workspace can capture a sale, reserve local stock, print the saved bill and queue same-device returns. IndexedDB commits the sale, stock and waiting upload together. Stock snapshots identify which device movements they already contain. Lifecycle checks protect purged copies and held receipts are visible for review. | Offline unlock after a full browser reload, representative-phone timing, full upload and recovery scenarios, and offline menu support remain open. |
| PF-14 | Connected inventory supports physical counts and movements with a reason and stable retry reference. Repeating the same request keeps one stock movement. | Verify the browser adjustment flow and independent-device replay scenarios. |
| PF-16 | The existing return window and proportional default remain in force. Owners can adjust a refund with a reason, subject to the remaining paid amount and return quantities. | Verify the Owner adjustment in Chrome and its relationship to offline return reconciliation. |
| PF-18, PF-19 | Reports show confirmed order value by type, with cancellations excluded. Owners can request sales by staff in the same period, location and currency scope. | Complete period-boundary reconciliation and field-level revenue checks across bills, orders and cash. |
| PF-23 | Connected confirmations include discount and totals. Connected cancellations, returns, product price edits and Staff access edits write audit events. | Cover the remaining lifecycle and offline changes, including imports. |
| PF-24 | Audit filters apply at query time across both records and pagination. The disposable DB fixture checked date boundaries and tenant isolation. Chrome verified combined actor and event-type filtering. | Complete linked access and audit checks. |
| PF-25 | Catalog categories, products, menus, and pricing rules use soft deletion. Staff are deactivated. Only draft orders have a direct delete route. Tenant purge remains a separate platform workflow. | Verify each history reference, restore case, and retention exception. |
| PF-26 | An Owner can retry recoverable holds with a reason. Successful review is audited and applied once. Device queues check whether held receipts have been resolved. | Verify each exception class and cross-device conflicts through the full browser review flow. |

Use the repository’s [verification commands](../docs/E2E_REVIEW.md#run-verification) for each checkpoint. Run the targeted test first, then the affected backend/frontend builds and fixture suites. Record duration and environment for timing or hosted claims.

Local verification on December 17, 2026 passed order totals and menu scheduling, disposable PostgreSQL and auth workflows, the platform API, and all four Chrome tests. Chrome covered the connected owner workflow, passkeys, cash acknowledgement persistence, and atomic device sale capture and stock rebasing. Backend and frontend builds passed. Frontend lint reported zero errors and 17 existing warnings. Hosted migrations, provider checks, and representative-device performance checks remain open.
