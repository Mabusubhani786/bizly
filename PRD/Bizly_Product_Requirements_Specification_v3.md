# Bizly — E2E Product Requirements Specification

| Item | Value |
|---|---|
| Product | **Bizly** (working name; trademark/domain check pending, see OQ-01) |
| Type | Multi-vendor, mobile-first product for independent vendors |
| Document status | Draft v3.0, combined specification for client validation (10 December 2026) |
| Source of truth | Project Idea provided by the client |

**Requirement classification tags used throughout:** `[E]` Explicit (stated or clearly required by the Project Idea) · `[R]` Recommended (not requested) · `[A]` Assumption (inferred) · `[Q]` Open question.

**Client directives applied:** (1) the product name is not "Zenith"; (2) **no online payment method is maintained**. There is no payment gateway, no online checkout, no card/UPI/wallet processing by the platform, and no online subscription billing.

**Scope update, 11 December 2026.** Staff record payments already received using Cash, UPI or Card. Recording the outstanding balance marks the order Paid and saves the method. These are fixed choices for manual recording. Gateways, payment QR, split-by-method checkout and online billing are out of scope. Cash drawer records and manual subscription bookkeeping are retained. QR codes support public menu viewing and authorized receipt retrieval, including on printed and PDF receipts.
**v3.0** combines the Bizly specification and the offline-first POS and stock ledger requirements into one document with a single set of IDs. It follows the 23-section structure below. The main change from the original Bizly scope is online and offline working, which **needs written client approval (OQ-18)**.

**Honest limit.** Devices that are offline cannot see each other's sales. The product keeps every sale and detects a shortage; it cannot guarantee that two devices never sell the same last unit.

### Product Name Rationale

| Aspect | Explanation |
|---|---|
| **Name** | **Bizly** |
| **Meaning** | "Biz" (business) + "-ly" (a friendly, approachable suffix): *your business, made simple*. |
| **Why it fits** | The product serves vendors of every size, from street stalls to multi-location enterprises. "Biz" covers the whole business (orders, stock, billing, analytics), while "-ly" keeps the tone light, so a small stall owner is not intimidated. |
| **Short and easy** | Five letters, two syllables, easy to spell, say and type on a phone; it fits an app icon and a web address. |
| **Distinct from Zenith** | It shares no wording with the earlier name and does not depend on the "peak" idea. |
| **Payment-neutral** | It does not imply payments or a wallet, consistent with the decision to exclude online payment methods. |
| **Suggested tagline `[R]`** | *"Run your business, the easy way."* |
| **Status** | Working name. Trademark, domain and app-store availability have **not** been verified (see OQ-01, RK-07). |


### Contents
1. Executive Summary
2. Business Overview and Problem Statement
3. Project Vision and Objectives
4. Target Users and Stakeholders
5. Client Requirements
6. Project Scope
7. Complete Feature List
8. Detailed Feature Specifications
9. Role-Based User Journeys
10. End-to-End Business Workflows
11. Functional Requirements
12. Non-Functional Requirements
13. Business Rules and Validations
14. Roles and Permissions
15. Data and Information Requirements
16. Notifications and Communication Flows
17. Edge Cases and Exception Handling
18. MVP and Feature Prioritization
19. Dependencies and Constraints
20. KPIs and Success Criteria
21. Acceptance Criteria
22. Assumptions and Open Questions
23. Requirement Traceability

---

## 1. Executive Summary

Bizly lets independent vendors, from a single street stall to a multi-location enterprise, run daily operations from a phone: build a catalog, take dine-in and take-away orders, apply configurable discounts, taxes and charges, track stock, handle cancellations and returns, and see financial analytics for Today, Last 2 Days, Last 7 Days, This Week and This Month. Platform Owners (Super Admin) manage vendor accounts, subscription plans and platform health **without access to vendor business data**. Vendor Staff work under owner-configured permissions (discount limit, revenue visibility). Tenant data is strictly isolated, accounts are soft-deleted with 30-day retention, and **selling and stock recording keep working without a connection**, with records combined when the connection returns.

Payments are **recorded, not processed**: staff mark how an order was settled (e.g., cash) after the customer pays outside the platform.

**How it works:** when **online**, each sale and stock change goes to base straight away. When **offline**, it is kept on the device and uploaded automatically later. Staff work the same way in both modes (§10, W-00).

---

## 2. Business Overview and Problem Statement

### Overview
- One product serving many vendors, each with strictly separate data.
- Designed for phones first.
- Three roles: Super Admin, Vendor Owner, Vendor Staff.
- Unlimited product catalog organized by categories and special menus.
- Order capture with order type (Dine-in / Take-away).
- Configurable discounts, taxes, charges.
- Inventory tracking, cancellations, returns.
- Analytics for five fixed periods.
- Soft-delete of accounts, 30-day retention.
- **Update:** offline-first selling and stock ledger is part of the first release (§8, F-24 to F-28). Multi-currency and AI forecasting remain unconfirmed.

### Problem
Small and mid-size vendors track orders on paper or in generic tools that lack tax/discount handling, stock awareness and period-based financial visibility. Enterprises need staff control without exposing revenue data. Platform operators need to onboard and govern many vendors without seeing their business data. Existing tools are often desktop-oriented, expensive for micro-vendors, or lack tenant privacy.

| Root cause | Effect | Response |
|---|---|---|
| Connection assumed | Sales stop | Device-first saving |
| Stock saved as a total | Devices overwrite each other | Additive history |
| Retries treated as new | Duplicate sales or refunds | One reference counted once |
| Paper fallback | Cash and stock do not match | Offline recording and day close |

---

## 3. Project Vision and Objectives

### Vision
Every vendor, whatever its size, runs its counter, kitchen and books from one phone-friendly workspace that is accurate, private and simple.

### Objectives
| ID | Objective |
|---|---|
| BO-1 | Enable a vendor of any size to record every order accurately with correct totals. |
| BO-2 | Give vendors clear profitability and performance visibility across five time periods. |
| BO-3 | Prevent stock-outs and revenue leakage via inventory tracking and controlled discounts. |
| BO-4 | Protect vendor data privacy and isolate tenants completely. |
| BO-5 | Let the platform owner manage vendors, plans and platform health at scale. |
| BO-6 | Support high order volumes with responsive mobile use. |
| BO-7 | Ensure recoverable, auditable account lifecycle (soft delete, 30-day retention). |
| BO-8 | Keep selling online or offline with no lost or duplicated records. |

---

## 4. Target Users and Stakeholders

| Persona | Profile | Needs |
|---|---|---|
| **Ravi, street-stall Vendor Owner** | 1 outlet, 0–2 helpers, phone only | Fast order entry, simple daily totals, cash recording |
| **Meera, multi-location Vendor Owner** | Multiple outlets, 10+ staff | Staff control, discount caps, per-period analytics, inventory |
| **Arun, Vendor Staff (cashier)** | Takes orders on shared/own phone | Quick billing, clear limits, no confusion about permissions |
| **Priya, Platform Owner (Super Admin)** | Runs the platform | Onboarding, plans, suspension, health monitoring, no data snooping |

**Stakeholders:** Platform Owner, Vendor Owners, Vendor Staff, end customers (indirect; receive bills, no login), product/engineering/QA teams, support team.

### Stakeholders
| Stakeholder | Responsibility | Decides | Expects |
|---|---|---|---|
| Client / sponsor | Direction and funding | Scope, release | Reliable, sellable product |
| Product Owner | Priorities and acceptance | Feature detail | Clear rules |
| Project Manager | Plan and risks | Schedule coordination | Timely decisions |
| Delivery and quality team | Build and prove | Estimates, readiness advice | Testable requirements |
| Super Admin | Vendors, plans, health | Account status | Control without data access |
| Vendor Owner | Own business | Own settings and approvals | Accurate figures |
| Vendor Staff | Daily selling | Within permissions | Speed |
| End customer | Pays, receives bill | None | Correct bill and fair return |
| Support team | Resolve issues | Support actions without viewing business data | Clear status information |
| Tax or legal adviser | Local obligations | Compliance advice | Correct bills and retention |

### Real-world operation
- **Start of day:** connect if possible and check Ready.
- **During the day:** sell; watch the mode indicator and alerts.
- **End of day:** close cash, connect, confirm nothing is waiting.
- **Weekly:** resolve exceptions and count key items.
- **Lost phone:** suspend it, check last upload, rebuild missing entries (EC-30).

---

## 5. Client Requirements

### Directives and confirmed requirements
| ID | Requirement | Source | Class |
|---|---|---|---|
| CR-01 | Separate workspace per vendor, configurable for different vendor types | Both briefs | Mandatory |
| CR-02 | No online payment processing | Bizly directive | Mandatory |
| CR-03 | Online: send to base. Offline: keep on device and upload later | Latest instruction | Mandatory |
| CR-04 | Selling and stock recording never depend on a connection | Offline brief | Mandatory |
| CR-05 | Stock kept as additive history; devices reconcile predictably | Offline brief | Mandatory |
| CR-06 | Retries never duplicate sales or refunds | Offline brief | Mandatory |
| CR-07 | Bulk import and QR bills and menus | Client request, 2026-10-01 | Included |

CR-03 replaces the earlier "fully online" position. Record the client's written confirmation (OQ-18).

### Implicit expectations `[A]`
Staff can see what is waiting; records survive restarts; completed sales are never silently changed; a new vendor can set up unaided; selling takes few steps.

### Business requirements
| ID | Requirement (What + Why + Outcome) |
|---|---|
| BR-001 | Business requires strict isolation of each vendor's data **because** vendors are competitors and trust is essential → no cross-tenant visibility under any role. |
| BR-002 | Platform Owner must manage accounts, plans and health **without** accessing vendor business data **because** privacy is a core promise → Super Admin sees only account metadata and aggregate non-financial health. |
| BR-003 | Vendors of any size need an unlimited catalog with categories and special menus **because** offerings vary widely → no product/category/menu cap. |
| BR-004 | Every order must record Dine-in or Take-away **because** charges, reporting and operations differ → 100 % of orders carry a type. |
| BR-005 | Orders must compute totals with configurable discounts, taxes and charges **because** billing accuracy is legally and commercially essential → correct, reproducible totals. |
| BR-006 | Discount authority must be limited per staff member **because** discounts cause revenue leakage → staff cannot exceed their cap. |
| BR-007 | Owners must control whether staff see revenue **because** financials are sensitive → hidden by default. |
| BR-008 | Inventory must be tracked and adjusted through orders, cancellations and returns **because** stock-outs and shrinkage hurt profit → accurate stock and alerts. |
| BR-009 | Cancellations and returns must be recorded with reasons **because** they affect revenue and reveal operational issues → auditable reversals and reporting. |
| BR-010 | Vendors need financial analytics for Today, Last 2 Days, Last 7 Days, This Week, This Month **because** they steer day-to-day decisions → reconciled period metrics. |
| BR-011 | Account deletion must be soft with 30-day retention **because** accidental or disputed deletions must be recoverable → restore within 30 days, then permanent purge. |
| BR-012 | The platform must not maintain any online payment method **because** the client has excluded payment processing → payments are recorded only as offline settlement labels. |
| BR-013 | The system must sustain high order volumes on mobile devices **because** peak hours drive vendor revenue → fast, reliable order entry under load. |
| BR-014 | Subscription plans must control vendor entitlements **because** plans are the platform's monetization model → limits enforced automatically. |
| BR-015 | Every sensitive action must be traceable **because** owners must be able to investigate disputes → immutable audit log. |
| BR-016 | Vendors must sell and record stock without a connection **because** many trade where it is unreliable → no sale blocked by connectivity. |
| BR-017 | Retries and reconnection must never lose or duplicate a transaction **because** money and stock depend on it → each transaction counted once. |
| BR-018 | Several devices must combine into one explainable stock figure **because** overwritten totals hide losses → additive history and visible shortfalls. |
| BR-019 | Vendors need cash day close **because** recorded cash must match the drawer → differences explained the same day. |

---

## 6. Project Scope

### In scope `[E]`
Tenant/vendor management, plans, auth & RBAC, vendor settings, staff & permissions, categories, products, special menus, pricing rules (discount/tax/charge), order capture (dine-in/take-away), manual payment recording, inventory, cancellations, returns, analytics (5 periods), notifications, audit log, soft-delete lifecycle, platform health.

Also in scope by client request (2026-10-01), documented as **F-22 Bulk Import** and **F-23 QR Codes**:
- Bulk import of categories, products, menus and inventory from CSV and XLSX files (F-22).
- QR codes on bills, downloadable and scannable for bill retrieval (F-23).
- QR codes on published menus resolving to a **read-only** public menu page (F-23).
Added in v2.0: offline selling and stock recording, upload queue, device approval, multi-device reconciliation, exception review and cash day close.

