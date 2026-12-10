# Bizly — Final Pages & Menus

| Item | Value |
|---|---|
| Status | Final for build. Supersedes the page list in `Bizly_Page_Architecture_Analysis.md` (37 screens → 21 pages) |
| Roles | `SUPER_ADMIN`, `VENDOR_OWNER`, `VENDOR_STAFF` (the existing code constants) |
| Companion | `SCHEMA.md` (patched to match this file) |

**Super Admin note.** You listed Super Admin again, so it is kept, but only as the **system administrator of this one business**. Still no vendors, no plans, no tenants and no access to business data. It has two pages. If you would rather have no Super Admin, delete section 4.1 and the bootstrap creates the Owner directly, as in the earlier revision.

---

## 1. Decisions on the open items

Taken from the client / product-owner position, with the business reason.

| # | Item | Decision | Reason and guardrail |
|---|---|---|---|
| 1 | Payments and returns embedded in `order` | **Accepted** | A busy dine-in bill has a handful of split payments, and returns are limited to a 7-day window. The service rejects more than **20 payments** or **20 returns** per order. Beyond that the data would move to its own collection |
| 2 | Locations inside `business` | **Accepted** | Expected size: a stall has 1, a mid-size business 2 to 10, an enterprise up to about 50 (the NFR-SCAL-1 target). Cap at **100 locations**. Split out only if a business exceeds that |
| 3 | `audit_event` TTL | **Remove the TTL.** Keep audit events indefinitely | Audit evidence settles disputes. It is small, so storage is no concern, and automatic deletion of evidence is a bigger risk than keeping it. 24 months becomes the *minimum*, not an expiry. Any archive is an operator decision. `user_auth_token` and `notification` keep their TTLs |
| 4 | Name propagation (`{ _id, name }`) | **Preferred over id-only** | Renames are rare and at this scale one `updateMany` is trivial. Showing names without joins is worth it. Historical documents are never rewritten |
| 5 | Driver | **Mongoose** (plan D-1) | Already installed, transactions work, schemas exist. Amend the Technology Stack to match |

Two related questions, also decided:

| Question | Decision |
|---|---|
| OQ-05: which staff permissions can the Owner grant? | Five codes: `catalog.edit`, `inventory.adjust`, `order.edit`, `order.cancel`, `order.return`. Plus the existing discount limit and revenue-visibility flag |
| OQ-18 / OQ-19: who creates the Owner and recovers access? | **Super Admin** creates and resets the single Owner account. This replaces the operator command line for those jobs |

---

## 2. Roles and permissions

| Role | Purpose | Can see | Cannot see |
|---|---|---|---|
| `SUPER_ADMIN` | Runs the deployment: system health, the Owner account | System overview, Owner account (name, email, status), admin activity | Any business data: orders, catalog, stock, revenue, staff, customers. No impersonation |
| `VENDOR_OWNER` | Runs the business | Everything in the business | Super Admin pages |
| `VENDOR_STAFF` | Works the counter | Order screens and the catalog in read mode; more only when the Owner grants it | Settings, pricing, staff, audit. Revenue unless `revenue_visible` is on |

**Staff grants** (set by the Owner in the Staff drawer):

| Grant | Unlocks |
|---|---|
| none (default) | New Order, Orders and Order Detail, Products (read, availability toggle), record payment |
| `catalog.edit` | Full Products edit, Categories, Menus, Import |
| `inventory.adjust` | Inventory page and stock adjustment |
| `order.edit` | Edit a non-completed order |
| `order.cancel` | Cancel an order |
| `order.return` | Process a return |
| `revenue_visible` flag | Dashboard |

---

## 3. Page inventory (21 pages)

Rule used to keep this minimal: **one route per workspace.** Create/edit forms are drawers, short actions are dialogs, related views are tabs. A child *route* exists only where the child is a full workspace (Order Detail, Menu Editor).

