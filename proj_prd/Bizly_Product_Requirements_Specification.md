# Bizly — E2E Product Requirements Specification

| Item | Value |
|---|---|
| Product | **Bizly** (working name; trademark/domain check pending, see OQ-01) |
| Type | Multi-tenant, mobile-first web application for independent vendors |
| Document status | Draft v1.0 for client validation |
| Source of truth | Project Idea provided by the client |

**Requirement classification tags used throughout:** `[E]` Explicit (stated or clearly required by the Project Idea) · `[R]` Recommended (not requested) · `[A]` Assumption (inferred) · `[Q]` Open question.

**Client directives applied:** (1) the product name is not "Zenith"; (2) **no online payment method is maintained**. There is no payment gateway, no online checkout, no card/UPI/wallet processing by the platform, and no online subscription billing.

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

---

## 1. Executive Summary

Bizly lets independent vendors, from a single street stall to a multi-location enterprise, run daily operations from a phone: build a catalog, take dine-in and take-away orders, apply configurable discounts, taxes and charges, track stock, handle cancellations and returns, and see financial analytics for Today, Last 2 Days, Last 7 Days, This Week and This Month. Platform Owners (Super Admin) manage vendor accounts, subscription plans and platform health **without access to vendor business data**. Vendor Staff work under owner-configured permissions (discount limit, revenue visibility). Tenant data is strictly isolated, accounts are soft-deleted with 30-day retention, and the system is fully online and sized for high order volumes.

Payments are **recorded, not processed**: staff mark how an order was settled (e.g., cash) after the customer pays outside the platform.

## 2. Project Overview `[E]`

- Multi-tenant SaaS with strict per-vendor data isolation.
- Mobile-first responsive web app (no native app in scope).
- Three roles: Super Admin, Vendor Owner, Vendor Staff.
- Unlimited product catalog organized by categories and special menus.
- Order capture with order type (Dine-in / Take-away).
- Configurable discounts, taxes, charges.
- Inventory tracking, cancellations, returns.
- Analytics for five fixed periods.
- Soft-delete of accounts, 30-day retention.
- Named differentiators (multi-currency, offline PWA, AI forecasting) referenced as "Section 37" of the client's source material. That section was **not supplied**; see §25–26.

## 3. Problem Statement `[E/A]`

Small and mid-size vendors track orders on paper or in generic tools that lack tax/discount handling, stock awareness and period-based financial visibility. Enterprises need staff control without exposing revenue data. Platform operators need to onboard and govern many vendors without seeing their business data. Existing tools are often desktop-oriented, expensive for micro-vendors, or lack tenant privacy.

## 4. Business Objectives

| ID | Objective |
|---|---|
| BO-1 | Enable a vendor of any size to record every order accurately with correct totals. |
| BO-2 | Give vendors clear profitability and performance visibility across five time periods. |
| BO-3 | Prevent stock-outs and revenue leakage via inventory tracking and controlled discounts. |
| BO-4 | Protect vendor data privacy and isolate tenants completely. |
| BO-5 | Let the platform owner manage vendors, plans and platform health at scale. |
| BO-6 | Support high order volumes with responsive mobile use. |
| BO-7 | Ensure recoverable, auditable account lifecycle (soft delete, 30-day retention). |

## 5. Product Vision

Every vendor, whatever its size, runs its counter, kitchen and books from one phone-friendly workspace that is accurate, private and simple.

## 6. Target Users & Personas

| Persona | Profile | Needs |
|---|---|---|
| **Ravi, street-stall Vendor Owner** | 1 outlet, 0–2 helpers, phone only | Fast order entry, simple daily totals, cash recording |
| **Meera, multi-location Vendor Owner** | Multiple outlets, 10+ staff | Staff control, discount caps, per-period analytics, inventory |
| **Arun, Vendor Staff (cashier)** | Takes orders on shared/own phone | Quick billing, clear limits, no confusion about permissions |
| **Priya, Platform Owner (Super Admin)** | Runs the platform | Onboarding, plans, suspension, health monitoring, no data snooping |

**Stakeholders:** Platform Owner, Vendor Owners, Vendor Staff, end customers (indirect; receive bills, no login), product/engineering/QA teams, support team.

## 7. Scope & Out of Scope

### In scope `[E]`
Tenant/vendor management, plans, auth & RBAC, vendor settings, staff & permissions, categories, products, special menus, pricing rules (discount/tax/charge), order capture (dine-in/take-away), manual payment recording, inventory, cancellations, returns, analytics (5 periods), notifications, audit log, soft-delete lifecycle, platform health.

Also in scope by client request (2026-10-01), documented as **F-22 Bulk Import** and **F-23 QR Codes**:
- Bulk import of categories, products, menus and inventory from CSV and XLSX files (F-22).
- QR codes on bills, downloadable and scannable for bill retrieval (F-23).
- QR codes on published menus resolving to a **read-only** public menu page (F-23).

### Out of scope
- **Any online payment: gateways, online checkout, card/UPI/wallet processing, payment links, online subscription billing.**
- Customer-facing **ordering** app and customer accounts. A public **read-only** menu display is permitted by F-23; it has no cart, no checkout and no customer account. See OQ-16.
- Customer accounts, login or session for end customers.
- Delivery/logistics management.
- Native mobile apps.
- Accounting/ERP integration, payroll, supplier/purchase-order management (`[A]`, confirm in OQ-08).
- Super Admin access to any vendor business data (orders, catalog, revenue, customers).

## 8. User Roles & Permissions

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

## 9. Product Modules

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

**Module business rules & E2E flow (summary):**