### Out of scope
- **Any online payment: gateways, online checkout, card/UPI/wallet processing, payment links, online subscription billing.**
- Customer-facing **ordering** app and customer accounts. A public **read-only** menu display is permitted by F-23; it has no cart, no checkout and no customer account. See OQ-16.
- Customer accounts, login or session for end customers.
- Delivery/logistics management.

- Accounting system links, payroll, supplier/purchase-order management (`[A]`, confirm in OQ-08).
- Super Admin access to any vendor business data (orders, catalog, revenue, customers).

---

## 7. Complete Feature List

| ID | Feature | Release |
|---|---|---|
| F-01 | Vendor Account Provisioning (M1) | MVP |
| F-02 | Subscription Plan Management (M1) | MVP |
| F-03 | Vendor Suspension, Soft Delete & Restore (M1, M12) | MVP |
| F-04 | Platform Health Dashboard (M1) | MVP |
| F-05 | Authentication & Session Management (M2) | MVP |
| F-06 | Vendor Profile & Business Settings (M3) | MVP |
| F-07 | Staff Management & Permissions (M4) | MVP |
| F-08 | Category Management (M5) | MVP |
| F-09 | Product Management (M5) | MVP |
| F-10 | Special Menus (M5) | MVP, can move if schedule requires `[R]` |
| F-11 | Discount, Tax & Charge Configuration (M6) | MVP |
| F-12 | Order Creation (M7) | MVP |
| F-13 | Order Lifecycle & Editing (M7) | MVP |
| F-14 | Payment Recording (Offline Only) (M7) | MVP |
| F-15 | Inventory Tracking (M8) | MVP |
| F-16 | Order Cancellation (M9) | MVP |
| F-17 | Returns (M9) | MVP |
| F-18 | Financial Analytics (M10) | MVP |
| F-19 | Notifications (M11) | MVP |
| F-20 | Audit Log (M12) | MVP |
| F-21 | Differentiators (Phase 2) | Phase 2 |
| F-22 | Bulk Data Import (M13) | MVP, can move if schedule requires `[R]` |
| F-23 | QR Codes & Bill Retrieval (M14) | MVP, can move if schedule requires `[R]` |
| F-24 | Offline Working & Upload Queue (M15) | MVP |
| F-25 | Device Approval & Offline Sign-in (M15) | MVP `[R]` |
| F-26 | Multi-Device Reconciliation & Exceptions (M15) | MVP |
| F-27 | Cash Session & Day Close (M16) | MVP `[R]` |
| F-28 | Vendor Type Templates (M3) | MVP `[R]` |

### Modules
| ID | Module | Purpose | Users | Depends on |
|---|---|---|---|---|
| M1 | Platform Administration | Vendor lifecycle, plans, health | Super Admin | M2 |
| M2 | Authentication & Access Control | Login, sessions, RBAC, tenant isolation | All | none |
| M3 | Vendor Setup & Settings | Business profile, locations, order/tax/currency settings | Owner | M2 |
| M4 | Staff Management | Staff accounts, permissions, limits | Owner | M2, M3 |
| M5 | Catalog | Categories, products, special menus | Owner, Staff | M3 |
| M6 | Pricing Rules | Discounts, taxes, charges | Owner | M3 |
| M7 | Order Management | Order capture, lifecycle, payment recording | Owner, Staff | M5, M6, M8 |
| M8 | Inventory | Stock tracking and adjustment | Owner, Staff | M5 |
| M9 | Cancellations & Returns | Reverse or partially reverse orders | Owner, Staff | M7, M8 |
| M10 | Analytics | Financial and operational reports | Owner, Staff (permitted) | M7, M9 |
| M11 | Notifications | In-app and email alerts | All | M1–M10 |
| M12 | Audit & Data Lifecycle | Audit trail, soft-delete, retention purge | System, Owner | all |
| M13 | Bulk Data Import | Load catalog and inventory from CSV/XLSX | Owner | M5, M8 |
| M14 | QR & Bill Retrieval | Bill QR, public read-only menu QR | Owner, Staff, End customer (read-only) | M5, M7 |
| M15 | Offline Working & Reconciliation | Device records, upload queue, devices, exceptions | Owner, Staff | M2, M7, M8 |
| M16 | Cash Session | Opening float, cash movements, day close | Owner, Staff | M7, M9 |

**Module business rules & E2E flow (summary):**

- **M1:** Super Admin creates vendor → invitation to Owner → Owner activates → plan assigned → status changes (Active/Suspended/Pending Deletion) → after 30 days purge. Rule: Super Admin views account metadata only.
- **M2:** Credentials → session → role + tenant scope resolved on every request. Rule: every data query is tenant-scoped.
- **M3:** Owner completes profile, locations, currency, tax mode, timezone, order settings before first order.
- **M4:** Owner creates staff → sets discount limit, revenue visibility, other permissions → staff activates via invite.
- **M5:** Category → product (belongs to ≥1 category) → optional inclusion in special menus → availability toggle.
- **M6:** Owner defines discount presets, taxes, charges → applied per order by calculation rules (§13).
- **M7:** Select order type → add items → apply discount → totals computed → confirm → record payment → complete.
- **M8:** Each sale, cancellation, return and adjustment adds a stock movement; stock is the sum of movements; cancelled goods are restocked only if still sellable; returns restore only if flagged resellable.
- **M9:** Cancellation (before completion) or return (after completion) with reason; stock and totals adjusted; recorded in analytics.
- **M10:** Aggregates orders/returns/cancellations over the five periods, respecting revenue visibility.
- **M11/M12:** Event-driven notifications; all sensitive actions audited.
- **M13:** Owner uploads a CSV/XLSX file → system parses and validates every row → valid rows are created or updated → a per-row report returns errors without blocking the valid rows.
- **M14:** A confirmed bill shows a QR holding only the bill code; scanning it opens the bill. A published menu shows a QR opening a read-only menu with name, description, price and image only.

---

## 8. Detailed Feature Specifications

Common to all vendor features: users act only within their role and their own vendor. Acceptance criteria IDs (AC-xx) are in §21. `[E]` unless tagged.

### F-01 Vendor Account Provisioning (M1)
| Field | Definition |
|---|---|
| Purpose / value | Onboard a vendor tenant; core platform revenue enabler |
| Actors | Super Admin (creator), Vendor Owner (activator) |
| Preconditions | Super Admin logged in; at least one active plan exists |
| Trigger | Super Admin selects "Create Vendor" |
| Inputs | Business name, owner name, owner email, owner phone, plan, country, timezone, default currency |
| Main flow | Validate inputs → create tenant (status Pending) → create Owner user → send activation email → Owner sets password → tenant Active → first-login setup wizard |
| Alternative | Owner activates later; Super Admin resends invite; activation link expires after 72 h `[A]` |
| Business rules | Owner email unique platform-wide; one tenant per Owner account `[A]` |
| Validations | Email format; phone format; required fields; plan must be active |
| Data | Tenant, Owner user, plan assignment |
| Processing | Create a separate vendor workspace and activation invitation |
| Output | Vendor record, activation email |
| Notifications | Activation email to Owner; in-app confirmation to Super Admin |
| Permissions | Super Admin only |
| Errors | Duplicate email; email delivery failure (allow resend); expired invitation |
| Edge cases | Owner never activates → auto-expire pending tenant after 30 days `[R]` |
| Dependencies | F-02, F-05, F-19 |
| AC | AC-01, AC-02 |

### F-02 Subscription Plan Management (M1)
| Field | Definition |
|---|---|
| Purpose / value | Define plan tiers and assign to vendors |
| Actors | Super Admin |
| Preconditions | Logged in |
| Trigger | Create/edit plan or assign plan to vendor |
| Inputs | Plan name, price (informational), billing period, limits (e.g., staff count, locations), status |
| Main flow | Create plan → activate → assign to vendor → limits enforced in vendor workspace |
| Alternative | Change vendor plan; retire a plan (existing vendors keep it until reassigned) |
| Business rules | Product catalog is **unlimited** on every plan `[E]`. Limits apply only to other dimensions. **Subscription payment is recorded manually by Super Admin (paid/unpaid/expiry date); no online billing** |
| Validations | Unique plan name; non-negative limits |
| Data | Plan, vendor-plan assignment, manual payment record (date, amount, reference, expiry) |
| Processing | Limit enforcement checks when adding staff/locations |
| Output | Updated plan/assignment |
| Notifications | Vendor Owner notified of plan change and upcoming expiry |
| Permissions | Super Admin only |
| Errors | Downgrade below current usage is blocked with explanation |
| Edge cases | Plan expiry: grace period `[A]` 7 days, then read-only `[A]` (OQ-03) |
| Dependencies | F-01 |
| AC | AC-03 |

### F-03 Vendor Suspension, Soft Delete & Restore (M1, M12)
| Field | Definition |
|---|---|
| Purpose / value | Controlled lifecycle with recoverability |
| Actors | Super Admin; Vendor Owner (requests deletion) |
| Preconditions | Vendor exists |
| Trigger | Suspend / Delete / Restore action, or Owner deletion request |
| Inputs | Vendor, action, reason |
| Main flow (delete) | Confirm with reason → status Pending Deletion, deletion date recorded → all sign-ins blocked → data kept protected and inaccessible → permanent removal on day 30 |
| Alternative | Restore within 30 days → status returns to prior state, users can log in, data intact; Suspend (reversible, no retention clock) |
| Business rules | Retention exactly 30 days from deletion; restore only within window; Super Admin performs delete/restore **without viewing business data**; purge is irreversible and audited |
| Validations | Confirmation typed name; reason required |
| Data | Tenant status, deletion date, permanent removal date, reason, actor |
| Processing | Scheduled daily purge job; pre-purge notice at day 25 `[R]` |
| Output | Status change; purge confirmation record (no business content) |
| Notifications | Owner emailed on suspend/delete/restore/purge warning |
| Permissions | Super Admin; Owner may only request |
| Errors | Restore after purge → rejected; purge job failure → retried and alerted |
| Edge cases | Delete during active orders (orders in progress are blocked from further changes); email address reuse after purge only |
| Dependencies | F-01, F-19, F-20 |
| AC | AC-04, AC-05 |

### F-04 Platform Health Dashboard (M1)
| Field | Definition |
|---|---|
| Purpose / value | Monitor platform without touching vendor data |
| Actors | Super Admin |
| Trigger | Open dashboard |
| Inputs | Optional date range |
| Main flow | Show totals only: active, suspended and pending-deletion vendors, plan spread, service availability, failures, scheduled task status, order **count only** (no amounts) `[A]` |
| Business rules | No vendor-identifiable business content; no revenue. Shows only counts of devices not uploaded recently and of failed records, never their content |
| Errors | Metric source unavailable → widget shows "unavailable", others still load |
| Permissions | Super Admin only |
| Dependencies | Platform monitoring (NFR-OBS-1) |
| AC | AC-06 |

### F-05 Authentication & Session Management (M2)
| Field | Definition |
|---|---|
| Purpose / value | Secure access with role and tenant resolution |
| Actors | All users |
| Trigger | Open app / login |
| Inputs | Email (or phone `[A]`), password |
| Main flow | Validate → resolve role & tenant → check tenant/user status → issue session → land on role home (Super Admin dashboard / Owner dashboard / Staff order screen) |
| Alternative | Forgot password → emailed one-time reset link (60 min) → set new password |
| Business rules | Suspended/pending-deletion tenant or deactivated user cannot log in; 5 failed attempts → 15-min lock `[R]`; session idle timeout 30 min `[A]`. Sign-in on a new device needs a connection. An approved device unlocks offline with a personal short code; the idle timeout locks the screen but never blocks offline unlock or discards waiting records |
| Validations | Password ≥ 8 chars, mixed complexity |
| Errors | Invalid credentials (generic message); locked account; expired reset link |
| Edge cases | Concurrent sessions allowed on multiple devices `[A]`; password change, deactivation or suspension reaches an offline device when it next connects, limited by the maximum offline period (RULE-24) |
| Permissions | Public (login), authenticated (logout/change password) |
| Dependencies | F-19 |
| AC | AC-07, AC-08 |

