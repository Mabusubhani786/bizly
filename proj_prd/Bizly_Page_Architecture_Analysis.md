# Bizly — Page Architecture Analysis

| Item | Value |
|---|---|
| Document status | Draft v1.0 |
| Basis | Single-business revision: `Bizly_Product_Requirements_Specification.md` v1.1, `Bizly_Technology_Stack_Final.md`, `Bizly_Implementation_Plan.md` v1.1 |
| Codebase evidence | `STATUS.md`, commit `a9c13d6` (written before the single-business revision) |

**Evidence basis:** I have the PRD and the codebase overview (`STATUS.md`, commit `a9c13d6`), not the route files themselves. Frontend findings come from that overview's route table and file list. Items marked "verify" should be checked against the actual `routes/` and `components/` folders.

**Single-business note.** The PRD no longer has multi-tenancy. There is no Super Admin, no platform area, no plans, no vendor lifecycle screens and no customer-code step in sign-in. The earlier version of this analysis listed nine platform pages (PLT-01 to PLT-09), a plan-usage page and a Super Admin column; all are removed. The codebase overview still describes the old two-database layout, so some "existing" items below are marked for deletion.

---

## 1. Project Understanding

**Product:** Bizly is a mobile-first web app for one independent vendor per deployment, from a street stall to a multi-location business. It covers catalog, dine-in and take-away orders, configurable discounts, taxes and charges, stock, cancellations and returns, and analytics for five fixed periods.

**Roles (PRD §8):**
- Owner
- Staff
- End customer, who has no login and sees only the public read-only menu (F-23)

The deployment operator runs the bootstrap command, backups and purges. That is infrastructure, not an application role, and has no screens.

**Constraints that shape the pages:**
- No online payment, checkout, gateway or online billing. Payments are recorded as offline labels and refunds are manual (RULE-12).
- No sign-up. The Owner is created only by the bootstrap command and must change the temporary password at first login (F-01).
- Staff are limited by an owner-set discount cap and a revenue-visibility flag, and see no analytics unless it is on.
- Totals are snapshotted at confirmation, and completed orders are immutable except through returns.
- Deleted records are soft-deleted and restorable by the Owner (FR-058).
- Every route except a closed public list needs a session and a permission check.
- The public menu is the single unauthenticated page, scoped by an unguessable token alone.

**Chain mapped for pages:** Requirement → Module (M2–M14) → Feature (F-01, F-05…F-23) → Journey (J-1…J-10) → Screen. Section 16 gives the traceability.

**Scope:** All active features are in scope. F-21 (multi-currency, offline PWA, AI forecasting) is unconfirmed and pending Section 37 (OQ-02).

---

## 2. Existing Codebase Summary

| Area | Finding |
|---|---|
| Architecture | Fastify 5 + Mongoose backend, Vite/React 19/TanStack Router frontend. Today it uses a parent database plus one database per customer. The revised plan collapses this to one database. |
| Backend routes | Only `/ping`, `/health`, `/auth/*`, `/jwt_user/*` (legacy), `/users` CRUD, `/customers/validate`, `/customers/:code` and `/roles`. **No endpoint exists for catalog, orders, inventory, pricing, analytics, import, QR, business settings or staff management.** The 10 client schemas are defined but unwired. |
| Security | **No auth guard anywhere.** `/users` CRUD is open. No permission hook, no money module, no `verifyToken` middleware. |
| Frontend routes | `__root`, `__authLayout` (sign-in, sign-up, `validate`, `$customer_code/sign-in`), and `__mainLayout` (session-guarded; `index`, `home`, `about`, `settings`). |
| Frontend maturity | `sign-in-form.tsx` is the only real form. `home`, `about` and `settings` are placeholders. About 80 unused shadcn components are checked in. |
| Plan progress | P0 partial, P1 partial, P2–P7 not started (P7 has sign-in only). |
| Tests | None. |

**Page-relevant consequence:** Of 37 required screens, one exists in usable form (sign-in) and the shell exists without role-aware navigation. The open `/users` endpoint must be guarded before any role-restricted page is built.

---

## 3. Existing Page Inventory

| Route / File | Type | What it is | Maps to PRD? |
|---|---|---|---|
| `__root.tsx` | Shell | Theme provider | Infrastructure |
| `__authLayout.tsx` | Layout | Redirects authenticated users away | Infrastructure |
| Sign-in (`sign-in-form.tsx`) | Page | Real form; email and password, token handling | **AUTH-01** |
| `$customer_code/sign-in` | Page | Customer-code-scoped sign-in | **Not required.** A customer code only existed to pick a tenant database. |
| `validate` | Page | Customer-code validation step | **Not required**, same reason |
| Sign-up | Page | Self-registration (verify what it does) | **Conflicts with F-01.** No sign-up exists in the PRD. |
| `__mainLayout.tsx` | Layout | Session-guarded shell | Partial basis for all in-app pages |
| `index` / `home` | Placeholder | Landing | Becomes the role-based home |
| `about` | Placeholder | Static | No requirement |
| `settings` | Placeholder | Empty | Slot for SET-02 |
| `config/menu.ts` | Nav config | Generic nav | Needs role-based rebuild |
| `hooks/use-customer.ts` | Hook | Customer (tenant) resolution | Not required |