- **M1:** Super Admin creates vendor → invitation to Owner → Owner activates → plan assigned → status changes (Active/Suspended/Pending Deletion) → after 30 days purge. Rule: Super Admin views account metadata only.
- **M2:** Credentials → session → role + tenant scope resolved on every request. Rule: every data query is tenant-scoped.
- **M3:** Owner completes profile, locations, currency, tax mode, timezone, order settings before first order.
- **M4:** Owner creates staff → sets discount limit, revenue visibility, other permissions → staff activates via invite.
- **M5:** Category → product (belongs to ≥1 category) → optional inclusion in special menus → availability toggle.
- **M6:** Owner defines discount presets, taxes, charges → applied per order by calculation rules (§15).
- **M7:** Select order type → add items → apply discount → totals computed → confirm → record payment → complete.
- **M8:** Tracked products decrement on confirmation; restored on cancellation; returns restore only if flagged resellable.
- **M9:** Cancellation (before completion) or return (after completion) with reason; stock and totals adjusted; recorded in analytics.
- **M10:** Aggregates orders/returns/cancellations over the five periods, respecting revenue visibility.
- **M11/M12:** Event-driven notifications; all sensitive actions audited.
- **M13:** Owner uploads a CSV/XLSX file → system parses and validates every row → valid rows are created or updated → a per-row report returns errors without blocking the valid rows.
- **M14:** Confirmed bill shows a QR encoding only the `billCode`; scanning it resolves the bill. A published menu shows a QR resolving to a public read-only menu page containing name, description, price and image only.

## 10. Feature Requirements

Common to all vendor features: **Actors** authenticated with the stated role; **Permissions** enforced server-side; **tenant scoping** applied. Acceptance criteria IDs (AC-xx) reference §21. `[E]` unless tagged.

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
| Processing | Tenant ID generation, isolation scope creation, invitation token |
| Output | Vendor record, activation email |
| Notifications | Activation email to Owner; in-app confirmation to Super Admin |
| Permissions | Super Admin only |
| Errors | Duplicate email; email delivery failure (allow resend); expired token |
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
| Main flow (delete) | Confirm with reason → tenant status = Pending Deletion, `deleted_at` set → all logins blocked → data retained encrypted and inaccessible → on day 30 automated permanent purge |
| Alternative | Restore within 30 days → status returns to prior state, users can log in, data intact; Suspend (reversible, no retention clock) |
| Business rules | Retention exactly 30 days from deletion; restore only within window; Super Admin performs delete/restore **without viewing business data**; purge is irreversible and audited |
| Validations | Confirmation typed name; reason required |
| Data | Tenant status, `deleted_at`, `purge_at`, reason, actor |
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
| Main flow | Show aggregate metrics: active/suspended/pending-deletion vendors, plan distribution, uptime, error rate, API latency, job status (purge, notifications), order volume **count only** (no amounts) `[A]` |
| Business rules | No vendor-identifiable business content; no revenue |
| Errors | Metric source unavailable → widget shows "unavailable", others still load |
| Permissions | Super Admin only |
| Dependencies | Observability stack (NFR-OBS) |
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
| Business rules | Suspended/pending-deletion tenant or deactivated user cannot log in; 5 failed attempts → 15-min lock `[R]`; session idle timeout 30 min `[A]` |
| Validations | Password ≥ 8 chars, mixed complexity |
| Errors | Invalid credentials (generic message); locked account; expired reset link |
| Edge cases | Concurrent sessions allowed on multiple devices `[A]`; password change invalidates other sessions |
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
| Inputs | **Order type (Dine-in / Take-away, mandatory)**, table/token reference (dine-in optional `[A]`), items with quantity, notes, customer name/phone (optional), discount, special menu (optional) |
| Main flow | Choose type → add items → system computes live totals (§15) → apply discount within limit → confirm → order number assigned → stock decremented → payment recorded (F-14) → complete |
| Alternative | Save as draft/hold and resume; edit before confirmation; switch order type before confirmation (recalculates charges) |
| Business rules | Order number sequential per location per day or per tenant `[A]`; prices/taxes/charges/discount are **snapshotted** at confirmation; stock-tracked items unavailable at zero unless the negative-stock policy allows; order timestamp in vendor timezone |
| Validations | ≥1 item; quantity integer ≥ 1 (decimal allowed for weight-based items `[A]`); discount ≤ role limit; order type present |
| Data | Order, order items, applied rules snapshot, totals, staff ID, location |
| Processing | Totals engine, stock reservation/decrement, audit entry |
| Output | Confirmed order, printable/shareable bill (browser print, PDF, or share link `[R]`) |
| Notifications | Low-stock alert if threshold crossed |
| Errors | Insufficient stock; discount above limit (blocked with message); network failure during confirm (see §19, idempotency) |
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
| Errors | Invalid transition; concurrent edit conflict (last-write warning with refresh) |
| AC | AC-20 |

### F-14 Payment Recording (Offline Only) (M7)
| Field | Definition |
|---|---|
| Purpose / value | Record settlement without any online processing |
| Actors | Owner, Staff |
| Inputs | Payment method (from vendor-configurable **offline** list: Cash default; e.g., "Card at external terminal", "Other" `[A]`), amount received, optional reference note |
| Main flow | On completion, staff selects method and amount → cash change computed → order marked Paid |
| Business rules | **The platform never initiates, verifies, or processes any online payment**; recorded methods are labels only; split payment across methods `[A]` allowed; unpaid/pay-later status allowed for take-away/dine-in bill-later `[A]` |
| Validations | Amount ≥ grand total for cash; split amounts sum to total |
| Errors | Underpayment without pay-later flag |
| Edge cases | Overpayment recorded as change; payment method later disabled (kept on history) |
| AC | AC-21 |