### F-06 Vendor Profile & Business Settings (M3)
| Field | Definition |
|---|---|
| Purpose / value | Configure business so orders and reports are correct |
| Actors | Vendor Owner |
| Preconditions | Account activated |
| Inputs | Business name, logo, address, contact, timezone, currency, locations (name, address), tax registration number (optional), receipt header/footer, week start day `[A]`, negative-stock policy |
| Main flow | Setup wizard on first login → save → settings apply to subsequent orders |
| Business rules | Each order belongs to exactly one location (a single-outlet vendor has one default location); location count limited by plan; changing currency/tax settings does **not** alter existing orders (snapshot) |
| Validations | Required fields; valid timezone/currency |
| Errors | Location limit exceeded |
| Edge cases | Deactivating a location with open orders is blocked |
| Permissions | Owner only |
| Dependencies | F-02 |
| AC | AC-09 |

### F-07 Staff Management & Permissions (M4)
| Field | Definition |
|---|---|
| Purpose / value | Delegate safely |
| Actors | Vendor Owner |
| Inputs | Name, email/phone, assigned location(s), **discount limit (% and/or max amount)**, **revenue visibility (on/off)**, other permission toggles `[A]` |
| Main flow | Create staff → invite → staff activates → permissions effective immediately on save |
| Alternative | Edit permissions, deactivate, reactivate, reset password |
| Business rules | Discount limit default 0 %; revenue visibility default off; staff cannot edit own permissions; deactivated staff keep historic order attribution; staff count limited by plan |
| Validations | Limit 0–100 %; unique email within platform |
| Errors | Staff limit exceeded; duplicate email |
| Edge cases | Permission change mid-session applies on the next request; deleting staff = soft deactivation only |
| Permissions | Owner only |
| Dependencies | F-05, F-02 |
| AC | AC-10, AC-11 |

### F-08 Category Management (M5)
| Field | Definition |
|---|---|
| Purpose / value | Organize the catalog |
| Actors | Owner (Staff if permitted) |
| Inputs | Name, display order, description (optional), active flag, parent category `[A]` (OQ-06) |
| Main flow | Create/edit/reorder/deactivate/soft-delete |
| Business rules | Unique name per tenant; deleting a category that has products requires reassigning or leaving products uncategorized `[A]`; unlimited categories |
| Errors | Duplicate name; invalid reorder |
| AC | AC-12 |

### F-09 Product Management (M5)
| Field | Definition |
|---|---|
| Purpose / value | Sellable catalog, **unlimited count** |
| Actors | Owner (Staff if permitted) |
| Inputs | Name, category(ies), price, description, image (optional), SKU (optional, unique per tenant), variants/add-ons `[A]` (OQ-06), availability, track-inventory flag, opening stock, low-stock threshold, tax applicability |
| Main flow | Create → available for ordering → edit (price change applies to future orders only) → deactivate or soft-delete |
| Business rules | Price ≥ 0; soft-deleted products remain visible in historical orders; unavailable products cannot be added to orders; bulk import via CSV `[R]` |
| Validations | Required name/price; image type/size limits; SKU uniqueness |
| Errors | Duplicate SKU; invalid CSV rows reported per row without blocking valid rows |
| Edge cases | Price edited while an order draft is open → draft keeps its captured price until re-confirmed |
| AC | AC-13 |

### F-10 Special Menus (M5)
| Field | Definition |
|---|---|
| Purpose / value | Curated product sets (e.g., Lunch, Festival, Combo of the day) |
| Actors | Owner |
| Inputs | Menu name, product list, optional menu-specific price per product, active schedule (days/times) `[A]`, order type applicability `[A]` |
| Main flow | Create menu → add products → activate → menu selectable at order entry |
| Business rules | A product may belong to many menus; menu-specific price overrides base price only inside that menu; inactive/out-of-schedule menus are hidden from ordering; unlimited menus |
| Errors | Menu with zero products cannot be activated |
| Edge cases | Product deactivated → hidden inside menu without altering the menu definition |
| AC | AC-14 |

### F-11 Discount, Tax & Charge Configuration (M6)
| Field | Definition |
|---|---|
| Purpose / value | Correct, configurable totals |
| Actors | Owner |
| Inputs | **Discounts:** name, type (% / fixed), value, scope (order/item). **Taxes:** name, rate %, applies to (all/categories/products), inclusive or exclusive. **Charges:** name (e.g., service, packaging), type (% / fixed), applicability by order type (dine-in / take-away / both), taxable flag, active flag |
| Main flow | Define → activate → auto/optional application at order entry |
| Business rules | Multiple taxes and charges allowed; charges apply automatically by order type; manual discounts limited by role/limit; configuration changes are versioned and never rewrite past orders |
| Validations | Rate 0–100; fixed ≥ 0; unique names |
| Errors | Conflicting inclusive/exclusive definition for the same product |
| AC | AC-15, AC-16 |

### F-12 Order Creation (M7)
| Field | Definition |
|---|---|
| Purpose / value | Core transaction capture |
| Actors | Owner, Staff |
| Preconditions | Active tenant, location selected, at least one available product |
| Trigger | "New Order" |
| Inputs | **Order type (Dine-in / Take-away, mandatory)**, table or queue number (dine-in optional `[A]`), items with quantity, notes, customer name/phone (optional), discount, special menu (optional) |
| Main flow | Choose type → add items → totals computed (§13) → apply discount within limit → confirm → bill number assigned and sale plus stock movements saved together on the device → record payment → bill → upload when connected |
| Alternative | Save as draft/hold and resume; edit before confirmation; switch order type before confirmation (recalculates charges) |
| Business rules | Bill numbers are unique without a connection, using a separate series per device `[A]` (OQ-22); prices/taxes/charges/discount are **snapshotted** at confirmation; stock-tracked items unavailable at zero unless the negative-stock policy allows; order timestamp in vendor timezone |
| Validations | ≥1 item; quantity integer ≥ 1 (decimal allowed for weight-based items `[A]`); discount ≤ role limit; order type present |
| Data | Order, order items, applied rules snapshot, totals, staff ID, location |
| Processing | Totals calculation, stock movement, audit entry |
| Output | Confirmed order, printable/shareable bill (browser print, PDF, or share link `[R]`) |
| Notifications | Low-stock alert if threshold crossed |
| Errors | Insufficient stock as known on the device; discount above limit; sale cannot be saved safely (no bill issued). Loss of connection is **not** an error and never blocks confirmation |
| Edge cases | Duplicate tap on Confirm produces one order; product becomes unavailable mid-entry; plan in read-only mode blocks creation |
| Dependencies | F-09, F-10, F-11, F-15 |
| AC | AC-17, AC-18, AC-19 |

### F-13 Order Lifecycle & Editing (M7)
| Field | Definition |
|---|---|
| Purpose / value | Track state from creation to completion |
| Actors | Owner, Staff |
| States | Draft → Confirmed → (Preparing → Ready `[A]`, optional per vendor) → Completed; side states: Cancelled, Partially Returned, Fully Returned |
| Main flow | Confirmed order can be edited by Owner (Staff if permitted) until Completed; edits recompute totals, adjust stock difference, and are audited |
| Business rules | Completed orders are immutable except via return; state transitions logged with actor/time |
| Errors | Invalid transition. An unpaid or open order is changed only on the device that holds it until uploaded; conflicting changes are raised for review, never silently overwritten (`last write` does not apply) |
| AC | AC-20 |

### F-14 Payment Recording (Offline Only) (M7)
| Field | Definition |
|---|---|
| Purpose / value | Record settlement without any online processing |
| Actors | Owner, Staff |
| Inputs | Cash, UPI or Card for a payment already received |
| Main flow | Staff selects the method → system records the outstanding amount and marks the order Paid |
| Business rules | Recording can happen online or offline. The staff member confirms receipt of funds. Bizly never initiates, verifies or processes payments. |
| Validations | Only the three supported choices are accepted. Cash can be associated with a drawer during device sync. |
| Errors | Unsupported method or no outstanding amount |
| Edge cases | Retries must not duplicate a payment. Unpaid orders stay Unpaid until staff records settlement. |
| AC | AC-21 |

### F-15 Inventory Tracking (M8)
| Field | Definition |
|---|---|
| Purpose / value | Avoid stock-outs and losses |
| Actors | Owner, Staff (if permitted) |
| Inputs | Opening stock, stock adjustment (add/remove with reason: purchase, wastage, correction), low-stock threshold |
| Main flow | Confirmed sale adds a stock movement → current stock = sum of movements → threshold alert → zero stock marks product "Out of stock" |
| Business rules | Tracking optional per product; every change is a permanent movement (who/when/why/quantity/device); mistakes are reversed, never edited; stock held per location `[R]` (OQ-07); block/warn/allow policy is checked against what the device knows; a completed sale is never rejected at upload |
| Errors | Adjustment producing negative stock when blocked |
| Edge cases | Two offline devices sell the last unit: both sales are kept, stock goes negative and one exception is raised (F-26) |
| AC | AC-22, AC-23 |

### F-16 Order Cancellation (M9)
| Field | Definition |
|---|---|
| Purpose / value | Reverse an order not fulfilled |
| Actors | Owner; Staff if permitted |
| Preconditions | Order in Confirmed/Preparing/Ready state (not Completed) |
| Inputs | Reason (mandatory, from list + note) |
| Main flow | Select order → confirm cancellation → status Cancelled → staff choose **restock or waste** (prepared food is not returned to stock) → payment (if any recorded) flagged "Refund due (manual)" and resolved offline → excluded from revenue, counted in cancellation metrics |
| Business rules | Cancelled orders are retained (soft) and never deleted; number is not reused; refunds are **manual and recorded**, never processed online |
| Errors | Already cancelled/completed |
| AC | AC-24 |

### F-17 Returns (M9)
| Field | Definition |
|---|---|
| Purpose / value | Handle post-completion returns |
| Actors | Owner; Staff if permitted |
| Preconditions | Order Completed; return window not exceeded `[A]` (configurable, default 7 days; OQ-04) |
| Inputs | Items and quantities, reason, "return to stock?" flag, refund amount (defaults to proportional paid amount including discount share, tax, charges as configured) |
| Main flow | Select order → pick items → system computes refund → confirm → return record created → stock restored if flagged → order becomes Partially/Fully Returned → analytics reduced |
| Business rules | Returned quantity ≤ purchased minus already returned; refund is recorded manually (cash-out); original order stays intact. Offline, a device refunds only its own sales; another device's sale needs a connection or a flagged Owner override `[R]` (OQ-19). Partial refunds never total more than was paid |
| Errors | Over-quantity; outside window |
| AC | AC-25, AC-26 |

### F-18 Financial Analytics (M10)
| Field | Definition |
|---|---|
| Purpose / value | Financial and operational insight |
| Actors | Owner; Staff only if Revenue Visibility on |
| Inputs | Period selector: **Today, Last 2 Days, Last 7 Days, This Week, This Month**; location filter |
| Period definitions `[A]` | Today = 00:00 → now; Last 2 Days = yesterday + today (calendar days); Last 7 Days = today + previous 6 days; This Week = week start day (default Monday) → now; This Month = 1st → now; all in vendor timezone |
| Metrics | Gross sales, discounts given, taxes collected, charges collected, **net revenue** (gross − discounts − returns − cancelled), order count, average order value, dine-in vs take-away split (count and value), top products/categories, cancellations (count/value), returns (count/value), payment method mix, low-stock list, sales by staff (Owner only) |
| Main flow | Select period → load aggregates → display cards, trend chart and tables |
| Business rules | Staff without Revenue Visibility see no monetary aggregates and no analytics revenue screens (they still see totals on the bills they create); cancelled orders excluded from sales; returns attributed to the period in which the return occurs; totals reconcile with underlying orders. Sales belong to the time of sale, not of upload. Every view shows how current it is and which devices have records waiting |
| Errors | No data → empty state with zeros |
| Edge cases | Timezone change reflects only on new queries; period boundaries at midnight during a session; refresh on demand |
| AC | AC-27, AC-28, AC-29 |

### F-19 Notifications (M11)
Defined in §16. AC-30.

### F-20 Audit Log (M12)
| Field | Definition |
|---|---|
| Purpose / value | Accountability |
| Actors | Owner (own tenant); Super Admin (platform-level events only) |
| Main flow | System records who/what/when/before-after for: login events, permission changes, discount overrides, price changes, order edits/cancel/return, stock adjustments, account status changes |
| Business rules | Immutable; retained per §15; Owner-visible logs exclude other tenants; Super Admin logs contain no business content |
| AC | AC-31 |

### F-21 Differentiators (Phase 2) `[R]`, pending Section 37
The Project Idea mentions **multi-currency, offline use and AI forecasting** as differentiators, but the referenced Section 37 was not provided. Multi-currency and AI forecasting are **not confirmed requirements** (see §22, OQ-02). Offline working is now specified in F-24 to F-27, pending OQ-18.