---

## 4. Required Page Inventory

Types: **P** = page, **D** = dialog, **Dr** = drawer, **W** = wizard. Roles: OW = Owner, ST = Staff, EC = End customer. `ST*` means Staff only when the Owner grants the permission.

| ID | Page | Type | Module | Primary role | Requirement ref |
|---|---|---|---|---|---|
| AUTH-01 | Sign In | P | M2 | OW, ST | F-05, FR-012, 014 |
| AUTH-02 | Forgot Password | P | M2 | OW, ST | F-05, FR-013 |
| AUTH-03 | Reset Password | P | M2 | OW, ST | F-05, FR-013 |
| AUTH-04 | Activate Account (Staff invitation) | P | M4 | ST | F-07, F-05 |
| SYS-01 | Permission Denied | P | M2 | All | FR-015, EC-14, AC-28 |
| SYS-02 | Not Found | P | M2 | All | FR-015, AC-38 |
| PUB-01 | Public Menu (read-only) | P | M14 | EC | F-23, FR-070–074 |
| ACC-01 | My Account / Change Password (forced at first login) | P | M2 | OW, ST | F-01, F-05, FR-003 |
| SET-01 | First-Login Setup Wizard | W | M3 | OW | F-06, J-2, AC-09 |
| SET-02 | Business Profile & Settings | P | M3 | OW | F-06, FR-016 |
| SET-03 | Locations | P/D | M3 | OW | F-06, FR-017 |
| SET-04 | Payment Method Labels (offline) | P | M3/M7 | OW | F-14, FR-041 |
| STF-01 | Staff List | P | M4 | OW | F-07 |
| STF-02 | Staff Create/Edit + Permissions | Dr | M4 | OW | F-07, FR-018–021 |
| PRC-01 | Pricing Rules (Discounts / Taxes / Charges tabs) | P | M6 | OW | F-11, FR-028–030 |
| PRC-02 | Rule Create/Edit | D | M6 | OW | F-11 |
| CAT-01 | Categories | P | M5 | OW, ST* | F-08, FR-022 |
| CAT-02 | Products List | P | M5 | OW, ST* | F-09 |
| CAT-03 | Product Create/Edit | P/Dr | M5 | OW, ST* | F-09, FR-023–025 |
| CAT-04 | Special Menus List | P | M5 | OW | F-10 |
| CAT-05 | Menu Editor + Publish/QR | P | M5/M14 | OW | F-10, F-23, FR-026, 027, 070, 073 |
| IMP-01 | Bulk Import (upload → report) | W/D | M13 | OW, ST* | F-22, FR-061–067 |
| INV-01 | Inventory Overview | P | M8 | OW, ST* | F-15, FR-043 |
| INV-02 | Stock Adjustment | D | M8 | OW, ST* | F-15, FR-044 |
| INV-03 | Stock Ledger | P | M8 | OW | F-15, FR-044 |
| ORD-01 | New Order (type, menu, items) | P | M7 | OW, ST | F-12, FR-031, 036 |
| ORD-02 | Order Review, Discount, Confirm | P | M7 | OW, ST | F-12, FR-032–035 |
| ORD-03 | Record Payment | D | M7 | OW, ST | F-14, FR-041 |
| ORD-04 | Bill / Receipt (print, PDF, QR) | P | M7/M14 | OW, ST | F-12, F-23, FR-037, 068 |
| ORD-05 | Order List (incl. held drafts) | P | M7 | OW, ST | F-13, FR-036 |
| ORD-06 | Order Detail / Edit / Status | P | M7 | OW, ST | F-13, FR-038–040 |
| ORD-07 | Cancel Order | D | M9 | OW, ST* | F-16, FR-047–048 |
| ORD-08 | Return Order | P/D | M9 | OW, ST* | F-17, FR-049–051 |
| ORD-09 | Bill Lookup (scan or enter `billCode`) | P | M14 | OW, ST | F-23, FR-069 |
| ANA-01 | Analytics Dashboard | P | M10 | OW, ST* | F-18, FR-052–055 |
| NTF-01 | Notifications (bell panel; full list later) | Panel/P | M11 | OW, ST | F-19, FR-056 |
| AUD-01 | Audit Log | P | M12 | OW | F-20, FR-057 |

**Not screens:**
- The bootstrap command (F-01) is a command-line operation.
- Soft delete and restore (J-7) are actions inside list pages, not separate pages.
- Infrastructure health (NFR-OBS-1) is monitoring tooling, not an in-app page.