### F-15 Inventory Tracking (M8)
| Field | Definition |
|---|---|
| Purpose / value | Avoid stock-outs and losses |
| Actors | Owner, Staff (if permitted) |
| Inputs | Opening stock, stock adjustment (add/remove with reason: purchase, wastage, correction), low-stock threshold |
| Main flow | Confirmed order decrements tracked products → stock ledger entry created → at or below threshold triggers alert → zero stock marks product "Out of stock" |
| Business rules | Tracking optional per product; every change writes an immutable ledger entry (who/when/why/quantity/before/after); negative-stock policy configurable (default: block); stock per location `[A]` (OQ-07) |
| Errors | Adjustment producing negative stock when blocked |
| Edge cases | Concurrent orders on last unit: one succeeds, other receives insufficient-stock error |
| AC | AC-22, AC-23 |

### F-16 Order Cancellation (M9)
| Field | Definition |
|---|---|
| Purpose / value | Reverse an order not fulfilled |
| Actors | Owner; Staff if permitted |
| Preconditions | Order in Confirmed/Preparing/Ready state (not Completed) |
| Inputs | Reason (mandatory, from list + note) |
| Main flow | Select order → confirm cancellation → status Cancelled → stock restored → payment (if any recorded) flagged "Refund due (manual)" and resolved offline → excluded from revenue, counted in cancellation metrics |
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
| Business rules | Returned quantity ≤ purchased minus already returned; refund is recorded manually (cash-out); original order stays intact |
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
| Business rules | Staff without Revenue Visibility see no monetary aggregates and no analytics revenue screens (they still see totals on the bills they create); cancelled orders excluded from sales; returns attributed to the period in which the return occurs; totals reconcile with underlying orders |
| Errors | No data → empty state with zeros |
| Edge cases | Timezone change reflects only on new queries; period boundaries at midnight during a session; refresh on demand |
| AC | AC-27, AC-28, AC-29 |

### F-19 Notifications (M11)
Defined in §18. AC-30.

### F-20 Audit Log (M12)
| Field | Definition |
|---|---|
| Purpose / value | Accountability |
| Actors | Owner (own tenant); Super Admin (platform-level events only) |
| Main flow | System records who/what/when/before-after for: login events, permission changes, discount overrides, price changes, order edits/cancel/return, stock adjustments, account status changes |
| Business rules | Immutable; retained per §16; Owner-visible logs exclude other tenants; Super Admin logs contain no business content |
| AC | AC-31 |

### F-21 Differentiators (Phase 2) `[R]`, pending Section 37
The Project Idea mentions **multi-currency, offline PWA, AI forecasting** as differentiators but the referenced Section 37 was not provided. They are **not confirmed requirements**. See §25 and OQ-02 for the recommended treatment. Notably, offline PWA conflicts with "fully online" (OQ-02).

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
| Business rules | Header row is required and names the columns. Money columns are decimal in the file and are stored as integer minor units. A row is validated independently: **a failing row never blocks the valid rows.** Import is an **upsert** matched on the natural key (`sku` for products and inventory; `name` for categories and menus), so re-uploading a corrected sheet updates rather than duplicates. Rows absent from the file are untouched — **import never deletes.** Tenant scope comes from the session. Catalog size is still unlimited (BR-003). Legacy `.xls` is not supported; `.xlsx` is. |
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

**Import response.**

```json
{
  "total": 412,
  "imported": 409,
  "failed": 3,
  "rows": [
    { "rowNumber": 17, "status": "failed", "error": "price 'abc' is not a number" }
  ]
}
```

### F-23 QR Codes & Bill Retrieval (M14)
| Field | Definition |
|---|---|
| Purpose / value | Let a bill be retrieved from a printed or digital bill without searching, and let a customer browse a menu by scanning a code |
| Actors | Owner, Staff (generate/render); End customer (view public menu only, no login) |
| Preconditions | For the bill QR: order is Confirmed or later, so a `billCode` exists. For a menu QR: menu exists, contains at least one product, and is published |
| Trigger | Bill is displayed, or the owner publishes a menu |
| Inputs | None at runtime; the payload is generated server-side |
| Main flow | **Bill QR:** confirmed order → bill renders with a QR encoding only the `billCode` → scan resolves the bill via an indexed, tenant-scoped lookup → bill may also be downloaded. **Menu QR:** owner publishes a menu → the platform issues a random public token → a QR encodes the public URL → a customer scanning it sees a read-only menu |
| Alternative | Owner regenerates the menu token to revoke the previous link; owner unpublishes the menu to take it offline; a staff member prints the bill and the customer scans it physically |
| Business rules | The QR payload contains **only the compact code** — no prices, names, totals or customer data (stack §16). The public menu response contains **only** menu name, description, product name, description, price and image. It must never expose `sku`, stock counts, cost price, tenant id, staff data, orders or revenue. The public menu is **read-only**: no cart, no checkout, no ordering, no customer account — this is the deliberate boundary against the line 86 exclusion (see OQ-16). Publishing a menu requires a token; unpublishing or regenerating revokes the link immediately. Tenant scope for the public route comes from the token lookup itself, never from a client-supplied tenant id. |
| Validations | Menu has ≥1 product before it can be published; token is unguessable random bytes |
| Data | Menu `publicToken` and `published` flag; existing `billCode` on the order |
| Processing | Server-side QR image generation |
| Output | Bill QR image; public read-only menu page |
| Notifications | None |
| Permissions | Bill QR: authenticated tenant user. Public menu: no authentication, read-only |
| Errors | Unpublished or revoked token → not found; a token from another tenant is never resolved; expired session on the bill QR route → redirected to login |
| Edge cases | A customer scans a menu QR after the owner unpublishes; a bill QR is shared outside the tenant; the menu is emptied after publishing; a menu contains only unavailable products; menu image is missing so a placeholder renders |
| Dependencies | F-10, F-12, F-13 |
| AC | AC-36, AC-37, AC-38 |

**Permission matrix additions.**