### F-22 Bulk Data Import (M13)
| Field | Definition |
|---|---|
| Purpose / value | Load a catalog and opening inventory without manual entry, so a vendor with many products becomes order-ready quickly |
| Actors | Owner (Staff only if permitted) |
| Preconditions | Tenant Active; not in plan read-only mode |
| Trigger | Owner selects "Import" on a catalog or inventory screen |
| Inputs | A single **CSV** or **XLSX** file, plus the target entity: category, product, menu or inventory |
| Main flow | Upload file → parse → validate **every** row → create or update each valid row → return a per-row report listing successes and failures |
| Alternative | Re-upload a corrected file; import only a subset by uploading fewer columns; import via manual entry instead |
| Business rules | A header row names the columns. Money values are kept exactly. Each row is checked separately: **a failing row never blocks valid rows.** Rows are matched by product code (products, inventory) or name (categories, menus), so re-uploading updates rather than duplicates. **Stock columns never overwrite stock:** opening stock applies only once, to a product with no movements; a stock figure is treated as a count at a stated time and recorded as an adjustment (RULE-23). Import needs a connection. **Import never deletes.** A vendor can import only into its own catalog. Catalog size is unlimited (BR-003). `.xlsx` and CSV are supported; legacy `.xls` is not. |
| Validations | Required columns present; price ≥ 0; valid category/menu/sku references resolve within the tenant; numeric columns are numeric; uniqueness of category name and product SKU per tenant |
| Data | Categories, products, menus, menu items, product stock fields |
| Processing | Row validation → upsert within one transaction for the valid set |
| Output | Per-row report: total, imported, failed, and a message per failed row with its row number |
| Notifications | None |
| Permissions | Owner only by default; Staff if the owner grants catalog-edit permission |
| Errors | Unsupported file type, unreadable file, missing required columns, or file over the size limit → rejected with a clear reason and **nothing imported**; unresolvable references → that row only fails |
| Edge cases | Empty file; header-only file (reports 0 imported); duplicate natural key within the same file; a category renamed between imports leaves old products referencing a missing name (reported per row); mixed encodings `[A]` |
| Dependencies | F-08, F-09, F-10, F-15 |
| AC | AC-32, AC-33, AC-34, AC-35 |

**Column contracts.** First row is the header. `*` = required.

```text
category   name*, description, display_order, active

product    name*, category(ref by name), price*, sku, description,
           track_inventory, opening_stock, low_stock_threshold, active

menu       name*, products(ref by sku, pipe-separated), active

inventory  sku(ref)*, stock*, low_stock_threshold
```

**Import report.** Shows total rows, rows imported, rows failed, and each failed row number with the reason.

### F-23 QR Codes & Bill Retrieval (M14)
| Field | Definition |
|---|---|
| Purpose / value | Let a bill be retrieved from a printed or digital bill without searching, and let a customer browse a menu by scanning a code |
| Actors | Owner, Staff (generate/render); End customer (view public menu only, no login) |
| Preconditions | Bill QR: order is Confirmed or later. Menu QR: menu has at least one product and is published |
| Trigger | Bill is displayed, or the owner publishes a menu |
| Inputs | None; the product creates the code |
| Main flow | **Bill QR:** confirmed order → bill shows a QR holding only the bill code → scanning finds that vendor's bill → bill may be downloaded. **Menu QR:** Owner publishes a menu → a hard-to-guess public link is created → customer scans and sees a read-only menu |
| Alternative | Owner replaces or unpublishes the menu link to cancel it; staff print the bill for the customer |
| Business rules | The QR holds **only a short code or link**, never prices, names, totals or customer data. The public menu shows **only** menu name, description, product name, description, price and image. It is **read-only**: no cart, checkout, ordering or customer account (see OQ-16). Unpublishing or replacing the link cancels the old one immediately |
| Validations | Menu has at least one product before publishing |
| Data | Published status and public link per menu; bill code per order |
| Processing | QR image creation |
| Output | Bill QR image; public read-only menu page |
| Notifications | None |
| Permissions | Bill QR: authenticated tenant user. Public menu: no authentication, read-only |
| Errors | Unpublished or cancelled link shows "not found"; another vendor's bill is never shown; signed-out users are asked to sign in to view a bill |
| Edge cases | A customer scans a menu QR after the owner unpublishes; a bill QR is shared outside the tenant; the menu is emptied after publishing; a menu contains only unavailable products; menu image is missing so a placeholder renders. A bill made offline carries its code at once but can be retrieved on other devices only after upload; the public menu needs the customer to be connected |
| Dependencies | F-10, F-12, F-13 |
| AC | AC-36, AC-37, AC-38 |

**Permission matrix additions.**

| Capability | Super Admin | Vendor Owner | Vendor Staff | End Customer |
|---|---|---|---|---|
| View bill QR | ○ | ● | ● | ○ |
| Publish menu / generate menu QR | ○ | ● | ○ | ○ |
| View public menu page | ○ | ● | ● | ● (read-only) |
| Order from public menu page | ○ | ○ | ○ | ○ — not permitted |

### F-24 Offline Working & Upload Queue (M15) `[E: offline brief]`
| Field | Definition |
|---|---|
| Purpose / value | Selling never stops when the connection does |
| Actors | Owner, Staff |
| Preconditions | Approved device that shows **Ready for offline use** |
| Main flow | Save on the device → **online:** send to base at once; **offline:** keep waiting and send automatically later → base confirms → updates from other devices received |
| States | Saved → Waiting → Sending → Confirmed, or Needs attention |
| Business rules | RULE-19, 20, 22; records leave the list only after confirmation; staff cannot delete them; sign-out and device retirement warn while anything waits |
| Errors | Failed record shows the reason and next step; others continue |
| Works offline | Sales, drafts, payment recording, permitted cancellations and refunds, stock movements, day close |
| Needs a connection | First device setup, vendor and plan administration, import, publishing menus, confirming new settings and permissions |
| AC | AC-39, AC-40 |

### F-25 Device Approval & Offline Sign-in (M15) `[R]`
| Field | Definition |
|---|---|
| Purpose / value | Control who can work offline and on what |
| Actors | Owner, Staff |
| Main flow | Connected sign-in → Owner approves device → personal code set → offline unlock |
| Business rules | Every action records person and device; shared devices require quick user switching; RULE-24, RULE-25 |
| Errors | Unapproved device or repeated wrong code is refused |
| AC | AC-45 |

### F-26 Multi-Device Reconciliation & Exceptions (M15) `[E: offline brief]`
| Field | Definition |
|---|---|
| Purpose / value | One explainable record from many devices |
| Actors | Owner |
| Main flow | Combine records → recalculate stock → raise exceptions → Owner accepts, counts, adjusts, records waste or contacts customer → resolved |
| Business rules | RULE-20, 21, 23; resolution adds records and never rewrites history |
| Notifications | Shortage or refund conflict to Owner |
| AC | AC-41, AC-42 |

### F-27 Cash Session & Day Close (M16) `[R]`
| Field | Definition |
|---|---|
| Purpose / value | Match the drawer to the records |
| Actors | Owner, Staff |
| Main flow | Opening float → sales and cash in/out → counted cash → difference noted → Owner reviews |
| Business rules | One open session per drawer; expected = float + cash sales − cash refunds ± cash movements; RULE-27 |
| Edge cases | Forgotten session closed by Owner with a note |
| AC | AC-44 |

### F-28 Vendor Type Templates (M3) `[R]`
| Field | Definition |
|---|---|
| Purpose / value | Serve food truck, stall, pop-up, retail and service vendors with one product |
| Actors | Owner |
| Main flow | Choose type at setup → default categories, units, taxes, charges, bill layout and stock policy → edit freely |
| Business rules | Templates only pre-fill settings; services carry no stock; never overwrite the Owner's edits |

---

## 9. Role-Based User Journeys

**Standard chain:** Entry → Authentication → User Action → Validation → Business Logic → Processing → Data → Integration → Result → Notification → Completion.

### J-1 Vendor Onboarding (Super Admin → Owner)
| Step | Detail |
|---|---|
| Entry | Super Admin opens "Create Vendor" |
| Authentication | Super Admin session with role check |
| Action / Validation | Enter vendor data; validate uniqueness, plan active |
| Logic / Processing | Create vendor (Pending), Owner account, separate workspace and invitation |
| Data | Tenant, user, plan assignment stored |
| Communication | Activation email is sent |
| Result | Vendor listed as Pending |
| Notification | Activation email; in-app confirmation |
| Completion | Owner activates, sets password, completes setup wizard, tenant Active |
| Alternatives | Resend invite; expired invitation → send a new one |
| Failures | Email failure → retry (3 attempts) then flag "Delivery failed" with manual resend; duplicate email → rejected |
| Cancellation | Super Admin cancels pending vendor (soft delete) |

### J-2 Vendor Setup
Owner login → wizard (profile, location, currency/timezone, taxes, charges, payment method labels) → add categories/products/menus → add staff → ready to sell. Failure/skip: wizard incomplete blocks order creation until minimum set exists (one location, one product).

### J-3 Order (primary journey)
1. **Entry:** Staff opens app on mobile → **Auth** (session valid, tenant Active, plan not expired).
2. **Action:** New Order → choose Dine-in/Take-away → select menu/category → add items.
3. **Validation:** availability, stock, quantities.
4. **Logic:** totals engine applies discount, taxes, charges by order type.
5. **Discount check:** ≤ staff limit, else blocked.
6. **Processing:** confirm → unique transaction reference → bill number → stock movement.
7. **Data:** sale, snapshot and movement saved together on the device, then queued.
8. **Communication:** none external (bill by print, PDF or share).
9. **Result:** bill displayed.
10. **Payment:** offline method recorded → Paid.
11. **Notification:** low-stock alert if triggered.
12. **Completion:** status Completed; appears in analytics.

**Alternative:** hold/resume draft; switch type; split payment; pay later. **Failure:** connectivity loss has no effect on selling; the upload is retried and counted once. **Permission failure:** discount over limit or forbidden action → message with allowed limit; nothing saved. **Recovery:** unsaved draft restored from the device.

### J-4 Cancellation
Open order → Cancel → reason → confirm → stock restored → refund-due flag if paid → notification to Owner (if cancelled by staff) → analytics updated. Failure: already completed → guided to Return.

### J-5 Return
Open completed order → Return → select items/qty/reason/restock flag → refund computed → confirm → stock (if flagged) → refund recorded manually → analytics updated. Failure: over-quantity/window exceeded → rejected with reason.

### J-6 Analytics View
Owner opens Dashboard → picks period → validation of period/location → aggregation → render. Staff without visibility: analytics tab hidden; direct URL access returns permission-denied.

### J-7 Account Deletion & Restore
Owner requests deletion (or Super Admin initiates) → Super Admin confirms with reason → tenant Pending Deletion, logins blocked → day 25 warning → **restore path:** Super Admin restores ≤ day 30 → Active → **purge path:** day 30 job purges → confirmation record retained. Failure: purge job error → retry + alert, data remains locked.

### J-8 Staff Permission Change
Owner edits staff → saves → audit entry → staff's next request uses new limits. Failure: plan limit reached on creation.

### J-9 Catalog Bulk Import
Owner opens Import on a catalog screen → picks entity type → uploads a CSV/XLSX file → **Validation** each row independently → **Logic** upsert on the natural key → **Data** rows created or updated in one transaction → **Result** per-row report with row numbers for failures → Owner fixes the listed rows and re-uploads → success. Failure: unreadable/unsupported file → nothing imported; a bad value → only that row fails; oversized file → rejected whole. Cancellation: upload abandoned before confirm.

### J-10 Bill Retrieval by QR
Staff opens a confirmed order → bill shows a QR → scanning the code opens that vendor's bill with items and totals → staff may download it. Failure: signed out → sign in; unknown code → not found. Alternative: Owner publishes a menu → customer scans → read-only menu; unpublishing stops the link. A bill made offline is retrievable on other devices only after upload.

### J-11 Offline Trading & Reconnection
Staff confirm **Ready** while connected → connection drops → sell, refund and record stock as usual → waiting count shown → connection returns → upload → records combined → Owner reviews any exception.

### J-12 Day Close
Count cash → enter amount → note difference → check waiting records → close (allowed offline) → Owner reviews after upload.

---

## 10. End-to-End Business Workflows

### W-00 Online and Offline: one flow, two modes
Staff do the same steps in both modes. **Every record is saved on the device first**, so a connection that drops while sending cannot lose it.