**Common states (apply to every page, not repeated below):** loading (skeleton), empty, error with retry, unauthorized (SYS-01), not found (SYS-02), disabled actions (with reason), permission-restricted (action hidden in the UI and refused by the API).

**Soft-delete pattern (CAT-01, CAT-02, CAT-04, SET-03, PRC-01):** each list has a "Show deleted" toggle. Deleted rows show a **Restore** action for the Owner only. Restore is rejected with an explanation if the name or SKU is now used by another record (EC-31).

---

## 5. Complete E2E Page Flow

**Bootstrap and onboarding (J-1, J-2):**
Operator bootstrap command (no screen) → AUTH-01 → ACC-01 (forced password change) → SET-01 wizard (profile, first location, currency/timezone, taxes/charges, payment labels) → CAT-01 → CAT-02/03 or IMP-01 → CAT-04/05 → PRC-01 → STF-01/02 → ready. Ordering is blocked until one location and one product exist.

**Staff activation (J-8):**
Owner creates staff in STF-02 → invitation email → AUTH-04 → AUTH-01 → ORD-01.

**Order chain (J-3), the primary journey:**
AUTH-01 → ORD-01 (type, menu, items) → ORD-02 (live totals, discount within limit, confirm) → ORD-04 (bill with QR) → ORD-03 (record payment) → Completed → ANA-01 / ORD-05.
- Alternatives: hold draft → ORD-05 → resume; switch type; split payment; pay later.
- Staff landing page is ORD-01. Owner landing page is ANA-01 (or SET-01 if setup is incomplete).

**Exception flows:**
- ORD-06 → ORD-07 cancel (J-4) → refund-due flag → mark settled in ORD-06.
- ORD-06 (Completed) → ORD-08 return (J-5) → refund recorded manually → ANA-01.
- ORD-04 QR → ORD-09 → ORD-04 (J-10).
- Low stock → NTF-01 → INV-01 → INV-02.
- Delete a record → "Show deleted" → Restore (J-7).

**Customer path:** Owner publishes in CAT-05 → QR → PUB-01 (no login, read-only). Unpublish or regenerate leads to SYS-02.

**Page roles in the flow:**

| Class | Pages |
|---|---|
| Entry | AUTH-01, AUTH-03, AUTH-04, PUB-01 |
| Main workflow | ORD-01, 02, 03, 04, 06 |
| Supporting | CAT, PRC, INV, STF, SET, IMP |
| Completion | ORD-04 (bill), ANA-01 |
| Exception | ORD-07, ORD-08, SYS-01, SYS-02 |
| Administrative | SET-02, STF, PRC, AUD-01 |

---

## 6. Page-by-Page Requirements

### Authentication, account and public

| Page | Purpose, content, entry | Actions | Rules and validation | Special states | Navigation |
|---|---|---|---|---|---|
| **AUTH-01 Sign In** | Entry for Owner and Staff. Email and password only. No customer code, no sign-up link. | Sign in, go to forgot password | Generic invalid-credentials message. 5 failures lock the account for 15 min. Deactivated user refused with a status message (AC-08). Password ≥ 8 characters, mixed complexity. | Locked, deactivated, session expired | `must_change_password` → ACC-01. Otherwise OW → ANA-01 (or SET-01 if setup incomplete), ST → ORD-01 |
| **AUTH-02 Forgot Password** | Request a reset email. | Submit email | Always show a neutral confirmation (no account enumeration). | Email send failure | AUTH-01 |
| **AUTH-03 Reset Password** | Set a new password via a single-use link. | Set password | Link valid 60 min, single use. Password policy applies. Reset invalidates other sessions. | Expired or used link | AUTH-01 |
| **AUTH-04 Activate Account** | Invited Staff sets a password from the email link. | Set password | Link valid 72 h. Owner can resend from STF-01. | Expired link (resend path), already activated | AUTH-01 |
| **ACC-01 My Account** | Own profile and change password. In **forced mode** (first login with a temporary password) it is the only reachable screen until the password is changed. | Change password | Policy applies. Change invalidates other sessions. Forced mode hides all navigation. | Forced mode, wrong current password | Role home |
| **SYS-01 / SYS-02** | Permission-denied and not-found pages. | Back to home | Unknown identifiers return not found. A Staff user without revenue visibility who opens an analytics URL sees SYS-01. | None | Role home |
| **PUB-01 Public Menu** | Entry via menu QR, no login. Shows menu name, description, and for each product its name, description, price and image only. | Browse. **No cart, no checkout, no ordering, no account.** | Must never expose `sku`, stock, cost, staff data, orders or revenue. Access comes from the token only. | Unpublished or revoked token (SYS-02), empty menu (empty-state message), missing image (placeholder) | None outward. Gated by OQ-16. |

### Setup, staff and pricing