| Capability | Super Admin | Vendor Owner | Vendor Staff | End Customer |
|---|---|---|---|---|
| View bill QR | ○ | ● | ● | ○ |
| Publish menu / generate menu QR | ○ | ● | ○ | ○ |
| View public menu page | ○ | ● | ● | ● (read-only) |
| Order from public menu page | ○ | ○ | ○ | ○ — not permitted |

---

## 11. E2E User Journeys

**Standard chain:** Entry → Authentication → User Action → Validation → Business Logic → Processing → Data → Integration → Result → Notification → Completion.

### J-1 Vendor Onboarding (Super Admin → Owner)
| Step | Detail |
|---|---|
| Entry | Super Admin opens "Create Vendor" |
| Authentication | Super Admin session with role check |
| Action / Validation | Enter vendor data; validate uniqueness, plan active |
| Logic / Processing | Create tenant (Pending), Owner user, isolation scope, invite token |
| Data | Tenant, user, plan assignment stored |
| Integration | Email service sends activation |
| Result | Vendor listed as Pending |
| Notification | Activation email; in-app confirmation |
| Completion | Owner activates, sets password, completes setup wizard, tenant Active |
| Alternatives | Resend invite; token expiry → regenerate |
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
6. **Processing:** confirm → idempotency key → order number → stock decrement → ledger.
7. **Data:** order + snapshot persisted transactionally.
8. **Integration:** none external (bill via print/PDF/share).
9. **Result:** bill displayed.
10. **Payment:** offline method recorded → Paid.
11. **Notification:** low-stock alert if triggered.
12. **Completion:** status Completed; appears in analytics.

**Alternative:** hold/resume draft; switch type; split payment; pay later. **Failure:** connectivity loss → confirm not executed, user shown retry; retry with same idempotency key never duplicates. **Permission failure:** discount over limit or forbidden action → message with allowed limit; nothing saved. **Recovery:** unsaved draft restored from server on re-login.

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
Staff opens a confirmed order → bill renders with a QR → **Integration** none (client-side scan) → **Result** scanned code resolves the bill through an indexed tenant-scoped lookup → bill displays with items and totals → staff may download the bill. Failure: expired session → login redirect; unknown code → not found. Alternative: menu QR path — owner publishes a menu → customer scans → public read-only menu displays; owner unpublishes → link stops resolving.

## 12. Business Requirements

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

## 13. Functional Requirements

| ID | Requirement | Feature |
|---|---|---|
| FR-001 | Super Admin can create a vendor with required fields; the system creates a Pending tenant and Owner user and sends an activation email. | F-01 |
| FR-002 | Activation links expire after 72 h and can be resent by Super Admin. | F-01 |
| FR-003 | Owner email must be unique across the platform; duplicates are rejected with an explicit error. | F-01 |
| FR-004 | Super Admin can create, edit, activate and retire plans with named limits (staff count, locations); catalog size is never limited. | F-02 |
| FR-005 | Super Admin can assign a plan to a vendor and record manual subscription payment (date, amount, reference) and expiry date. | F-02 |
| FR-006 | System blocks a plan downgrade if the vendor's current usage exceeds the target plan limits. | F-02 |
| FR-007 | Super Admin can suspend, soft-delete and restore vendor accounts; all actions require a reason and are audited. | F-03 |
| FR-008 | On soft delete the system sets `deleted_at`, blocks all tenant logins, and schedules purge at `deleted_at + 30 days`. | F-03 |
| FR-009 | Restore within 30 days returns the tenant to its prior status with all data intact. | F-03 |
| FR-010 | A daily job permanently purges tenants whose retention has elapsed and records a content-free purge record. | F-03 |
| FR-011 | Health dashboard displays vendor status counts, plan distribution, uptime, error rate, latency and job status, with no vendor financial or order content. | F-04 |
| FR-012 | Users authenticate with credentials; the session carries role and tenant; suspended or pending-deletion tenants and deactivated users are refused. | F-05 |
| FR-013 | Password reset uses a single-use link valid for 60 minutes. | F-05 |
| FR-014 | After 5 consecutive failed logins the account locks for 15 minutes. | F-05 |
| FR-015 | Every API request is authorized by role and tenant scope; cross-tenant identifiers return "not found". | F-05 |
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
| FR-032 | The system computes item subtotal, discount, taxable base, taxes, charges and grand total per §15 and updates them live on every change. | F-12 |
| FR-033 | Discounts above the user's limit are rejected and the order remains unconfirmed. | F-12 |
| FR-034 | Confirming an order assigns a unique order number, snapshots prices/rules/totals, and decrements tracked stock in a single transaction. | F-12 |
| FR-035 | Confirm is idempotent; repeated submissions with the same key create one order. | F-12 |
| FR-036 | Users can hold a draft order and resume it later. | F-12 |
| FR-037 | The order bill can be printed or exported as PDF showing the vendor details, order number, type, items, discount, taxes, charges, total and payment status. | F-12 |
| FR-038 | Order state transitions follow F-13 and each is logged with actor and timestamp. | F-13 |
| FR-039 | Editing a non-completed order recomputes totals, adjusts stock by the delta and writes an audit entry. | F-13 |
| FR-040 | Completed orders cannot be edited, only returned. | F-13 |
| FR-041 | Users can record payment using vendor-configured offline methods, including split payment; the system computes change for cash. | F-14 |
| FR-042 | No feature initiates, verifies or processes online payments, refunds, or subscription charges. | F-14 |
| FR-043 | Owner can enable inventory tracking per product with opening stock and low-stock threshold. | F-15 |
| FR-044 | Every stock change creates an immutable ledger entry with actor, reason, quantity, before and after. | F-15 |
| FR-045 | Stock at or below threshold raises a low-stock notification to the Owner once per crossing. | F-15 |
| FR-046 | Concurrent orders on limited stock are serialized so stock never goes below zero when policy is "block". | F-15 |
| FR-047 | Authorized users can cancel non-completed orders with a mandatory reason; stock is restored and the order is excluded from revenue. | F-16 |
| FR-048 | Cancelling a paid order flags "Refund due (manual)" until the user marks it settled. | F-16 |
| FR-049 | Authorized users can return items from Completed orders within the return window, capturing reason and restock flag. | F-17 |
| FR-050 | Refund amount defaults to the proportional paid value including the item's share of discount, tax and charges, and may be adjusted by Owner only. | F-17 |
| FR-051 | Returned quantity cannot exceed purchased minus previously returned quantity. | F-17 |
| FR-052 | Analytics offers exactly five periods (Today, Last 2 Days, Last 7 Days, This Week, This Month) with a location filter. | F-18 |
| FR-053 | Analytics displays the metrics listed in F-18 and reconciles to underlying orders, returns and cancellations. | F-18 |
| FR-054 | Users without Revenue Visibility receive no monetary analytics in the UI or API. | F-18 |
| FR-055 | Sales-by-staff is visible to Owner only. | F-18 |
| FR-056 | The system sends notifications per §18. | F-19 |
| FR-057 | The audit log records the events in F-20 and is filterable by date, user and event type for the Owner. | F-20 |
| FR-058 | All deletions of business records are soft deletes; hard deletion occurs only via tenant purge. | F-03/F-20 |
| FR-059 | Plan limits (staff, locations) are enforced when adding staff or locations. | F-02 |
| FR-060 | Expired plans move the tenant to read-only after the grace period; data remains viewable. | F-02 |
| FR-061 | Owner can upload a CSV or XLSX file to import categories, products, menus or inventory; the first row names the columns. | F-22 |
| FR-062 | The system validates each row independently and returns a per-row report; a failing row never blocks the valid rows. | F-22 |
| FR-063 | Import is an upsert on the natural key (`sku` for products/inventory, `name` for categories/menus); re-uploading a corrected file updates rather than duplicates. | F-22 |
| FR-064 | Import never deletes records absent from the file. | F-22 |
| FR-065 | Money columns are parsed as decimals and stored as integer minor units, never floating point. | F-22 |
| FR-066 | An unreadable file, unsupported type, missing required column or over-limit file is rejected as a whole with nothing imported. | F-22 |
| FR-067 | Import is tenant-scoped from the session and may not write to another tenant's catalog. | F-22 |
| FR-068 | Every confirmed order exposes a QR code encoding only the `billCode`; the bill can be viewed and downloaded. | F-23 |
| FR-069 | Scanning a bill QR resolves the bill through an indexed, tenant-scoped lookup. | F-23 |
| FR-070 | Owner can publish a menu; the platform issues an unguessable random public token, and the QR encodes the public URL. | F-23 |
| FR-071 | The public menu response contains only name, description, price and image; it never exposes `sku`, stock, cost, tenant id, orders or revenue. | F-23 |
| FR-072 | The public menu page is read-only: no cart, no checkout, no ordering, no customer account. | F-23 |
| FR-073 | Unpublishing or regenerating a menu token revokes the previous link immediately. | F-23 |
| FR-074 | QR payloads carry no prices, names, totals or customer data. | F-23 |