| Activity | Online | Offline |
|---|---|---|
| Sale, payment record, stock movement | Saved on device, sent to base at once | Saved on device, waits, sent later |
| Cancel, return | Same | Allowed for this device's own orders; others need a connection or flagged Owner override `[R]` |
| Stock count, day close | Same | Same; Owner reviews after upload |
| Catalog, prices, staff, settings | Changed at base and sent to devices | Device uses the last received version; changes need a connection |
| Analytics | Up to date except devices still waiting | This device's records and last received data, clearly dated |
| Import, publish menu, first device setup, vendor administration | Available | Not available |
| Stock shown | Includes other devices' updates received | May miss other devices' sales |

```mermaid
flowchart TD
    A[Staff confirms sale or stock change] --> B[Save on device]
    B --> C{Base reachable?}
    C -- Yes --> D[Send to base at once]
    C -- No --> E[Keep waiting on device]
    E --> F[Connection returns]
    F --> D
    D --> G{Receipt confirmed?}
    G -- No --> E
    G -- Yes --> H[Base counts it once and combines all devices]
    H --> I{Shortage or conflict?}
    I -- Yes --> J[Owner reviews exception]
    I -- No --> K[Stock and analytics updated]
    J --> K
```

**Base** means the vendor's shared central record.

### W-01 Setup to first sale
Super Admin creates vendor → Owner activates → business setup → catalog and opening stock → staff and permissions → device approved and shows **Ready for offline use** → first sale. An interrupted setup download leaves the device not ready.

### W-02 Sale
Order type → items → availability and stock check → totals → discount check → confirm → saved with stock movement → payment recorded → bill → W-00 sends it. A cancelled cart creates nothing.

### W-03 Cancellation and return
Open order → reason → permission check → cancel before completion, or return after it → restock or waste → manual refund recorded → W-00. Rejected requests show the reason and may be corrected and resubmitted.

### W-04 Stock
Receive, waste, adjust or count → reason → confirm → movement saved → W-00 → shortage or low-stock alerts.

### W-05 Day close
Count cash → record difference → check waiting records → close → Owner reviews. Closing is allowed while offline.

### Approvals and statuses
| Record | Statuses | Decided by |
|---|---|---|
| Vendor | Pending → Active ⇄ Suspended → Pending Deletion → Purged | Super Admin |
| Order | Draft → Confirmed → Completed; Cancelled; Partially or Fully Returned | Staff within permission |
| Upload | Waiting → Sending → Confirmed; Needs attention | Automatic |
| Device | Pending → Active ⇄ Suspended → Retired | Owner |
| Exception | Open → In review → Resolved | Owner |

### Master end-to-end flow
```mermaid
flowchart TD
    A[Super Admin creates vendor and assigns plan] --> B[Owner activation email]
    B --> C[Owner sets password and completes setup wizard]
    C --> D[Owner builds catalog: categories, products, special menus]
    C --> E[Owner sets discount, tax and charge rules]
    C --> F[Owner creates staff with discount limit and revenue visibility]
    C --> F2[Owner publishes a menu: QR to public read-only page]
    F2 --> AB[Customer scans QR: menu displayed, read-only]
    D & E & F --> G[Staff or Owner logs in]
    D -. optional .-> D2[F-22: import catalog and stock from CSV/XLSX]
    D2 --> G
    G --> H[New Order: choose Dine-in or Take-away]
    H --> I[Add items and menu selection]
    I --> J{Stock and availability OK?}
    J -- No --> I
    J -- Yes --> K[Totals engine: discount, tax, charges]
    K --> L{Discount within limit?}
    L -- No --> K
    L -- Yes --> M[Confirm on device: bill number, snapshot, stock movement]
    M --> N[Record offline payment]
    N --> O[Order Completed]
    O --> O2[F-23: bill QR holds bill code only]
    M --> P{Cancel before completion?}
    P -- Yes --> Q[Cancellation: stock restored, refund due manual]
    O --> R{Return requested?}
    R -- Yes --> S[Return: refund manual, optional restock]
    O --> T[Analytics: Today, 2 Days, 7 Days, Week, Month]
    Q --> T
    S --> T
    M --> U[Low-stock alert if threshold crossed]
    M --> OQ[Waiting to upload]
    OQ --> CN{Connection available?}
    CN -- No --> OQ
    CN -- Yes --> CB[Combine all devices, count each record once]
    CB --> EX{Shortage or conflict?}
    EX -- Yes --> RV[Owner reviews exception]
    EX -- No --> T
    T --> V[Owner views analytics; staff only if permitted]
    W[Owner or Super Admin requests deletion] --> X[Tenant Pending Deletion, 30-day retention]
    X --> Y{Restore within 30 days?}
    Y -- Yes --> Z[Tenant Active again]
    Y -- No --> AA[Permanent purge]
```

**Control boundaries:** Super Admin sees account information only; vendor business data is visible only to that vendor's permitted users; the public menu is the one view that needs no sign-in and is read-only.

---

## 11. Functional Requirements

| ID | Requirement | Feature |
|---|---|---|
| FR-001 | Super Admin can create a vendor with required fields; the system creates a Pending tenant and Owner user and sends an activation email. | F-01 |
| FR-002 | Activation links expire after 72 h and can be resent by Super Admin. | F-01 |
| FR-003 | Owner email must be unique across the platform; duplicates are rejected with an explicit error. | F-01 |
| FR-004 | Super Admin can create, edit, activate and retire plans with named limits (staff count, locations); catalog size is never limited. | F-02 |
| FR-005 | Super Admin can assign a plan to a vendor and record manual subscription payment (date, amount, reference) and expiry date. | F-02 |
| FR-006 | System blocks a plan downgrade if the vendor's current usage exceeds the target plan limits. | F-02 |
| FR-007 | Super Admin can suspend, soft-delete and restore vendor accounts; all actions require a reason and are audited. | F-03 |
| FR-008 | On soft delete the system records the deletion date, blocks all vendor sign-ins, and schedules permanent removal 30 days later. | F-03 |
| FR-009 | Restore within 30 days returns the tenant to its prior status with all data intact. | F-03 |
| FR-010 | A daily job permanently purges tenants whose retention has elapsed and records a content-free purge record. | F-03 |
| FR-011 | Health dashboard displays vendor status counts, plan distribution, uptime, error rate, latency and job status, with no vendor financial or order content. | F-04 |
| FR-012 | Users authenticate with credentials; the session carries role and tenant; suspended or pending-deletion tenants and deactivated users are refused. | F-05 |
| FR-013 | Password reset uses a single-use link valid for 60 minutes. | F-05 |
| FR-014 | After 5 consecutive failed logins the account locks for 15 minutes. | F-05 |
| FR-015 | Every action is checked against the user's role and vendor; another vendor's records are reported as "not found". | F-05 |
| FR-016 | Owner can configure business profile, timezone, currency, locations, receipt text, negative-stock policy and week start day. | F-06 |
| FR-017 | Every order is assigned to exactly one location; single-outlet vendors get a default location. | F-06 |
| FR-018 | Owner can create staff accounts, assign locations, set discount limit (0–100 %), toggle revenue visibility, and set other permissions. | F-07 |
| FR-019 | Staff default to discount limit 0 % and revenue visibility off. | F-07 |
| FR-020 | Permission changes take effect on the staff member's next request. | F-07 |
| FR-021 | Owner can deactivate/reactivate staff without losing historical order attribution. | F-07 |
| FR-022 | Owner can create, edit, reorder, deactivate and soft-delete categories with unique names per tenant. | F-08 |
| FR-023 | Owner can create, edit, deactivate and soft-delete products with the fields in F-09; no limit on count. | F-09 |
| FR-024 | Product price edits apply to new orders only; existing orders are unchanged. | F-09 |
| FR-025 | Products marked unavailable or out of stock (when blocked) cannot be added to an order. | F-09 |
| FR-026 | Owner can create special menus containing any products, with optional menu-specific prices and schedule; menus can be selected during order entry. | F-10 |
| FR-027 | A special menu with no products cannot be activated. | F-10 |
| FR-028 | Owner can define discount presets, taxes (rate, scope, inclusive/exclusive) and charges (type, order-type applicability, taxable flag). | F-11 |
| FR-029 | Charges auto-apply according to the selected order type (e.g., packaging only for Take-away when so configured). | F-11 |
| FR-030 | Configuration changes never alter previously confirmed orders. | F-11 |
| FR-031 | Order creation requires an order type of Dine-in or Take-away before confirmation. | F-12 |
| FR-032 | The system computes item subtotal, discount, taxable base, taxes, charges and grand total per §13 and updates them live on every change. | F-12 |
| FR-033 | Discounts above the user's limit are rejected and the order remains unconfirmed. | F-12 |
| FR-034 | Confirming an order assigns a unique order number, snapshots prices/rules/totals, and records the stock movements together with the order, without needing a connection. | F-12 |
| FR-035 | Pressing Confirm repeatedly, or retrying, creates one order. | F-12 |
| FR-036 | Users can hold a draft order and resume it later. | F-12 |
| FR-037 | The order bill can be printed or exported as PDF showing the vendor details, order number, type, items, discount, taxes, charges, total and payment status. | F-12 |
| FR-038 | Order state transitions follow F-13 and each is logged with actor and timestamp. | F-13 |
| FR-039 | Editing a non-completed order recomputes totals, adjusts stock by the delta and writes an audit entry. | F-13 |
| FR-040 | Completed orders cannot be edited, only returned. | F-13 |
| FR-041 | Users can record payment already received using Cash, UPI or Card. Recording the outstanding amount saves the method and marks the order Paid. | F-14 |
| FR-042 | No feature initiates, verifies or processes online payments, refunds, or subscription charges. | F-14 |
| FR-043 | Owner can enable inventory tracking per product with opening stock and low-stock threshold. | F-15 |
| FR-044 | Every stock change creates an immutable ledger entry with actor, reason, quantity and device; running balances are calculated from the history. | F-15 |
| FR-045 | Stock at or below threshold raises a low-stock notification to the Owner once per crossing. | F-15 |
| FR-046 | The "block" policy prevents a device selling below the stock it knows about; shortages found after combining devices raise an exception. | F-15 |
| FR-047 | Authorized users can cancel non-completed orders with a mandatory reason; stock is restored and the order is excluded from revenue. | F-16 |
| FR-048 | Cancelling a paid order flags "Refund due (manual)" until the user marks it settled. | F-16 |
| FR-049 | Authorized users can return items from Completed orders within the return window, capturing reason and restock flag. | F-17 |
| FR-050 | Refund amount defaults to the proportional paid value including the item's share of discount, tax and charges, and may be adjusted by Owner only. | F-17 |
| FR-051 | Returned quantity cannot exceed purchased minus previously returned quantity. | F-17 |
| FR-052 | Analytics offers exactly five periods (Today, Last 2 Days, Last 7 Days, This Week, This Month) with a location filter. | F-18 |
| FR-053 | Analytics displays the metrics listed in F-18 and reconciles to underlying orders, returns and cancellations. | F-18 |
| FR-054 | Users without Revenue Visibility receive no monetary analytics by any route. | F-18 |
| FR-055 | Sales-by-staff is visible to Owner only. | F-18 |
| FR-056 | The system sends notifications per §16. | F-19 |
| FR-057 | The audit log records the events in F-20 and is filterable by date, user and event type for the Owner. | F-20 |
| FR-058 | All deletions of business records are soft deletes; hard deletion occurs only via tenant purge. | F-03/F-20 |
| FR-059 | Plan limits (staff, locations) are enforced when adding staff or locations. | F-02 |
| FR-060 | Expired plans move the tenant to read-only after the grace period; data remains viewable. | F-02 |
| FR-061 | Owner can upload a CSV or XLSX file to import categories, products, menus or inventory; the first row names the columns. | F-22 |
| FR-062 | The system validates each row independently and returns a per-row report; a failing row never blocks the valid rows. | F-22 |
| FR-063 | Import is an upsert on the natural key (`sku` for products/inventory, `name` for categories/menus); re-uploading a corrected file updates rather than duplicates. | F-22 |
| FR-064 | Import never deletes records absent from the file. | F-22 |
| FR-065 | Imported money values are kept exactly, with no rounding drift. | F-22 |
| FR-066 | An unreadable file, unsupported type, missing required column or over-limit file is rejected as a whole with nothing imported. | F-22 |
| FR-067 | Import is tenant-scoped from the session and may not write to another tenant's catalog. | F-22 |
| FR-068 | Every confirmed order shows a QR holding only the bill code; the bill can be viewed and downloaded. | F-23 |
| FR-069 | Scanning a bill QR opens that bill only for permitted users of the same vendor. | F-23 |
| FR-070 | Owner can publish a menu; the QR opens a hard-to-guess public link. | F-23 |
| FR-071 | The public menu response contains only name, description, price and image; it never exposes `sku`, stock, cost, tenant id, orders or revenue. | F-23 |
| FR-072 | The public menu page is read-only: no cart, no checkout, no ordering, no customer account. | F-23 |
| FR-073 | Unpublishing or replacing a menu link cancels the previous link immediately. | F-23 |
| FR-074 | QR payloads carry no prices, names, totals or customer data. | F-23 |
| FR-075 | Complete sales, permitted refunds, stock movements and day close with no connection. | F-24 |
| FR-076 | Save each record on the device before queuing it; keep it until receipt is confirmed. | F-24 |
| FR-077 | Upload automatically on reconnection, allow manual start, and show waiting count, last upload and failures. | F-24 |
| FR-078 | Count a repeated transaction reference once; hold the same reference with different content for review. | F-24 |
| FR-079 | Let the Owner approve, suspend and retire devices; support offline unlock on approved devices. | F-25 |
| FR-080 | Produce the same stock result whatever order device records arrive in. | F-26 |
| FR-081 | Raise exceptions for negative stock, over-refund, outdated price or tax, wrong device time and records from suspended users or accounts. | F-26 |
| FR-082 | Support opening float, cash in and out, closing count and difference notes. | F-27 |
| FR-083 | Offer starting templates by vendor type without separate builds. | F-28 |
| FR-084 | When online, send each saved record to base immediately; when offline or base cannot be reached, keep it on the device and send later, with no action needed from staff. | F-24 |
| FR-085 | Show the current mode (Online, Offline, Syncing, Needs attention) and the waiting count. | F-24 |