| Page | Purpose and content | Actions | Rules and validation | Special states | Navigation / dependencies |
|---|---|---|---|---|---|
| **SET-01 Setup Wizard** | Profile, first location, currency/timezone, taxes/charges, payment labels, first product. Entry is the first Owner login after the password change. | Next/back, skip optional steps, finish | Ordering is blocked until one location and one product exist (J-2). Valid timezone and currency from standard lists. | Resumable if abandoned | ORD-01, CAT-02 |
| **SET-02 Business Settings** | Name, logo, address, contact, timezone, currency, tax registration (optional), receipt header/footer, week-start day, negative-stock policy | Save | Currency or tax changes do not alter existing orders (snapshot). The business profile is never deleted. | Currency-change warning (EC-17) | Location selector in ORD-01, ANA-01 |
| **SET-03 Locations** | List with add, edit, deactivate | Add, edit, deactivate, restore | No plan limit. Deactivating a location with open orders is blocked. | Empty | Location selector |
| **SET-04 Payment Labels** | Offline methods (Cash default, others custom) | Add, rename, disable | Labels only, never processed. Disabled methods stay on history. | None | ORD-03 |
| **STF-01 Staff List** | Name, status, locations, discount limit, revenue flag | Create, edit, deactivate/reactivate, resend invite, reset password | Staff are never hard-deleted. No staff-count limit. | Empty | STF-02 |
| **STF-02 Staff Form** | Name, email/phone, locations, **discount limit 0–100 % (and/or max amount)**, **revenue visibility**, other toggles (cancel, return, inventory, catalog-edit, import) | Save, invite | Defaults: 0 % and visibility off. Staff cannot edit their own permissions. Unique email. Takes effect on the next request. | Duplicate email | Which toggles exist depends on OQ-05. |
| **PRC-01 Pricing Rules** | Tabs for Discounts (presets), Taxes, Charges | Create, edit, activate, deactivate, delete, restore | Versioned. Never rewrites past orders. | Empty per tab | PRC-02 |
| **PRC-02 Rule Form** | Discount: type, value, scope. Tax: rate, applies-to, inclusive/exclusive. Charge: type, order-type applicability, taxable. | Save | Rate 0–100, fixed ≥ 0, unique names. Conflicting inclusive/exclusive for one product is rejected. | Validation errors | Needs the shared money module. |

### Catalog, import, inventory

| Page | Purpose and content | Actions | Rules and validation | Special states | Navigation / dependencies |
|---|---|---|---|---|---|
| **CAT-01 Categories** | Name, order, active, description | Create, edit, reorder, deactivate, soft-delete, restore, import | Unique name. Deleting one with products requires reassigning or leaving products uncategorized. | Duplicate name, restore conflict | CAT-02, IMP-01 |
| **CAT-02 Products List** | Name, price, category, availability, stock flag | Search/filter, create, toggle availability, soft-delete, restore, import | Unlimited count. Staff default: availability and stock only. | Large list (pagination/search) | CAT-03, IMP-01 |
| **CAT-03 Product Form** | Name, categories, price, description, image, SKU, availability, track-inventory, opening stock, threshold, tax applicability | Save, deactivate, soft-delete | Price ≥ 0. SKU unique. Image type/size limits. Price edits affect future orders only. | Duplicate SKU | Variants/add-ons pending OQ-06. |
| **CAT-04 Menus List** | Name, product count, active/published | Create, activate, publish, soft-delete, restore | A zero-product menu cannot be activated or published. | Empty | CAT-05 |
| **CAT-05 Menu Editor** | Products, optional menu-specific price, schedule, order-type applicability, **publish toggle, QR download, regenerate token** | Save, publish, unpublish, regenerate | Menu price overrides base only inside this menu. Unpublish or regenerate revokes the link immediately. Owner only. | Emptied after publishing (EC-28), all products unavailable | PUB-01 |
| **IMP-01 Bulk Import** | Choose entity (category, product, menu, inventory) → upload CSV or XLSX → result. Offers a column template. | Upload, view report, re-upload | Header row required. Upsert on `sku` or `name`. **Never deletes.** A failing row never blocks valid rows. `.xlsx` and CSV only. Whole-file rejection for unreadable, oversized or missing-column files. | Header-only file (0 imported), duplicate keys in file, rejected file, report with total/imported/failed and row-numbered errors | Back to source list |
| **INV-01 Inventory** | Tracked products, stock, threshold, low/out-of-stock filters | Adjust, import | One business-wide stock pool until OQ-07 resolves | Empty | INV-02, INV-03 |
| **INV-02 Adjust Stock** | Add/remove, reason (purchase, wastage, correction), quantity | Save | Cannot go negative when the policy is "block". Writes a ledger entry. | Insufficient-stock error | INV-01 |
| **INV-03 Ledger** | Immutable entries: who, when, why, delta, before/after | Filter by product and date | Read-only | Empty | INV-01 |

### Orders and reversals