## 14. Non-Functional Requirements

| ID | Category | Requirement | Justification |
|---|---|---|---|
| NFR-PERF-1 | Performance | Order screen interactions (add item, recalculation) respond ≤ 300 ms p95 on a mid-range phone over 4G. | Counter speed (BR-013) |
| NFR-PERF-2 | Performance | Order confirmation completes ≤ 1.5 s p95 server-side. | BR-013 |
| NFR-PERF-3 | Performance | Analytics for any of the five periods load ≤ 3 s p95 for tenants with up to 100k orders/month `[A]`. | Usability under volume |
| NFR-SCAL-1 | Scalability | Horizontal scaling to support at least `[A]` 1,000 tenants and 50 orders/second platform-wide, without tenant degradation. | "High order volumes" (targets to confirm, OQ-09) |
| NFR-AVL-1 | Availability | 99.9 % monthly uptime for order capture `[A]`. | Full-online dependency |
| NFR-REL-1 | Reliability | Order confirmation is atomic (order, items, stock, ledger commit together or not at all). | Data integrity |
| NFR-SEC-1 | Security | Tenant ID enforced at data-access layer on every query; automated tests verify no cross-tenant reads. | BR-001 |
| NFR-SEC-2 | Security | TLS 1.2+ in transit, encryption at rest, salted-hash passwords, rate limiting on auth endpoints. | Standard protection |
| NFR-SEC-3 | Security | Super Admin credentials and roles technically cannot query vendor business tables (separate access policy). | BR-002 |
| NFR-SEC-4 | Security | The public menu route exposes only name, description, price and image; it must never return `sku`, stock, cost, tenant id, orders or revenue, and is scoped by an unguessable token alone. | RULE-18, BR-001 |
| NFR-PRIV-1 | Privacy | Customer name/phone are optional and used only for order records; deleted with tenant purge. | Data minimization |
| NFR-ACC-1 | Accessibility | Meets WCAG 2.1 AA for core order and analytics screens; touch targets ≥ 44 px. | Mobile-first |
| NFR-USE-1 | Usability | A first-time staff member can complete an order in ≤ 6 taps beyond item selection `[A]`; layout usable from 360 px width. | Mobile-first |
| NFR-MNT-1 | Maintainability | Configuration (taxes, charges, limits) is data-driven, with no code change to alter rules. | BR-005 |
| NFR-OBS-1 | Observability | Centralized logs, metrics (latency, errors, job status) and alerts on purge, notification and order failures. | F-04 |
| NFR-BKP-1 | Backup & Recovery | Daily backups, RPO ≤ 24 h, RTO ≤ 4 h `[A]`; backups of purged tenants expire within 35 days `[A]`. | Recoverability without violating retention |
| NFR-RET-1 | Data retention | Soft-deleted tenant data retained 30 days then purged; audit records of purge retained without content. | BR-011 |
| NFR-COMP-1 | Compliance | Applicable data-protection law (e.g., India DPDP Act if Indian users) to be confirmed. | OQ-10 |