---

## 12. Non-Functional Requirements

| ID | Category | Requirement | Justification |
|---|---|---|---|
| NFR-PERF-1 | Speed | Adding items and recalculating feel instant (within 0.3 s) on a typical phone. | Counter speed |
| NFR-PERF-2 | Performance | Order confirmation is saved on a supported device within 1 s p95 `[A]`, connected or not. | BR-013, BR-016 |
| NFR-PERF-3 | Performance | Analytics for any of the five periods load ≤ 3 s p95 for tenants with up to 100k orders/month `[A]`. | Usability under volume |
| NFR-SCAL-1 | Growth | Support at least 1,000 vendors and busy-hour peaks of 50 orders per second overall `[A]`. | OQ-09 |
| NFR-AVL-1 | Availability | 99.9 % monthly availability of the central service `[A]`; order capture does not depend on it. | Offline-first |
| NFR-REL-1 | Reliability | An order and its stock movements are saved completely or not at all. | Data integrity |
| NFR-SEC-1 | Isolation | No vendor can see another's data by any route; this is tested before release. | BR-001 |
| NFR-SEC-2 | Security | Information is protected on devices, in transfer and in storage; passwords are protected and repeated sign-in attempts limited. | Protection |
| NFR-SEC-3 | Platform privacy | Platform staff cannot view vendor business data. | BR-002 |
| NFR-SEC-4 | Public menu | Only menu display details are visible publicly. | RULE-18 |
| NFR-PRIV-1 | Privacy | Customer name/phone are optional and used only for order records; deleted with tenant purge. | Data minimization |
| NFR-ACC-1 | Accessibility | Core screens meet recognised accessibility standards, with large touch targets. | Phone use |
| NFR-USE-1 | Usability | A first-time staff member completes an order in 6 taps or fewer beyond item selection `[A]`; usable on small phones. | Phone use |
| NFR-MNT-1 | Configurability | Taxes, charges and limits can be changed by the vendor without product changes. | BR-005 |
| NFR-OBS-1 | Monitoring | The platform team is alerted to failures in notifications, deletions and order recording. | F-04 |
| NFR-OFF-1 | Offline endurance | At least 7 days and 2,000 sales per device without connection `[A]` (OQ-21). | Mobile trading |
| NFR-OFF-2 | Integrity | No lost or duplicated records through closure, restart, battery loss or retries. | BR-017 |
| NFR-OFF-3 | Upload | A day's records upload within 5 minutes of a usable connection `[A]`. | Timely oversight |
| NFR-OFF-4 | Device privacy | A device holds only what its permitted users need; held information is protected. | BR-001, BR-007 |
| NFR-OFF-5 | Online speed | An online device's record reaches base within 10 s `[A]`. | Timely oversight |
| NFR-BKP-1 | Recovery | Base records are copied daily; at most 24 h of base data at risk and restored within 4 h `[A]`; copies of purged vendors expire within 35 days. | Recoverability |
| NFR-RET-1 | Data retention | Soft-deleted tenant data retained 30 days then purged; audit records of purge retained without content. | BR-011 |
| NFR-COMP-1 | Compliance | Applicable data-protection law (e.g., India DPDP Act if Indian users) to be confirmed. | OQ-10 |

---

## 13. Business Rules and Validations

| ID | Rule |
|---|---|
| RULE-01 | Tenant data is visible only to that tenant's Owner and permitted Staff. |
| RULE-02 | Order type is mandatory (Dine-in / Take-away). |
| RULE-03 | **Totals calculation order:** (1) Subtotal = Σ(unit price × qty). (2) Discount applied to subtotal (item-level first, then order-level). (3) Taxable base = subtotal − discount (+ taxable charges if flagged). (4) Tax = per applicable rate; for **inclusive** taxes the tax is extracted from price rather than added. (5) Non-taxable charges added. (6) Grand total rounded to the currency's minor unit; rounding difference stored separately. `[A]` order (OQ-11) |
| RULE-04 | A discount cannot exceed the actor's limit; Owner is unlimited but cannot exceed the subtotal. |
| RULE-05 | Charges apply by order type as configured. |
| RULE-06 | Confirmed orders snapshot all monetary rules; later changes do not affect them. |
| RULE-07 | Cancelled orders never count as sales; returns reduce revenue in the period of the return. |
| RULE-08 | Stock changes only through orders, edits, cancellations, returns or explicit adjustments. |
| RULE-09 | Soft-deleted records are hidden from operations but preserved for history until tenant purge. |
| RULE-10 | Tenant deletion retention = 30 days; restore allowed only within it. |
| RULE-11 | Staff never see revenue analytics unless Revenue Visibility is on. |
| RULE-12 | No online payment, gateway or online refund exists in the platform. |
| RULE-13 | Manual subscription payment only, recorded by Super Admin. |
| RULE-14 | Super Admin never accesses vendor business data. |
| RULE-15 | A failing import row never blocks valid rows; the per-row report is the contract. |
| RULE-16 | Import never deletes and never duplicates; it upserts on the natural key only. |
| RULE-17 | A QR holds only a short code or link, never financial, customer or vendor data. |
| RULE-18 | The public menu needs no sign-in, is read-only and is reachable only through its hard-to-guess link. |
| RULE-19 | A connection is never required to complete a permitted sale. |
| RULE-20 | A completed real-world sale is never rejected or deleted at upload; problems are flagged. |
| RULE-21 | Stock equals the sum of accepted movements; no device sends an overwriting total. |
| RULE-22 | One transaction reference counts once, however often it is sent. |
| RULE-23 | A count states stock at the counting time: late-arriving earlier movements are already included, later ones apply on top. |
| RULE-24 | After the vendor's maximum offline period, new sessions stop; waiting records are kept and can still upload. |
| RULE-25 | Suspension, plan expiry or deletion never silently discards offline records; they are accepted into review, up to permanent purge. At purge, device copies are removed when the device next connects. |
| RULE-26 | An order-level discount is shared across lines in proportion to value before tax is calculated, so mixed tax rates and partial returns stay correct. |
| RULE-27 | Staff without Revenue Visibility close cash by blind count: they enter the counted amount and do not see the expected figure. |
| RULE-28 | Every record is saved on the device first, in both modes, then sent to base. |
| RULE-29 | A connection without a reachable base counts as offline; selling is never delayed while the product waits for base. |

### Validation and error handling
| Workflow | Input validation | Business validation | Failure handling |
|---|---|---|---|
| Vendor creation | Formats, required | Unique email, plan active | Field errors; nothing partially created |
| Login | Format | Status of tenant/user, lockout | Generic error; lock notice |
| Catalog CRUD | Required, price ≥ 0, image limits | Unique name/SKU | Field-level messages; CSV per-row report |
| Bulk import (F-22) | File type, size, required columns present | Row-level: numeric columns, ≥0 price, resolvable references, uniqueness | Whole-file rejection for unreadable/oversized/missing-column; per-row report otherwise |
| QR / public menu (F-23) | n/a | Menu published and not empty; link valid | Cancelled link shows "not found"; bills require sign-in |
| Order create | ≥1 item, qty, type | Availability, stock, discount ≤ limit, plan not read-only | Block confirm with reason; draft preserved |
| Payment | Amount numeric | Covers total unless pay-later; split sums | Inline error |
| Cancel/Return | Reason required | State, window, quantities | Rejected with explanation |
| Analytics | Period in allowed list | Permission | Permission-denied or empty state |
| Deletion/restore | Confirmation | Within 30 days | Rejected after purge |

**Cross-cutting behaviors**
- **Duplicates:** a unique reference on every sale, payment, cancellation, return and stock movement; bill numbers unique by device series.
- **Timeouts:** a completed sale stays saved on the device and is sent later; it is never saved half-way.
- **Partial failures:** an order is saved completely or not at all; a failed notification never undoes it and is retried.
- **Integration failures:** email failure is non-blocking (F-01/F-05 give a manual resend path).
- **Permission failures:** a clear message; unavailable actions are hidden and always refused.
- **Invalid states:** e.g., editing a completed order, returning a non-completed order → rejected with current state shown.
- **Recovery:** drafts held on the device; restore for soft-deleted records (Owner, within tenant retention `[A]`); tenant restore by Super Admin within 30 days.

---

## 14. Roles and Permissions

| Role | Responsibilities | Permissions | Restrictions |
|---|---|---|---|
| **Super Admin** | Create/suspend/soft-delete/restore vendor accounts; manage plans; view platform health | R/W: vendor account records (name, contact, status, plan), plans, platform metrics (aggregate, non-financial) | **No access** to vendor orders, catalog, revenue, customers, staff activity. Cannot impersonate vendors. |
| **Vendor Owner** | Full control of own tenant: settings, staff, catalog, pricing, orders, inventory, analytics | R/W/Delete (soft) on all own-tenant data; set staff permissions; approve/void as configured | Own tenant only; cannot alter plan or account status (can request deletion) |
| **Vendor Staff** | Operate day-to-day within permissions | Create/view orders; view catalog; record payments; other actions per owner-granted permissions | Discount ≤ configured limit; revenue figures hidden unless permitted; no staff/settings/pricing-rule management; no hard deletes |

**Permission matrix** (● allowed, ○ not allowed, ◐ configurable by Owner):

| Capability | Super Admin | Vendor Owner | Vendor Staff |
|---|---|---|---|
| Manage vendor accounts & plans | ● | ○ | ○ |
| View platform health | ● | ○ | ○ |
| View vendor business data | ○ | ● | ○/◐ |
| Manage staff & permissions | ○ | ● | ○ |
| Manage categories/products/menus | ○ | ● | ◐ (edit availability/stock only by default `[A]`) |
| Manage discount/tax/charge rules | ○ | ● | ○ |
| Create orders | ○ | ● | ● |
| Apply order discount | ○ | ● (unlimited) | ◐ (up to limit) |
| Cancel order | ○ | ● | ◐ |
| Process return | ○ | ● | ◐ |
| View revenue/analytics | ○ | ● | ◐ (Revenue Visibility flag) |
| Adjust inventory | ○ | ● | ◐ |
| View audit log | ○ (platform-level events only) | ● | ○ |

`[A]` Configurable staff permissions beyond discount limit and revenue visibility are assumed for cancel, return, inventory and catalog edit. The Idea names only the first two explicitly (OQ-05).

---

## 15. Data and Information Requirements

**Core entities and ownership**