| Page | Purpose and content | Actions | Rules and validation | Special states | Navigation / dependencies |
|---|---|---|---|---|---|
| **ORD-01 New Order** | Mandatory Dine-in / Take-away choice, location, menu/category browser, item grid with quantities and notes, optional customer name/phone, table/token ref | Add/remove items, hold draft, proceed | Order type is required. Unavailable and out-of-stock items cannot be added. Decimal quantities only for weight-based items. | Product becomes unavailable mid-entry, setup incomplete (blocked) | ORD-02, ORD-05. Mobile-critical (≤ 300 ms interactions). |
| **ORD-02 Review & Confirm** | Line items, **live totals** (subtotal, discount, taxes, charges, rounding, grand total), discount control showing the user's limit, order-type switch | Apply discount, switch type, edit, confirm | Totals follow RULE-03. A discount over the limit is blocked with the allowed limit shown. Owner discount cannot exceed the subtotal. Idempotent confirm (one order on double tap). | Price changed since draft (refresh prompt), stock conflict, network failure (retry safely) | ORD-04, ORD-03 |
| **ORD-03 Record Payment** | Method from SET-04 labels, amount received, change, split lines, pay-later flag, reference note | Save | Cash must be ≥ total unless pay-later. Split sums to total. **No online option anywhere.** | Underpayment error, zero-value order (Owner only) | ORD-04 |
| **ORD-04 Bill** | Business details, order number, type, items, discount, taxes, charges, total, payment status, **QR encoding `billCode` only** | Print, PDF, share link, download | QR holds no prices, names or totals. Available once Confirmed. | Unpaid, Paid, Cancelled, Returned variants | ORD-06 |
| **ORD-05 Order List** | Orders and held drafts: number, type, status, total, staff, time. Filters for status, type, date, refund-due. | Search, resume draft, open | Staff see their assigned locations. Totals follow monetary visibility rules. | Empty | ORD-06, ORD-01 |
| **ORD-06 Order Detail** | Full snapshot, payments, state history, cancel/return records, refund-due flag | Edit (until Completed), advance state, record payment, cancel, return, **mark refund settled** | Completed orders are immutable except via return. Edits recompute totals and adjust stock by the delta. Concurrent edit gives a refresh warning. | Invalid transition, Cancelled, Partially/Fully Returned | ORD-07, ORD-08, ORD-04 |
| **ORD-07 Cancel** | Reason (list + note) | Confirm | Only Confirmed/Preparing/Ready. Stock restored, number never reused, a paid order is flagged "Refund due (manual)". | Already completed (guided to Return) | ORD-06 |
| **ORD-08 Return** | Select items and quantities, reason, "return to stock", computed refund | Confirm, adjust refund (Owner only) | Order must be Completed and within the return window (default 7 days). Quantity ≤ purchased − already returned. Refund is manual. | Over-quantity, outside window | ORD-06 |
| **ORD-09 Bill Lookup** | Scan camera or type `billCode` | Look up | Indexed lookup behind the authenticated session. Unauthenticated callers are sent to login and get no data. | Unknown code | ORD-04 |

### Analytics, notifications, audit

| Page | Purpose and content | Actions | Rules and validation | Special states | Navigation / dependencies |
|---|---|---|---|---|---|
| **ANA-01 Analytics** | Period selector with **exactly five options** (Today, Last 2 Days, Last 7 Days, This Week, This Month), location filter. Cards, trend chart and tables for all F-18 metrics. | Change period/location, refresh | Staff without Revenue Visibility see no analytics screen, and the API returns 403. Sales-by-staff is Owner only. Boundaries use the business timezone. Totals reconcile to orders, returns and cancellations. | Empty with zeros (EC-18), permission denied (EC-14) | Drill to ORD-05 |
| **NTF-01 Notifications** | Low stock, out of stock, staff cancellations, refund-due reminders | Mark read, open target | Low stock fires once per crossing | Empty | INV-01, ORD-06 |
| **AUD-01 Audit Log** | Business audit events | Filter by date, user, event type | Read-only, immutable. Owner only. | Empty | None |

---

## 7. Role-Based Page Access Matrix

Roles are exactly those in the PRD. "Cfg" means configurable by the Owner per staff member.