## 15. Business Rules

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
| RULE-17 | A QR payload contains only the compact code — never financial, customer or tenant data. |
| RULE-18 | The public menu route is unauthenticated, read-only, and scoped by an unguessable token alone. |

## 16. Data Requirements

**Core entities and ownership**

| Entity | Owner | Key attributes | Lifecycle |
|---|---|---|---|
| Plan | Platform | name, limits, status | Active → Retired (soft) |
| Tenant (Vendor) | Platform (metadata) | name, status, plan, timezone, currency, deleted_at, purge_at | Pending → Active ⇄ Suspended → Pending Deletion → Purged |
| User | Tenant (Super Admin: platform) | role, email, status, location scope, discount limit, revenue visibility, permissions | Invited → Active ⇄ Deactivated |
| Location | Tenant | name, address, active | Active ⇄ Inactive (soft) |
| Category | Tenant | name, order, active | soft-delete |
| Product | Tenant | name, price, category(ies), SKU, tracking flag, availability | soft-delete |
| Special Menu / Menu Item | Tenant | name, schedule, product prices, publicToken, published | soft-delete; menu published `[E]` (F-23) |
| Import Batch (optional `[R]`) | Tenant | entity, filename, counts, report, actor | retained as history |
| Discount / Tax / Charge rule | Tenant | type, value, scope, version | versioned, soft-delete |
| Order / Order Item | Tenant | number, type, location, staff, status, totals snapshot, rules snapshot | Draft → Completed / Cancelled |
| Payment Record | Tenant | method label, amount, change, reference | immutable |
| Cancellation / Return / Return Item | Tenant | order ref, reason, amounts, restock flag | immutable |
| Stock Ledger | Tenant | product, delta, before/after, reason, actor | immutable |
| Notification | System | recipient, channel, status | rolling retention |
| Audit Event | System/Tenant | actor, action, entity, before/after, timestamp | immutable |

**Relationships:** Plan 1—N Tenant · Tenant 1—N User/Location/Category/Product/Menu/Order · Category N—M Product · Menu N—M Product · Order 1—N Order Item · Order 1—N Payment/Return/Cancellation · Product 1—N Stock Ledger · Menu 1—1 public token (when published).

**Data inputs/outputs:** inputs via forms, CSV/XLSX import (F-22); outputs are bills (print/PDF, QR per F-23), QR-coded menus (F-23), analytics views, optional CSV export of orders and stock for Owner `[R]`.

**Validations:** money as decimal, ≥ 0; quantities positive; unique constraints (tenant-scoped) for category name, SKU, order number; timezones/currencies from standard lists.

**Retention/audit:** business records retained while tenant active; soft-deleted items retained until tenant purge; tenant soft delete 30 days; audit events retained 24 months `[A]` (OQ-12) except when purged with the tenant, and content-free purge record retained.

## 17. Integration Requirements

Only justified integrations are included. No payment gateway integration exists by directive.

| Integration | Purpose | Source → Destination | Data | Trigger | Expected response | Failure behavior | Retry | Security |
|---|---|---|---|---|---|---|---|---|
| Transactional Email Provider | Activation, reset, alerts, expiry notices | Bizly → Provider | Recipient, template, variables (no financial data) | Events in §18 | Accepted/queued status | Log failure, mark "Delivery failed", allow manual resend | 3 attempts with backoff (1, 5, 15 min) | API key in secret store; SPF/DKIM |
| Monitoring/Logging Service | Health and alerts | Bizly → Service | Technical metrics only | Continuous | Ack | Local buffering; alert if unreachable | Continuous | Tenant business content excluded |
| Backup Storage | Backup and restore | Bizly → Storage | Encrypted snapshots | Daily | Success | Alert on failure | Retry next hour, escalate after 2 failures | Encrypted, restricted access |

`[Q]` SMS/push notifications and an AI forecasting service become integrations only if F-21 is approved (OQ-02).

## 18. Notification Requirements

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

`[Q]` SMS/push are not required by the Idea; excluded until confirmed (OQ-13).

## 19. Validation & Error Handling

| Workflow | Input validation | Business validation | Failure handling |
|---|---|---|---|
| Vendor creation | Formats, required | Unique email, plan active | Field errors; nothing partially created |
| Login | Format | Status of tenant/user, lockout | Generic error; lock notice |
| Catalog CRUD | Required, price ≥ 0, image limits | Unique name/SKU | Field-level messages; CSV per-row report |
| Bulk import (F-22) | File type, size, required columns present | Row-level: numeric columns, ≥0 price, resolvable references, uniqueness | Whole-file rejection for unreadable/oversized/missing-column; per-row report otherwise |
| QR / public menu (F-23) | n/a | Menu published and non-empty; token valid | 404 for revoked/unpublished token; auth gate on bill routes |
| Order create | ≥1 item, qty, type | Availability, stock, discount ≤ limit, plan not read-only | Block confirm with reason; draft preserved |
| Payment | Amount numeric | Covers total unless pay-later; split sums | Inline error |
| Cancel/Return | Reason required | State, window, quantities | Rejected with explanation |
| Analytics | Period in allowed list | Permission | Permission-denied or empty state |
| Deletion/restore | Confirmation | Within 30 days | Rejected after purge |