| Entity | Owner | Key attributes | Lifecycle |
|---|---|---|---|
| Plan | Platform | name, limits, status | Active → Retired (soft) |
| Tenant (Vendor) | Platform (metadata) | name, status, plan, timezone, currency, deletion date, removal date | Pending → Active ⇄ Suspended → Pending Deletion → Purged |
| User | Tenant (Super Admin: platform) | role, email, status, location scope, discount limit, revenue visibility, permissions | Invited → Active ⇄ Deactivated |
| Location | Tenant | name, address, active | Active ⇄ Inactive (soft) |
| Category | Tenant | name, order, active | soft-delete |
| Product | Tenant | name, price, category(ies), SKU, tracking flag, availability | soft-delete |
| Special Menu / Menu Item | Tenant | name, schedule, product prices, public link, published | soft-delete |
| Import Batch (optional `[R]`) | Tenant | entity, filename, counts, report, actor | retained as history |
| Discount / Tax / Charge rule | Tenant | type, value, scope, version | versioned, soft-delete |
| Order / Order Item | Tenant | number, type, location, staff, status, totals snapshot, rules snapshot | Draft → Completed / Cancelled |
| Payment Record | Tenant | method label, amount, change, reference | immutable |
| Cancellation / Return / Return Item | Tenant | order ref, reason, amounts, restock flag | immutable |
| Stock Ledger | Tenant | product, location, quantity change, reason, actor, device, time, reference | immutable |
| Notification | System | recipient, channel, status | rolling retention |
| Audit Event | System/Tenant | actor, action, entity, before/after, timestamp | immutable |
| Device | Tenant | name, assigned users, status, last upload | Pending → Active ⇄ Suspended → Retired |
| Waiting Record | Tenant | reference, type, status, failure reason | Waiting → Sending → Confirmed / Needs attention |
| Exception | Tenant | type, linked records, resolution | Open → In review → Resolved |
| Cash Session | Tenant | float, cash movements, counted, expected | Open → Closed → Reviewed |

**Relationships:** a plan covers many vendors; a vendor has many users, locations, categories, products, menus and orders; products and categories or menus link many-to-many; an order has items, payments, returns or a cancellation; a product has many stock movements.

**Data inputs/outputs:** inputs via forms, CSV/XLSX import (F-22); outputs are bills (print/PDF, QR per F-23), QR-coded menus (F-23), analytics views, optional CSV export of orders and stock for Owner `[R]`.

**Validations:** money as decimal, ≥ 0; quantities positive; unique constraints (tenant-scoped) for category name, SKU, order number; timezones/currencies from standard lists.

**Retention/audit:** business records retained while tenant active; soft-deleted items retained until tenant purge; tenant soft delete 30 days; audit events retained 24 months `[A]` (OQ-12) except when purged with the tenant, and content-free purge record retained.

### External dependencies for information
| External need | Purpose | If it fails |
|---|---|---|
| Email delivery | Activation, password reset, alerts, expiry notices | Business action still completes; mark failed and allow resend |
| Safe copy of records | Recovery | Platform team alerted and retries |

No payment processing link exists, by client directive.

---

## 16. Notifications and Communication Flows

| Notification | Channel | Trigger | Recipient | Purpose | Timing | Failure handling |
|---|---|---|---|---|---|---|
| Vendor activation | Email | Vendor created / resend | Owner | Activate account | Immediate | Retry ×3; Super Admin can resend |
| Staff invitation | Email | Staff created | Staff | Activate account | Immediate | Same |
| Password reset | Email | Request | User | Reset password | Immediate | Retry; user may re-request |
| Low stock | In-app (+ email `[R]`) | Stock ≤ threshold | Owner (Staff if permitted) | Restock | Immediate, once per crossing | Retried in-app on next load |
| Out of stock | In-app | Stock = 0 | Owner, on-shift staff | Awareness | Immediate | Same |
| Order cancelled by staff | In-app | Cancellation | Owner | Oversight | Immediate | Same |
| Refund due (manual) | In-app | Paid order cancelled/returned | Owner | Ensure manual settlement | Immediate + daily reminder until resolved | Same |
| Plan change/expiry warning | Email + in-app | Assignment; 7 days and 1 day before expiry | Owner | Continuity | Scheduled | Retry ×3 |
| Account suspended/deleted/restored | Email | Status change | Owner | Transparency | Immediate | Retry ×3 |
| Purge warning | Email | Day 25 of retention | Owner | Last chance to restore | Scheduled | Retry ×3 |
| Platform alerts (job failure, error spike) | In-app/email | Threshold breach | Super Admin | Operations | Immediate | Escalation channel |
| Records waiting too long / failed | On screen; in-app after upload | Vendor threshold | Staff, Owner | Prevent loss | When detected | Stays visible until resolved |
| Stock shortage or refund conflict | In-app | Combining records | Owner | Resolve | After upload | Same |

`[Q]` SMS/push are not required by the Idea; excluded until confirmed (OQ-13).

---

## 17. Edge Cases and Exception Handling

| # | Scenario | Expected behavior |
|---|---|---|
| EC-01 | Two staff sell the last unit | A device that has received the first sale blocks the second; if both sell before updates arrive, both are kept and an exception is raised |
| EC-02 | Price changes while an order is being drafted | Draft keeps captured price; user warned on confirm with option to refresh |
| EC-03 | Staff discount limit lowered during a session | Next request enforces the new limit |
| EC-04 | Staff deactivated while logged in | Ended when the device next connects; earlier records are accepted and flagged |
| EC-05 | Product soft-deleted after use in orders | Historical orders unchanged; hidden from new sales |
| EC-06 | Order crosses midnight (created before, completed after) | Attributed to the confirmation timestamp's day |
| EC-07 | Tax rule edited after orders exist | Past orders unaffected (snapshot) |
| EC-08 | Return of an order that used a percentage discount | Refund uses the item's proportional share of the discount |
| EC-09 | Cancel then attempt to reuse order number | Not reused |
| EC-10 | Tenant deleted with open Draft orders | Drafts frozen; purged with tenant |
| EC-11 | Restore attempt on day 31 | Rejected; the purge has run |
| EC-12 | Plan expires mid-shift | Grace period keeps operations; then read-only; sales already made offline still upload |
| EC-13 | Zero-value order (100 % discount) | Allowed only for Owner; payment "no charge" |
| EC-14 | Staff with revenue visibility off opens an analytics deep link | Permission-denied page |
| EC-15 | Special menu price lower than base price | Menu price applies only within that menu |
| EC-16 | Product without inventory tracking | No stock checks or ledger entries |
| EC-17 | Currency changed after orders exist | Existing orders keep the original currency; analytics warns of mixed-currency data unless F-21 multi-currency is approved (OQ-02) |
| EC-18 | Analytics period with no orders | Zeros and empty-state message |
| EC-19 | Duplicate Owner email in another tenant | Rejected |
| EC-20 | Network drop after Confirm tap | Sale stays saved on the device; retry counts once |
| EC-21 | Import file has a duplicate natural key within itself | Later row wins; earlier rows reported as updated; no duplicate records |
| EC-22 | Import file references a category or SKU that does not exist | That row fails with a per-row message; all other rows import |
| EC-23 | Import file is header-only or empty | Accepted, reports 0 imported / 0 failed; no error |
| EC-24 | Import file exceeds the size limit | Rejected as a whole with a clear reason; nothing imported |
| EC-25 | Import file has unreadable characters | Affected rows reported individually |
| EC-26 | Menu is unpublished after a customer scanned its QR | Link resolves to not-found; customer sees no menu content |
| EC-27 | A bill QR is scanned by someone outside the tenant | Session/auth gate applies; no bill data is returned to an unauthenticated caller |
| EC-28 | Published menu contains zero available products | Page renders with an empty-state message rather than failing |
| EC-29 | Owner re-uploads a file that omits previously imported rows | Omitted rows are left untouched, not deleted |
| EC-30 | Phone lost with records waiting | Suspend it; show last upload time; rebuild from bills or cash count as marked late entries; if the phone returns, hold its records for review to avoid doubling |
| EC-31 | App removed or device reset with records waiting | Records may be lost; warn beforehand wherever possible |
| EC-32 | Two offline devices refund the same order | Over-refund flagged for Owner |
| EC-33 | Device clock wrong | Flag it; keep that device's own order; Owner confirms affected day |
| EC-34 | Device storage nearly full | Warn early; never discard waiting records |
| EC-35 | Waiter opens a table order offline; cashier uses another device | Other device cannot see it until upload; take payment on the first device |
| EC-36 | Price or tax changed while a device was offline | Keep what the customer was charged; flag |
| EC-37 | One waiting record keeps failing | Mark Needs attention; unrelated records continue |
| EC-38 | External card terminal result unclear | Do not mark Paid until staff confirm; allow pay-later |
| EC-39 | Connection drops while a record is being sent | It stays waiting; resent later and counted once |
| EC-40 | Weak signal switching on and off | Selling is unaffected; sending resumes without staff action |
| EC-41 | Device has signal but base is unavailable | Treated as offline |

---

## 18. MVP and Feature Prioritization

| Priority | Scope | Reason |
|---|---|---|
| MVP, build first | F-12, F-15, F-24, F-26 | Selling, stock and online/offline recording carry the highest risk |
| MVP, needed to trade | F-01 to F-09, F-11, F-13, F-14, F-16, F-17, F-25 | Vendors cannot operate without them |
| MVP, trust and control | F-18, F-19, F-20, F-27, F-28 | Insight, accountability and day close |
| MVP, movable `[R]` | F-10, F-22, F-23 | Valuable and requested, but may follow if the date is at risk; needs client approval |
| Phase 2 | Items under F-21 once confirmed: multi-currency | Not yet confirmed |
| Future | AI forecasting; integrated purchasing and loyalty `[R]` | Optional |

Pilot with at least three contrasting vendor types, including one dine-in vendor, and test with real connection loss.

---

## 19. Dependencies and Constraints

### Dependencies
Client answers to §22; tax advice for each launch region; email delivery; supported phones and printers; pilot vendors; support readiness.

### Constraints
- No online payment processing.
- Offline devices cannot see each other's latest sales.
- First device setup needs a connection.
- Records not yet uploaded exist only on that device.
- Budget, timeline and team size are not yet stated.

### Risks
| ID | Risk / Dependency | Impact | Mitigation |
|---|---|---|---|
| RK-01 | Vendor data exposed to another vendor | Critical | Isolation testing and independent security review |
| RK-02 | Poor connectivity for street vendors vs "fully online" | High adoption risk | Offline-first (F-24); field pilot with real connectivity loss; delivery team to confirm early that the intended mobile experience supports it reliably |
| RK-03 | Tax rules vary by region | Medium | Fully configurable taxes; legal review per launch region |
| RK-04 | Manual subscription payments may cause collection delay | Medium | Expiry reminders, grace period |
| RK-05 | Manual refund tracking errors | Medium | "Refund due" flags and reminders |
| RK-06 | Slowness at peak volume | High | Peak-load trials against NFR targets |
| RK-07 | Name "Bizly" trademark conflict | Low–Medium | Clearance search before launch |
| RK-08 | Records lost with a device before upload | High | Frequent upload, visible waiting count, warnings, EC-30 recovery |
| RK-09 | Client or vendors expect zero overselling | High | Agree OQ-20 in writing; explain in onboarding |
| RK-10 | Offline work enlarges first-release effort | High | Build and test it first; defer F-23 menu QR or F-22 if schedule requires `[R]` |
| DP-01 | Email provider availability | Medium | Retry + manual resend |
| DP-02 | Section 37 content missing | Medium | OQ-02 |

---

## 20. KPIs and Success Criteria

| Metric | Target |
|---|---|
| Vendor onboarding-to-first-order time | ≤ 30 min median |
| Order entry time (item selected → confirmed) | ≤ 20 s median |
| Order calculation accuracy (audited) | 100 % |
| Cross-tenant data incidents | 0 |
| Uptime | ≥ 99.9 % |
| Weekly active vendors / total | ≥ 60 % |
| Support tickets about wrong totals | < 1 % of vendors/month |
| Stock-out incidents on tracked items (vs baseline) | −30 % after 90 days |
| Sales blocked by connectivity | 0 |
| Duplicated or lost records on working devices | 0 |
| Records uploaded within 24 h | ≥ 99 % |

---

## 21. Acceptance Criteria