| Page | Owner | Staff | End Customer | Access type |
|---|---|---|---|---|
| AUTH-01, 02, 03 | Use | Use | No access | Public |
| AUTH-04 | No access | Use | No access | Token link |
| ACC-01 | Use | Use | No access | Authenticated |
| PUB-01 | View | View | View | Public, read-only |
| SET-01, 02, 03, 04 | View/Edit | No access | No access | Owner only |
| STF-01, 02 | View/Edit | No access | No access | Owner only |
| PRC-01, 02 | View/Edit | No access | No access | Owner only |
| CAT-01, 02, 03 | View/Edit | Cfg (default: availability/stock only) | No access | Cfg |
| CAT-04, 05 | View/Edit | View menu selection only | No access | Owner only (publish) |
| IMP-01 | Edit | Cfg (catalog-edit) | No access | Cfg |
| INV-01, 02 | View/Edit | Cfg | No access | Cfg |
| INV-03 | View | No access | No access | Owner only |
| ORD-01, 02, 03, 04, 05, 06, 09 | View/Edit | View/Edit (assigned locations) | No access | Authenticated |
| ORD-07, ORD-08 | Edit | Cfg | No access | Cfg |
| ANA-01 | View | Cfg (Revenue Visibility) | No access | Cfg |
| NTF-01 | View | View (permitted types) | No access | Role-filtered |
| AUD-01 | View | No access | No access | Owner only |
| Restore soft-deleted records (in lists) | Use | No access | No access | Owner only |

No role exists above the Owner. Every restriction must also be enforced by the API through the central guard, not only hidden in the UI.

---

## 8. Existing vs Required Comparison

| Page(s) | Required | Existing | Status | Action |
|---|---|---|---|---|
| AUTH-01 Sign In | Yes | Yes (`sign-in-form`) | Needs Modification | Align to PRD (see §11) |
| AUTH-02, 03, 04 | Yes | No | Required but Missing | Build |
| ACC-01 | Yes | No | Missing | Build |
| SYS-01, 02 | Yes | No | Missing | Build |
| PUB-01 | Yes (gated OQ-16) | No | Missing | Build |
| App shell / role nav | Yes | Layout and guard exist, generic nav | Partially Implemented | Extend |
| SET-01…04 | Yes | `settings` placeholder only | Missing | Build, replacing placeholder |
| STF-01, 02 | Yes | No | Missing | Build |
| PRC-01, 02 | Yes | No | Missing | Build |
| CAT-01…05 | Yes | No | Missing | Build |
| IMP-01 | Yes | No | Missing | Build |
| INV-01, 02 | Yes | No | Missing | Build |
| INV-03 | Yes | No | Missing | Build (Phase 2) |
| ORD-01…09 | Yes | No | Missing | Build |
| ANA-01 | Yes | No | Missing | Build |
| NTF-01 | Yes | No | Missing | Build |
| AUD-01 | Yes | No | Missing | Build (Phase 2) |
| Sign-up | No | Yes | Unnecessary | Remove |
| `validate`, `$customer_code/sign-in` | No | Yes | Unnecessary | Remove |
| `home`, `about`, `index` | No | Yes | Placeholder / Unnecessary | Replace with role home |

---

## 9. Missing Pages

| Cluster | Why / requirement | Workflow | Roles | Main functionality | Dependencies |
|---|---|---|---|---|---|
| **Order spine** (ORD-01…09) | Core transaction capture. BO-1, BR-004/005, F-12–F-14, F-23. | J-3, J-4, J-5, J-10 | OW, ST | Entry, live totals, payment, bill, lifecycle, cancel, return, QR lookup | Catalog, pricing, inventory, money module, auth guard and permission hook |
| **Catalog** (CAT, IMP) | BR-003, F-08–F-10, F-22 | J-2, J-9 | OW, ST* | Unlimited categories, products, menus, bulk upsert with row report, soft delete and restore | Locations |
| **Pricing** (PRC) | BR-005, F-11 | J-2, J-3 | OW | Discounts, taxes, charges, versioned | Money module |
| **Inventory** (INV) | BR-008, F-15 | J-3 | OW, ST* | Stock, adjustments, ledger, alerts | Products, orders |
| **Staff** (STF) | BR-006/007, F-07 | J-8 | OW | Create, permissions, limits | Auth, email provider |
| **Setup/Settings** (SET, ACC) | F-01, F-06, J-1, J-2 | J-1, J-2 | OW | Forced password change, wizard, settings, locations, payment labels | Auth, bootstrap command |
| **Auth completion** (AUTH-02/03/04) | F-05, F-07 | J-8 | OW, ST | Reset and Staff activation | Email provider |
| **Analytics** (ANA-01) | BR-010, F-18 | J-6 | OW, ST* | Five periods, metrics, visibility rules | Orders, returns, cancellations |
| **Public menu** (PUB-01) | F-23, FR-070–074 | J-10 | EC | Read-only menu via token | Menu publish (CAT-05), OQ-16 |
| **Notifications / Audit** (NTF, AUD) | F-19, F-20 | All | OW, ST | Alerts and audit views | Event pipeline |

---

## 10. Partially Implemented Pages

| Item | What exists | What is missing |
|---|---|---|
| **App shell (`__mainLayout`, `config/menu.ts`)** | Session guard, layout, generic nav config | Role-aware navigation (Owner vs Staff), location context, forced-password-change gate, role-based home redirect, mobile bottom nav for Staff, 403/404 handling |

---

## 11. Pages Requiring Modification