| # | Page | Route | Parent | Roles | Children (not routes) |
|---|---|---|---|---|---|
| 1 | Sign In | `/sign-in` | none | public | none |
| 2 | Forgot / Reset / Activate Password | `/forgot-password`, `/reset-password/:token`, `/activate/:token` | none | public | One page, three modes |
| 3 | Public Menu | `/m/:publicToken` | none | public | none |
| 4 | Error (403 / 404) | `/403`, `/404` | none | all | One page, two states |
| 5 | My Account | `/app/account` | none | all | Change password. Forced mode at first login |
| 6 | System Overview | `/app/admin/overview` | System | SA | none |
| 7 | Owner Account | `/app/admin/owner` | System | SA | Tabs: Details · Activity. Drawer: Create owner. Dialogs: Reset password, Deactivate / Reactivate |
| 8 | Setup Wizard | `/app/setup` | none | OWNER | Steps only. Shown until `setup_completed` |
| 9 | Dashboard | `/app/dashboard` | none | OWNER, STAFF if `revenue_visible` | none |
| 10 | New Order | `/app/orders/new` (`?edit=:id` to edit) | Orders | OWNER, STAFF | Step 2 Review & Confirm. Dialog: Record payment |
| 11 | Orders | `/app/orders` | Orders | OWNER, STAFF | Tabs: All · Held · Refund pending |
| 12 | Order Detail | `/app/orders/:id` | Orders › child route | OWNER, STAFF | Tabs: Summary · Bill · History. Dialogs: Record payment, Cancel, Mark refund settled. Drawer: Return |
| 13 | Products | `/app/catalog/products` | Catalog | OWNER, STAFF (read) | Drawer: Product form. Dialog: Import. Toggle: Show deleted |
| 14 | Categories | `/app/catalog/categories` | Catalog | OWNER, STAFF with `catalog.edit` | Drawer: Category form. Dialog: Import |
| 15 | Menus | `/app/catalog/menus` | Catalog | OWNER, STAFF with `catalog.edit` | Dialog: Import |
| 16 | Menu Editor | `/app/catalog/menus/:id` | Catalog › Menus › child route | OWNER, STAFF with `catalog.edit` (publish is Owner only) | Product picker, Publish, QR, Regenerate token |
| 17 | Inventory | `/app/inventory` | none | OWNER, STAFF with `inventory.adjust` | Tabs: Stock · Ledger. Dialogs: Adjust stock, Import |
| 18 | Business Settings | `/app/settings/business` | Settings | OWNER | Tabs: Profile · Locations · Payment Methods · Ordering Rules. Drawer: Location form |
| 19 | Pricing Rules | `/app/settings/pricing` | Settings | OWNER | Tabs: Discounts · Taxes · Charges. Drawer: Rule form |
| 20 | Staff | `/app/settings/staff` | Settings | OWNER | Drawer: Staff form with permissions. Row actions: resend invite, reset password, deactivate |
| 21 | Audit Log | `/app/settings/audit` | Settings | OWNER | Filters only |

**Not pages:**

| Item | Where it lives |
|---|---|
| Bill lookup (scan or type `billCode`) | Dialog from the header, opens Order Detail › Bill |
| Notifications | Bell panel in the header |
| Bulk import | Dialog launched from Products, Categories, Menus and Inventory |
| Soft-delete restore | "Show deleted" toggle plus a Restore action (Owner only) on each list |
| Bootstrap | Command line, creates the business, default location and Super Admin |

### How 37 screens collapsed

| Earlier screens | Now |
|---|---|
| AUTH-02, 03, 04 | Page 2 |
| SYS-01, 02 | Page 4 |
| SET-01 to 04 | Page 8 (wizard) and page 18 (tabs) |
| STF-01, 02 | Page 20 and its drawer |
| PRC-01, 02 | Page 19 and its drawer |
| CAT-01 to 05 | Pages 13 to 16 |
| IMP-01 | Dialog |
| INV-01 to 03 | Page 17 (tabs and dialog) |
| ORD-01, 02 | Page 10 |
| ORD-03, 07, 08, 09 | Dialogs and a drawer |
| ORD-04, 06 | Page 12 (Bill tab) |
| ORD-05 | Page 11 |
| ANA-01 | Page 9 |
| NTF-01 | Header panel |
| AUD-01 | Page 21 |

---

## 4. Page content

### 4.1 Super Admin pages

| Page | Content | Rules |
|---|---|---|
| **System Overview** | Cards: API status and latency, database status, email delivery status, last backup, user counts by status (active, invited, deactivated), order **count** only | No amounts, no names, no business content. A widget that fails shows "unavailable" while the others load |
| **Owner Account** | Details: name, email, phone, status, last login. Activity: account events only (created, reset, deactivated, login failures) | Exactly one Owner. If none exists, the page shows **Create owner** (drawer: name, email, phone). Create sends an invite link (72 h). Reset sends a reset link. Deactivate blocks login but keeps all data. No access to anything the Owner owns |

### 4.2 Shared and public

| Page | Content | Rules |
|---|---|---|
| **Sign In** | Email and password | Generic error. 5 failures lock for 15 min. Deactivated user refused with a message. Lands: SA → System Overview, OWNER → Dashboard (or Setup), STAFF → New Order. `must_change_password` goes to My Account first |
| **Forgot / Reset / Activate** | Mode 1: email field. Mode 2 and 3: new password with policy hints | Neutral message on forgot. Reset link 60 min, activation 72 h, single use |
| **My Account** | Name, phone, change password | Forced mode hides all navigation until the password is changed |
| **Public Menu** | Menu name, description, products with name, description, price, image | Read-only. No cart, no checkout, no account. No `sku`, stock, cost or staff data. Revoked or unpublished token shows the 404 state |
| **Error** | 403 "no permission" and 404 "not found" | Unknown ids return 404 |