| ID | Given → When → Then |
|---|---|
| AC-01 | **Given** Super Admin with an active plan **When** they submit valid vendor data **Then** a Pending tenant and Owner are created and an activation email is queued. |
| AC-02 | **Given** an existing Owner email **When** Super Admin creates another vendor with it **Then** creation is rejected and no records are created. |
| AC-03 | **Given** a vendor using 5 staff **When** Super Admin assigns a plan limited to 3 staff **Then** the change is blocked with an explanation. |
| AC-04 | **Given** an Active vendor **When** Super Admin soft-deletes it with a reason **Then** logins fail, permanent removal is set 30 days later, and the Owner is emailed. |
| AC-05 | **Given** a vendor deleted 10 days ago **When** Super Admin restores it **Then** the tenant is usable again with all original data; **Given** day 31 **Then** restore is rejected. |
| AC-06 | **Given** Super Admin opens health **When** the dashboard loads **Then** only aggregate metrics appear and no vendor orders or revenue are displayed. |
| AC-07 | **Given** valid credentials of an Active tenant user **When** they log in **Then** they land on their role home with the tenant scope. |
| AC-08 | **Given** a Suspended tenant **When** its Owner logs in **Then** access is refused with a status message. |
| AC-09 | **Given** a new Owner **When** they complete the setup wizard **Then** a default location, currency and timezone exist and ordering becomes available once a product exists. |
| AC-10 | **Given** an Owner **When** they create staff with 10 % discount limit and revenue visibility off **Then** those values are saved and effective on the staff's next request. |
| AC-11 | **Given** a staff account **When** it attempts to edit staff permissions **Then** the action is denied. |
| AC-12 | **Given** a category name already exists **When** an Owner creates a duplicate **Then** it is rejected. |
| AC-13 | **Given** an Owner creates their 5,000th product **When** they save **Then** it succeeds (no cap). |
| AC-14 | **Given** an active special menu **When** staff start an order **Then** the menu is selectable and menu-specific prices apply only to its items. |
| AC-15 | **Given** a packaging charge configured for Take-away only **When** a Dine-in order is built **Then** no packaging charge is added; **When** switched to Take-away **Then** it is added. |
| AC-16 | **Given** confirmed orders **When** the tax rate is changed **Then** those orders' totals remain unchanged. |
| AC-17 | **Given** an order without order type **When** confirm is pressed **Then** it is blocked with a message. |
| AC-18 | **Given** items, a 10 % discount, an 5 % tax and a fixed charge **When** totals compute **Then** the result matches RULE-03 exactly to the minor currency unit. |
| AC-19 | **Given** a staff limit of 10 % **When** they apply 15 % **Then** it is rejected and no order is confirmed; **When** 10 % **Then** accepted. Double-tapping Confirm creates exactly one order. |
| AC-20 | **Given** a Completed order **When** a user attempts to edit it **Then** the edit is refused and Return is offered. |
| AC-21 | **Given** an unpaid order **When** authorized staff records the outstanding balance as Cash, UPI or Card **Then** the order is Paid and the selected method appears on the receipt. A retry records the payment once. |
| AC-22 | **Given** a tracked product with stock 10 **When** an order for 3 is confirmed **Then** stock is 7 and a ledger entry exists. |
| AC-23 | **Given** stock 1 with the block policy **When** one online device sells it and a second has received that update **Then** the second is blocked. Near-simultaneous or offline sales follow AC-41. |
| AC-24 | **Given** a Confirmed paid order **When** cancelled with a reason **Then** stock is restored, revenue excludes it, and "Refund due (manual)" appears. |
| AC-25 | **Given** a Completed order of 3 units **When** 1 unit is returned with restock **Then** stock +1, refund is proportional, and status is Partially Returned. |
| AC-26 | **Given** 3 units purchased and 3 already returned **When** another return is attempted **Then** it is rejected. |
| AC-27 | **Given** an Owner **When** they select each of the five periods **Then** figures match the sum of underlying orders/returns/cancellations for the period definitions in F-18. |
| AC-28 | **Given** staff with Revenue Visibility off **When** they use the app **Then** no analytics or monetary totals are available by any route. |
| AC-29 | **Given** dine-in and take-away orders **When** viewing analytics **Then** count and value are shown for each type. |
| AC-30 | **Given** stock crosses a threshold **When** the order confirms **Then** exactly one low-stock notification is created. |
| AC-31 | **Given** a discount override or price change **When** it occurs **Then** an audit event with actor, time and before/after values is stored. |
| AC-32 | **Given** a valid CSV/XLSX of 100 products **When** the Owner imports it **Then** 100 products exist in the tenant and the report shows `imported: 100`. |
| AC-33 | **Given** an import file where 3 rows have invalid values **When** it is imported **Then** the 97 valid rows are created and the report lists exactly 3 failures with row numbers and reasons; nothing is rolled back. |
| AC-34 | **Given** an Owner re-uploads a file changing one product's price **Then** that product is updated, no duplicate is created, and products absent from the file are untouched. |
| AC-35 | **Given** an unreadable file or a file missing the `price` column **When** it is uploaded **Then** the import is rejected as a whole with a clear reason and zero records are written. |
| AC-36 | **Given** a Confirmed order **When** the bill is shown **Then** a QR holding only the bill code appears, the bill can be downloaded, and scanning it opens that order for a permitted user. |
| AC-37 | **Given** an Owner publishes a menu **When** a customer scans its QR without logging in **Then** the menu's name, description, price and image are displayed and no cart or checkout exists. |
| AC-38 | **Given** a published menu **When** it is viewed **Then** no product code, stock, cost, vendor reference, order or revenue is shown, and a cancelled link shows "not found". |
| AC-39 | **Given** an approved device with no connection **When** a full day is traded **Then** no sale is blocked and all records upload once each after reconnection. |
| AC-40 | **Given** an upload in progress **When** the connection drops repeatedly or the device restarts **Then** nothing is lost or doubled. |
| AC-41 | **Given** stock 10 **When** two offline devices each sell 7 and reconnect in either order **Then** both sales remain, stock is −4 and one exception is raised. |
| AC-42 | **Given** a count made while another device is offline **When** its sales upload **Then** stock follows RULE-23. |
| AC-43 | **Given** a stock import after sales **When** it is applied **Then** an adjustment is recorded and no sales history is overwritten. |
| AC-44 | **Given** staff without Revenue Visibility **When** they close cash **Then** no expected or sales total is shown. |
| AC-45 | **Given** a suspended device holding earlier sales **When** it reconnects **Then** they are held for review, not discarded. |
| AC-46 | **Given** an online device **When** a sale is confirmed **Then** it reaches base within 10 seconds `[A]` without staff action. |
| AC-47 | **Given** an offline device **When** the connection returns **Then** waiting records are sent automatically, once each. |
| AC-48 | **Given** base cannot be reached **When** a sale is confirmed **Then** it completes as quickly as when online and shows as waiting. |

---

## 22. Assumptions and Open Questions

### Assumptions
Numbered inferences (all tagged `[A]` above). Key ones:

| ID | Assumption |
|---|---|
| A-01 | Analytics period definitions as in F-18 (calendar-based, vendor timezone; week starts Monday by default). |
| A-02 | Staff discount limit is a percentage cap (optionally plus a max amount). Over-limit is blocked, not routed for approval. |
| A-03 | Cash, UPI and Card are fixed manual payment methods. |
| A-04 | Subscription payments are recorded manually by Super Admin; 7-day grace then read-only on expiry. |
| A-05 | One Owner account per tenant; multiple locations belong to that tenant. |
| A-06 | Default return window is 7 days. |
| A-07 | Order lifecycle intermediate states (Preparing/Ready) are optional. |
| A-08 | Login via email; desktop use is supported through the responsive layout. |
| A-09 | Performance, availability, recovery and volume targets in §12 are provisional. |
| A-10 | Offline-first working is in the first release (pending OQ-18). Multi-currency and AI forecasting remain Phase 2 candidates. |
| A-11 | Audit retention 24 months. |
| A-12 | Language is English at launch; localization is deferred. |
| A-13 | Import shows its row report when it finishes; handling very large files is deferred. |
| A-14 | Stock is held per location; each device belongs to one location at a time (pending OQ-07). |

### Open questions
| ID | Question | Why it matters |
|---|---|---|
| OQ-01 | Confirm the final product name (Bizly) and complete a trademark/domain check. | Branding |
| OQ-02 | Provide Section 37. Are multi-currency and AI forecasting in the first release? (Offline working is now covered by OQ-18.) | Scope |
| OQ-03 | Expiry behavior after a plan lapses: grace length, read-only vs lockout? What are plan tiers and limits? | Monetization |
| OQ-04 | Return window and refund rules (max period, who may approve, partial-amount refunds)? | Returns |
| OQ-05 | Which additional staff permissions (cancel, return, inventory, catalog edit) should be configurable? | RBAC |
| OQ-06 | Are product variants/add-ons/sub-categories required? | Catalog model |
| OQ-07 | Is stock tracked per location, or per tenant? | Inventory |
| OQ-08 | Are purchase/supplier management, expenses or profit (cost price) tracking required ("profitability" is in the vision)? | Analytics scope |
| OQ-09 | Expected volumes and target SLAs (tenants, orders/day, peak orders/second)? | NFR sizing |
| OQ-10 | Launch region(s), tax/compliance requirements (GST/VAT, e-invoicing, data protection)? | Compliance |
| OQ-11 | Tax/charge/discount calculation order and rounding rule per region? | Billing accuracy |
| OQ-12 | Audit and order-data retention beyond tenant lifecycle? | Legal |
| OQ-13 | Are SMS/push notifications or customer-facing receipts (SMS/WhatsApp) desired? | Integrations |
| OQ-14 | Should discounts above a staff limit be routable for owner approval instead of blocked? | Workflow |
| OQ-15 | Is data export (CSV) needed for owners before account deletion? | Data lifecycle |
| OQ-16 | Does the client accept a public **read-only** menu QR (F-23), given line 86 excludes customer-facing QR *ordering*? The page has no cart, no checkout and no customer account. | Scope — confirm before F-23 ships |
| OQ-17 | Is legacy `.xls` import required, or is `.xlsx` + CSV sufficient? | F-22 |
| OQ-18 | Do you approve replacing "fully online" with offline-first in the first release? | Scope, schedule |
| OQ-19 | May a device refund another device's sale offline? Proposed: only with a flagged Owner override. | Money risk |
| OQ-20 | Is detecting oversell enough (proposed), or should some items be limited to one device or a per-device share? | Stock accuracy |
| OQ-21 | Maximum offline days, devices per vendor, and should plans limit devices? | Sizing, plans |
| OQ-22 | Are per-device bill number series acceptable under local tax rules? | Compliance; confirm with a tax adviser |
| OQ-23 | RULE-02 forces Dine-in/Take-away, which does not fit market stalls, retail or services. Add a "Counter sale / Service" type? Not applied until approved. | "Any vendor type" |
| OQ-24 | While online, should the last units of chosen items be checked with base before confirming? It adds a short wait. Proposed: no. | Stock accuracy |

---

## 23. Requirement Traceability

| Business Objective | Business Req. | Module | Feature | Functional Req. | User Flow | Acceptance |
|---|---|---|---|---|---|---|
| BO-4 | BR-001, BR-002 | M2, M1 | F-05, F-04 | FR-011, 012, 015 | J-1, J-3 | AC-06–08 |
| BO-5, BO-7 | BR-011, BR-014 | M1 | F-01, F-02, F-03 | FR-001–010, 059, 060 | J-1, J-7 | AC-01–05 |
| BO-1 | BR-003 | M5, M13 | F-08, F-09, F-10, F-22 | FR-022–027, 061–067 | J-2, J-9 | AC-12–14, 32–35 |
| BO-1, BO-2 | BR-001, BR-004 | M7, M14 | F-12, F-23 | FR-031–040, 068–069 | J-3, J-10 | AC-17–20, 36 |
| BO-1, BO-2 | BR-001, BR-005 | M14 | F-23 | FR-070–074 | J-10 | AC-37, AC-38 |
| BO-1 | BR-004, BR-005 | M6, M7 | F-11, F-12, F-13 | FR-028–040 | J-3 | AC-15–20 |
| BO-1 | BR-012 | M7 | F-14 | FR-041, 042 | J-3 | AC-21 |
| BO-3 | BR-006, BR-007 | M4 | F-07 | FR-018–021 | J-8 | AC-10, 11 |
| BO-3 | BR-008 | M8 | F-15 | FR-043–046 | J-3 | AC-22, 23, 30 |
| BO-3 | BR-009 | M9 | F-16, F-17 | FR-047–051 | J-4, J-5 | AC-24–26 |
| BO-2 | BR-010 | M10 | F-18 | FR-052–055 | J-6 | AC-27–29 |
| BO-6 | BR-013 | all | all | NFR-PERF, SCAL, AVL | J-3 | AC-18, 19 |
| BO-7 | BR-015 | M12 | F-20 | FR-057, 058 | J-7 | AC-31 |
| BO-1, BO-6 | BR-016, BR-017 | M15 | F-24, F-25 | FR-075–079 | J-3, J-11 | AC-39, 40, 45 |
| BO-3 | BR-018 | M15 | F-26 | FR-080, 081 | J-11 | AC-41–43 |
| BO-2, BO-3 | BR-019 | M16 | F-27 | FR-082 | J-12 | AC-44 |
| BO-1 | BR-003 | M3 | F-28 `[R]` (supports "any vendor type") | FR-083 | J-2 | Pilot sign-off |