**Cross-cutting behaviors**
- **Duplicates:** idempotency keys on confirm, payment, cancel, return; unique constraints.
- **Timeouts:** request timeout 15 s; client shows retry; server operations are atomic so timeouts do not leave partial data; the client checks order status before retrying.
- **Partial failures:** order commit is transactional; notification/email failures never roll back business transactions and are retried asynchronously.
- **Integration failures:** email failure is non-blocking (F-01/F-05 give a manual resend path).
- **Permission failures:** HTTP 403 with a friendly message; UI hides unavailable actions; API always enforces.
- **Invalid states:** e.g., editing a completed order, returning a non-completed order → rejected with current state shown.
- **Recovery:** drafts persisted server-side; restore for soft-deleted records (Owner, within tenant retention `[A]`); tenant restore by Super Admin within 30 days.

## 20. Edge Cases

| # | Scenario | Expected behavior |
|---|---|---|
| EC-01 | Two staff sell the last unit simultaneously | One succeeds; the other gets an insufficient-stock message |
| EC-02 | Price changes while an order is being drafted | Draft keeps captured price; user warned on confirm with option to refresh |
| EC-03 | Staff discount limit lowered during a session | Next request enforces the new limit |
| EC-04 | Staff deactivated while logged in | Next request denied; session ended |
| EC-05 | Product soft-deleted after use in orders | Historical orders unchanged; hidden from new sales |
| EC-06 | Order crosses midnight (created before, completed after) | Attributed to the confirmation timestamp's day |
| EC-07 | Tax rule edited after orders exist | Past orders unaffected (snapshot) |
| EC-08 | Return of an order that used a percentage discount | Refund uses the item's proportional share of the discount |
| EC-09 | Cancel then attempt to reuse order number | Not reused |
| EC-10 | Tenant deleted with open Draft orders | Drafts frozen; purged with tenant |
| EC-11 | Restore attempt on day 31 | Rejected; the purge has run |
| EC-12 | Plan expires mid-shift | Grace period keeps operations; then read-only with clear banner |
| EC-13 | Zero-value order (100 % discount) | Allowed only for Owner; payment "no charge" |
| EC-14 | Staff with revenue visibility off opens an analytics deep link | Permission-denied page |
| EC-15 | Special menu price lower than base price | Menu price applies only within that menu |
| EC-16 | Product without inventory tracking | No stock checks or ledger entries |
| EC-17 | Currency changed after orders exist | Existing orders keep the original currency; analytics warns of mixed-currency data unless F-21 multi-currency is approved (OQ-02) |
| EC-18 | Analytics period with no orders | Zeros and empty-state message |
| EC-19 | Duplicate Owner email in another tenant | Rejected |
| EC-20 | Network drop after Confirm tap | Client reconciles by idempotency key; no duplicate |
| EC-21 | Import file has a duplicate natural key within itself | Later row wins; earlier rows reported as updated; no duplicate records |
| EC-22 | Import file references a category or SKU that does not exist | That row fails with a per-row message; all other rows import |
| EC-23 | Import file is header-only or empty | Accepted, reports 0 imported / 0 failed; no error |
| EC-24 | Import file exceeds the size limit | Rejected as a whole with a clear reason; nothing imported |
| EC-25 | Import file mixes encodings or has a UTF-8 BOM | BOM stripped; unparseable rows reported individually |
| EC-26 | Menu is unpublished after a customer scanned its QR | Link resolves to not-found; customer sees no menu content |
| EC-27 | A bill QR is scanned by someone outside the tenant | Session/auth gate applies; no bill data is returned to an unauthenticated caller |
| EC-28 | Published menu contains zero available products | Page renders with an empty-state message rather than failing |
| EC-29 | Owner re-uploads a file that omits previously imported rows | Omitted rows are left untouched, not deleted |

## 21. Acceptance Criteria

| ID | Given → When → Then |
|---|---|
| AC-01 | **Given** Super Admin with an active plan **When** they submit valid vendor data **Then** a Pending tenant and Owner are created and an activation email is queued. |
| AC-02 | **Given** an existing Owner email **When** Super Admin creates another vendor with it **Then** creation is rejected and no records are created. |
| AC-03 | **Given** a vendor using 5 staff **When** Super Admin assigns a plan limited to 3 staff **Then** the change is blocked with an explanation. |
| AC-04 | **Given** an Active vendor **When** Super Admin soft-deletes it with a reason **Then** logins fail, `purge_at` = deleted_at + 30 days, and the Owner is emailed. |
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
| AC-21 | **Given** a total of 480 **When** cash 500 is entered **Then** change 20 is shown and the order is marked Paid; no online payment option appears anywhere. |
| AC-22 | **Given** a tracked product with stock 10 **When** an order for 3 is confirmed **Then** stock is 7 and a ledger entry exists. |
| AC-23 | **Given** stock 1 with the block policy **When** two orders for 1 are confirmed concurrently **Then** exactly one succeeds. |
| AC-24 | **Given** a Confirmed paid order **When** cancelled with a reason **Then** stock is restored, revenue excludes it, and "Refund due (manual)" appears. |
| AC-25 | **Given** a Completed order of 3 units **When** 1 unit is returned with restock **Then** stock +1, refund is proportional, and status is Partially Returned. |
| AC-26 | **Given** 3 units purchased and 3 already returned **When** another return is attempted **Then** it is rejected. |
| AC-27 | **Given** an Owner **When** they select each of the five periods **Then** figures match the sum of underlying orders/returns/cancellations for the period definitions in F-18. |
| AC-28 | **Given** staff with Revenue Visibility off **When** they open the app **Then** no analytics or monetary aggregates are shown and the API returns 403 for them. |
| AC-29 | **Given** dine-in and take-away orders **When** viewing analytics **Then** count and value are shown for each type. |
| AC-30 | **Given** stock crosses a threshold **When** the order confirms **Then** exactly one low-stock notification is created. |
| AC-31 | **Given** a discount override or price change **When** it occurs **Then** an audit event with actor, time and before/after values is stored. |
| AC-32 | **Given** a valid CSV/XLSX of 100 products **When** the Owner imports it **Then** 100 products exist in the tenant and the report shows `imported: 100`. |
| AC-33 | **Given** an import file where 3 rows have invalid values **When** it is imported **Then** the 97 valid rows are created and the report lists exactly 3 failures with row numbers and reasons; nothing is rolled back. |
| AC-34 | **Given** an Owner re-uploads a file changing one product's price **Then** that product is updated, no duplicate is created, and products absent from the file are untouched. |
| AC-35 | **Given** an unreadable file or a file missing the `price` column **When** it is uploaded **Then** the import is rejected as a whole with a clear reason and zero records are written. |
| AC-36 | **Given** a Confirmed order **When** the bill is displayed **Then** a QR encoding only the `billCode` is shown, the bill can be downloaded, and scanning the code resolves that order through a tenant-scoped lookup. |
| AC-37 | **Given** an Owner publishes a menu **When** a customer scans its QR without logging in **Then** the menu's name, description, price and image are displayed and no cart or checkout exists. |
| AC-38 | **Given** a published menu **When** its public page is requested **Then** the response contains no `sku`, no stock count, no cost, no tenant id and no order or revenue data, and an unpublished or revoked token returns not found. |