| Page | Gap versus PRD |
|---|---|
| **AUTH-01 Sign In** | Remove the customer-code dependency (email resolves the user directly). Add: deactivated-user and lockout messages, "forgot password" link, redirect to forced password change when `must_change_password` is set, role-based landing. Confirm the password policy messaging. |
| **`settings` placeholder** | Replace with SET-02 and its sub-sections. It is not a product screen today. |
| **`index` / `home`** | Collapse into one role-based redirect (OW → ANA-01 or SET-01, ST → ORD-01). |

---

## 12. Duplicate / Unnecessary Pages

| Item | Finding | Reasoning |
|---|---|---|
| **Sign-up** | Unnecessary, and a risk | The PRD has no self-registration. The Owner is created only by the bootstrap command (F-01, FR-001). With `/users` POST currently unguarded, an open sign-up route is a direct access risk. Remove it. |
| **`validate` + `$customer_code/sign-in`** | Unnecessary | A customer code existed only to choose a tenant database. With one database per deployment there is nothing to choose. Remove both and the `use-customer` hook. |
| **`about`** | Unnecessary | No requirement. |
| **`home` / `index`** | Duplicate | Merge into the role-based home. |
| **`/jwt_user/*` aliases** | API-level duplicate | Not a page. Retire once the frontend uses `/auth/*`. |

Nothing is removed without a reason above. Working sign-in and shell code is kept.

---

## 13. MVP Pages (Must Have)

- **Auth and system:** AUTH-01–04, SYS-01, SYS-02, ACC-01
- **Setup:** SET-01–04
- **Staff and pricing:** STF-01, STF-02, PRC-01, PRC-02
- **Catalog and import:** CAT-01–05, IMP-01
- **Inventory:** INV-01, INV-02
- **Orders:** ORD-01–09
- **Analytics:** ANA-01
- **Notifications:** NTF-01 (bell panel for low-stock and refund-due)
- **Public menu:** PUB-01, a client-requested slice that ships only after OQ-16 is answered

## 14. Phase 2 Pages

- INV-03 Stock Ledger (entries are recorded in MVP, the view comes later)
- AUD-01 Audit Log (events captured from MVP)
- NTF-01 full-page notification list
- Preparing/Ready order states (optional, A-07)

## 15. Future Pages

- F-21 screens, only if approved (OQ-02): multi-currency settings, offline PWA behaviors, AI forecasting views
- Owner data export (OQ-15)
- Variant/add-on and sub-category management (OQ-06)
- Per-location stock views (OQ-07)
- SMS/WhatsApp receipt configuration (OQ-13)
- Owner approval queue for over-limit discounts (OQ-14)
- Co-owner management, if OQ-18 resolves to more than one Owner

---

## 16. Requirement → Feature → Page Traceability

| Business Req. | Feature | Functional Req. | Journey | Pages |
|---|---|---|---|---|
| BR-001 | F-01 | FR-001–003 | J-1 | ACC-01, AUTH-01 (bootstrap itself has no page) |
| BR-001 | F-05 | FR-012–015 | J-1, J-3 | AUTH-01–04, SYS-01/02, ACC-01 |
| BR-005 | F-06 | FR-016, 017 | J-2 | SET-01–04 |
| BR-006, 007 | F-07 | FR-018–021 | J-8 | STF-01, 02, AUTH-04 |
| BR-003, 011 | F-08, F-09 | FR-022–025, 058 | J-2, J-7 | CAT-01, 02, 03 |
| BR-003, 011 | F-10 | FR-026, 027, 058 | J-2, J-7 | CAT-04, 05 |
| BR-005 | F-11 | FR-028–030 | J-2, J-3 | PRC-01, 02 |
| BR-004, 005, 006 | F-12 | FR-031–037 | J-3 | ORD-01, 02, 04, 05 |
| BR-009 | F-13 | FR-038–040 | J-3 | ORD-05, 06 |
| BR-012 | F-14 | FR-041, 042 | J-3 | ORD-03, SET-04 |
| BR-008 | F-15 | FR-043–046 | J-3 | INV-01, 02, 03 |
| BR-009 | F-16 | FR-047, 048 | J-4 | ORD-07, 06 |
| BR-009 | F-17 | FR-049–051 | J-5 | ORD-08 |
| BR-010 | F-18 | FR-052–055 | J-6 | ANA-01 |
| BR-015, 011 | F-19, F-20 | FR-056, 057 | all | NTF-01, AUD-01 |
| BR-003 | F-22 | FR-061–067 | J-9 | IMP-01 |
| BR-001, 004 | F-23 | FR-068–074 | J-10 | ORD-04, ORD-09, CAT-05, PUB-01 |

Every active feature has at least one page, except F-01 (command-line only) and F-21 (unconfirmed). F-02, F-03 and F-04 are retired and need no pages.

---

## 17. Navigation Structure