### 4.3 Owner and Staff workspaces

| Page | Content | Key actions and rules |
|---|---|---|
| **Setup Wizard** | Steps: Business → First location → Currency and timezone → Taxes and charges → Payment methods → First product | Skippable except location and one product. Resumable. Orders stay blocked until a location and a product exist |
| **Dashboard** | Segmented control with exactly five periods (Today, Last 2 Days, Last 7 Days, This Week, This Month), location filter, metric cards, trend chart, tables | Staff without `revenue_visible` have no menu item, and a direct URL gives 403. Sales-by-staff is Owner only. Period boundaries use the business timezone |
| **New Order** | Step 1: order type (required), location, menu or category browser, item grid, notes, optional customer name and phone. Step 2: live totals and discount | Items unavailable or out of stock cannot be added. Discount above the user's limit is blocked and the limit is shown. Confirm is idempotent. After confirm: Record payment dialog, then Order Detail › Bill. Hold saves a draft. `?edit=:id` reuses this page to edit |
| **Orders** | Table: number, type, status, total, staff, time. Tabs All · Held · Refund pending. Filters: status, type, date | Held drafts resume in New Order. Staff see only their assigned locations |
| **Order Detail** | Summary (items, totals, payments), Bill (print, PDF, QR with `billCode` only), History (state changes, returns, cancellation) | Completed orders cannot be edited, only returned. Cancel needs a reason, restores stock and flags "Refund due (manual)". Return needs completed state, the 7-day window, quantity ≤ purchased − returned. Mark refund settled is Owner only |
| **Products** | Table: name, price, categories, availability, stock. Search, category filter, Show deleted | Staff default: view and toggle availability. Drawer fields: name, categories, price, description, image, SKU, tax, track-inventory, stock, threshold. Price change applies to new orders only. Restore blocked on a SKU or name conflict |
| **Categories** | Table with drawer form | Unique name. Deleting a category with products asks to reassign or leave them uncategorized |
| **Menus** | Table: name, products, active, published | A menu with no products cannot be activated or published |
| **Menu Editor** | Name, active, product picker with optional menu price, Publish switch, QR download, Regenerate token | Publish and regenerate are Owner only. Unpublish or regenerate revokes the old link at once |
| **Inventory** | Stock tab: tracked products with low and out-of-stock filters. Ledger tab: immutable movements by product and date | Adjust needs a reason (purchase, wastage, correction). Cannot go negative when policy is `block` |
| **Business Settings** | Profile (name, logo, address, timezone, currency, tax number, receipt text). Locations (drawer). Payment Methods (labels, Cash default). Ordering Rules (negative-stock policy, return window, week start) | Currency or tax changes never alter existing orders. Cannot deactivate a location with open orders |
| **Pricing Rules** | Discounts, Taxes, Charges tabs, each a table with a drawer | Versioned. Never rewrites past orders. Rate 0 to 100 %. Charges apply by order type |
| **Staff** | Table: name, status, locations, discount limit, revenue flag | Drawer: name, contact, locations, discount limit, revenue visibility, the five grants. Defaults: 0 % and off. Staff cannot edit their own permissions. Takes effect on the next request |
| **Audit Log** | Table with date, user and event-type filters | Read-only. Owner only |

---

## 5. Menus

### 5.1 Super Admin

```
System
  ├─ Overview            /app/admin/overview
  └─ Owner Account       /app/admin/owner
Footer: My Account · Sign out
```

### 5.2 Vendor Owner

```
Dashboard                /app/dashboard
Orders
  ├─ New Order           /app/orders/new
  └─ All Orders          /app/orders
        └─ (child, not in menu) Order Detail   /app/orders/:id
Catalog
  ├─ Products            /app/catalog/products
  ├─ Categories          /app/catalog/categories
  └─ Menus               /app/catalog/menus
        └─ (child, not in menu) Menu Editor    /app/catalog/menus/:id
Inventory                /app/inventory
Settings
  ├─ Business            /app/settings/business
  ├─ Pricing Rules       /app/settings/pricing
  ├─ Staff               /app/settings/staff
  └─ Audit Log           /app/settings/audit
Header: Bill lookup · Notifications bell · Location switcher · Account menu
```

Mobile bottom navigation: **Dashboard · New Order · Orders · Catalog · More** (More holds Inventory, Settings, Account).

### 5.3 Vendor Staff