## 22. Requirement Traceability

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

## 23. Success Metrics `[A]` (targets to be confirmed, OQ-09)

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

## 24. Risks & Dependencies

| ID | Risk / Dependency | Impact | Mitigation |
|---|---|---|---|
| RK-01 | Tenant isolation flaw | Critical | Data-layer enforcement, automated isolation tests, security review |
| RK-02 | Poor connectivity for street vendors vs "fully online" | High adoption risk | Lightweight pages, draft persistence, confirm OQ-02 on offline PWA |
| RK-03 | Tax rules vary by region | Medium | Fully configurable taxes; legal review per launch region |
| RK-04 | Manual subscription payments may cause collection delay | Medium | Expiry reminders, grace period |
| RK-05 | Manual refund tracking errors | Medium | "Refund due" flags and reminders |
| RK-06 | Performance under peak volume | High | Load testing against NFR targets |
| RK-07 | Name "Bizly" trademark conflict | Low–Medium | Clearance search before launch |
| DP-01 | Email provider availability | Medium | Retry + manual resend |
| DP-02 | Section 37 content missing | Medium | OQ-02 |

## 25. Assumptions

Numbered inferences (all tagged `[A]` above). Key ones:

| ID | Assumption |
|---|---|
| A-01 | Analytics period definitions as in F-18 (calendar-based, vendor timezone; week starts Monday by default). |
| A-02 | Staff discount limit is a percentage cap (optionally plus a max amount). Over-limit is blocked, not routed for approval. |
| A-03 | Payment methods are vendor-defined offline labels (Cash default); split and pay-later allowed. |
| A-04 | Subscription payments are recorded manually by Super Admin; 7-day grace then read-only on expiry. |
| A-05 | One Owner account per tenant; multiple locations belong to that tenant. |
| A-06 | Default return window is 7 days. |
| A-07 | Order lifecycle intermediate states (Preparing/Ready) are optional. |
| A-08 | Login via email; desktop use is supported through the responsive layout. |
| A-09 | Performance, uptime, RPO/RTO, and volume targets in §14 are provisional. |
| A-10 | **Multi-currency, offline PWA and AI forecasting are Phase 2 candidates, not in the confirmed release scope**, because Section 37 was not supplied and "offline PWA" contradicts "fully online". |
| A-11 | Audit retention 24 months. |
| A-12 | Language is English at launch; localization is deferred. |
| A-13 | Bulk import (F-22) is synchronous with a per-row report; a very large import becoming a background job is deferred `[A]`. |
| A-14 | Stock from import is one pool per tenant, not per location, until OQ-07 resolves. |

## 26. Open Questions

| ID | Question | Why it matters |
|---|---|---|
| OQ-01 | Confirm the final product name (Bizly) and complete a trademark/domain check. | Branding |
| OQ-02 | Provide Section 37. Are multi-currency, offline PWA and AI forecasting in the first release? How is offline PWA reconciled with "fully online"? | Scope, architecture |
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

## 27. Complete E2E Product Flow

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
    L -- Yes --> M[Confirm order: number, snapshot, stock decrement]
    M --> N[Record offline payment]
    N --> O[Order Completed]
    O --> O2[F-23: bill QR encodes billCode only]
    M --> P{Cancel before completion?}
    P -- Yes --> Q[Cancellation: stock restored, refund due manual]
    O --> R{Return requested?}
    R -- Yes --> S[Return: refund manual, optional restock]
    O --> T[Analytics: Today, 2 Days, 7 Days, Week, Month]
    Q --> T
    S --> T
    M --> U[Low-stock alert if threshold crossed]
    T --> V[Owner views analytics; staff only if permitted]
    W[Owner or Super Admin requests deletion] --> X[Tenant Pending Deletion, 30-day retention]
    X --> Y{Restore within 30 days?}
    Y -- Yes --> Z[Tenant Active again]
    Y -- No --> AA[Permanent purge]
```

**Data and control boundaries:** Super Admin operates only on the tenant metadata layer; vendor business data is accessible solely through tenant-scoped Owner/Staff sessions; the platform integrates only with email, monitoring and backup services; no payment provider exists in the architecture.

**Unauthenticated boundary (F-23):** the public menu route is the single exception to tenant-scoped sessions. It is read-only, exposes only menu display fields, is scoped by an unguessable token alone, and carries no cart, checkout or customer account. See RULE-18, NFR-SEC-4 and OQ-16.