**Owner (bottom nav for primary items on mobile, sidebar on desktop):**
- Primary: Dashboard (Analytics) · New Order · Orders · Catalog · More
- Catalog group: Categories · Products · Menus · Import
- Operations group: Inventory · Pricing Rules · Staff
- Admin group: Settings (profile, locations, payment labels) · Audit Log (Phase 2) · My Account
- Global: Bill lookup (scan), notification bell, location switcher

**Staff (mobile bottom nav):**
New Order · Orders · Bill lookup · More. Catalog, Inventory, Analytics and Import appear only when granted. The analytics item is hidden entirely when Revenue Visibility is off.

**Forced password change:** while `must_change_password` is set, only ACC-01 is reachable and all navigation is hidden.

**Public:** PUB-01 has no navigation chrome beyond the menu itself.

---

## 18. Final Page Architecture

```
/sign-in  /forgot-password  /reset-password/:token  /activate/:token
/m/:publicToken                          PUB-01 (unauthenticated)
/403  /404

/app                                     (Owner / Staff, session required)
  account (ACC-01, forced mode at first login)
  setup (SET-01 wizard)
  dashboard (ANA-01)
  orders/new (ORD-01) · orders/review (ORD-02)
  orders · orders/:id (ORD-06) · orders/:id/bill (ORD-04)
  orders/:id/return (ORD-08) · bills/lookup (ORD-09)
  catalog/categories · catalog/products · catalog/products/:id
  catalog/menus · catalog/menus/:id · catalog/import
  inventory · inventory/ledger
  pricing
  staff
  settings (profile · locations · payment-labels)
  audit · notifications
```

There is no `/platform` area. Dialogs and drawers (STF-02, PRC-02, INV-02, ORD-03, ORD-07) live over their parent pages rather than as routes. Route paths are suggestions and can follow the existing file-based convention.

---

## 19. Implementation Gap Summary

| Measure | Count |
|---|---|
| Required screens in inventory | 37 |
| Implemented as required | 0 |
| Needs Modification | 1 (AUTH-01) |
| Missing | 36 |
| Partially implemented, not counted as a screen | 1 (app shell) |
| Existing pages with no PRD basis | Sign-up, `validate`, `$customer_code/sign-in`, `about` |

**Sequencing implied by the codebase (matches plan P1 to P7):**
1. **Auth guard, permission hook, `shared/money.ts`, bootstrap command.** No role-restricted page is safe before these exist. Also guard the open `/users` endpoint and remove `/customers/*`.
2. **Onboarding path** (AUTH-01 changes, ACC-01, SET-01–04, AUTH-02/03).
3. **Catalog, pricing, staff, import** (CAT, PRC, STF, IMP-01, AUTH-04), the prerequisite for any order.
4. **Order spine** (ORD-01–09, INV-01/02), the core product.
5. **Analytics, notifications, public menu**, then Phase 2 items.

**Cross-cutting UI work needed:** role-aware shell, forced-password-change gate, location context, shared 403/404, a money display component used by pricing, bill and analytics, and the "Show deleted / Restore" list pattern.

---

## 20. Open Questions

1. **Sign-up page:** Confirm it is scaffolding and can be removed. The PRD allows no self-registration.
2. **OQ-16:** Is the public read-only menu accepted? PUB-01 and the publish controls in CAT-05 depend on it.
3. **OQ-05:** Which staff permissions are configurable (cancel, return, inventory, catalog edit, import)? STF-02 and the Staff column of §7 depend on this.
4. **OQ-18:** Is a single Owner account enough? Co-owners would add a user-management view for Owners.
5. **OQ-19:** Who runs bootstrap, backups, Owner password recovery and permanent purge? None has a screen, so confirm the command-line procedures are acceptable.
6. **OQ-02 / Section 37:** Are multi-currency, offline PWA or AI forecasting in the first release? This would add pages and conflicts with "fully online".
7. **OQ-06 / OQ-07:** Variants, add-ons and sub-categories, and stock per location or business-wide. These change CAT-03 and INV-01.
8. **Staff location scope:** If Staff are assigned to several locations, do they pick a location per order (ORD-01) or is it fixed?
9. **Bill lookup:** Is ORD-09 an in-app camera scan, or do staff type the code? The PRD says a scan "resolves the bill" but requires authentication.
10. **Refund settlement:** The PRD says "until the user marks it settled" but names no screen. This analysis puts it in ORD-06 with a filter in ORD-05. Confirm.
11. **Restore UX:** Is a "Show deleted" toggle on each list acceptable, or does the Owner want one central "Deleted items" page?
12. **OQ-15:** Is an Owner data export needed? It would add an export screen.
13. **Order lifecycle states (A-07):** Is Preparing/Ready used, and does it need a kitchen-style board?
14. **Items to verify in the real repository:** what the sign-up route does, what `config/menu.ts` contains, and whether `sign-in-form.tsx` already handles lockout and deactivated-user messages.