Items in brackets appear only with the grant shown.

```
New Order                /app/orders/new
Orders                   /app/orders
Catalog
  ├─ Products            /app/catalog/products        (read, availability toggle)
  ├─ [Categories]        needs catalog.edit
  └─ [Menus]             needs catalog.edit
[Inventory]              needs inventory.adjust
[Dashboard]              needs revenue_visible
Header: Bill lookup · Notifications bell · Account menu
```

Mobile bottom navigation: **New Order · Orders · Bill lookup · More**.

### 5.4 Menu rules

1. The server sends the menu for the signed-in role and grants. The UI never decides visibility on its own.
2. A menu item the user cannot use is **hidden**, not greyed out.
3. A group with no visible children disappears. A group with one visible child shows that child directly.
4. The Staff **Catalog** group collapses to a single **Products** item when no other child is granted.
5. A permission change takes effect on the next request, so the menu is rebuilt on each session refresh.

---

## 6. How child pages work

| Child type | Used for | URL behavior | Back and refresh |
|---|---|---|---|
| **Child route** | A full workspace: Order Detail, Menu Editor | Real path (`/orders/:id`, `/catalog/menus/:id`) | Browser back returns to the list with filters and scroll kept |
| **Drawer** | Create and edit forms (product, category, location, rule, staff, return) | Query string: `?new=1` or `?edit=:id` | Refresh reopens the drawer. Back closes it |
| **Tab** | Related views of one entity | `?tab=ledger` and similar | Refresh keeps the tab |
| **Dialog** | Short confirmations and one-step actions (cancel, payment, adjust stock, import, reset password) | No URL | Closes on back. Never holds more than one form |
| **Step** | Wizard and New Order review | `?step=2` | Refresh keeps the step. Draft state is on the server |

Shared behavior:

1. **Parent stays highlighted.** On a child route the parent menu item and its group stay active.
2. **Breadcrumb on child routes only:** `Orders › LOC01-20261009-000123` and `Catalog › Menus › Lunch`.
3. **Permission is checked twice.** The child inherits the parent's visibility, then each action has its own check. A direct URL without permission shows the 403 state.
4. **Unsaved changes** in a drawer or the Menu Editor ask before closing.
5. **Not found:** a child id that does not exist shows the 404 state, never an empty form.
6. **Mobile:** drawers open as full-height sheets, dialogs as bottom sheets, and tabs scroll horizontally.
7. **After an action,** the user returns to where they started: confirm order → Bill tab; cancel → Order Detail refreshed; save drawer → list refreshed with the row highlighted.

---

## 7. Access matrix

| Page | SUPER_ADMIN | VENDOR_OWNER | VENDOR_STAFF |
|---|---|---|---|
| Sign In, Forgot / Reset / Activate, Error | Use | Use | Use |
| Public Menu | View | View | View |
| My Account | Use | Use | Use |
| System Overview | View | No access | No access |
| Owner Account | View / Edit | No access | No access |
| Setup Wizard | No access | Use | No access |
| Dashboard | No access | View | View if `revenue_visible` |
| New Order, Orders, Order Detail | No access | View / Edit | View / Edit, assigned locations |
| Order edit / cancel / return | No access | Yes | Needs `order.edit` / `order.cancel` / `order.return` |
| Mark refund settled | No access | Yes | No |
| Products | No access | View / Edit | View + availability; full edit needs `catalog.edit` |
| Categories, Menus, Menu Editor | No access | View / Edit | Needs `catalog.edit`. No publish |
| Import dialogs | No access | Yes | Needs `catalog.edit` |
| Inventory | No access | View / Edit | Needs `inventory.adjust` |
| Business Settings, Pricing Rules, Staff, Audit Log | No access | View / Edit | No access |
| Restore deleted records | No access | Yes | No |

The Super Admin has no access to any business page or API. Every rule is enforced by the server guard, not only by hiding menu items.

---

## 8. Changes this makes to the other files

| File | Change |
|---|---|
| `SCHEMA.md` | Patched: role enum, permission codes, array caps, audit TTL removed, bootstrap and Owner creation |
| PRD | Re-add a minimal Super Admin role (system admin, no business data); F-01 changes to "Super Admin creates the Owner"; A-11 audit retention becomes "indefinite, minimum 24 months"; OQ-05, OQ-18, OQ-19 closed |
| Technology Stack | Roles to three codes; driver line to Mongoose; collection list to the 12 in `SCHEMA.md` |
| Implementation Plan | P1 bootstrap creates business, location and Super Admin; add the Owner-account endpoints and the two admin pages |
| `Bizly_Page_Architecture_Analysis.md` | Superseded by this file |

These are not applied yet. They are listed so nothing is missed.
