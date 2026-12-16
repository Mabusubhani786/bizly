# Bizly pages, menus, and data

Use this inventory to find a page by role, see where it sits in the sidebar or tab row, and identify the records it displays or changes. Navigation comes from the [vendor menu](../frontend/src/config/vendor-pages.json), [platform menu](../frontend/src/config/parent-pages.json), and [route tree](../frontend/src/routeTree.gen.ts). Record names refer to the [parent schema](../backend/drizzle/parent/schema.ts), [vendor schema](../backend/drizzle/schema.ts), and [vendor workflow schema](../backend/drizzle/workflow-schema.ts).

The `bizly` parent database holds platform accounts, the vendor directory, plans, and provisioning and lifecycle records. Each vendor database holds its own users, catalog, trading records, and operational history.

## Role-based navigation

| Role | Sidebar in display order |
| --- | --- |
| Super Admin (`SUPER_ADMIN`) | **Platform** opens Overview. The platform sidebar footer links to the public Color palette reference and provides Sign out. |
| Vendor Owner (`VENDOR_OWNER`) | Dashboard → Orders → Catalog → Operations → Analytics → Notifications → Management → Settings. The account menu includes Change password, Settings, and Log out. |
| Vendor Staff (`VENDOR_STAFF`) | Dashboard → Orders → Catalog → Operations → Analytics if revenue access is enabled → Notifications → Management. The account menu includes Change password and Log out. |

A vendor sidebar group opens its first accessible page. The group’s child pages appear as tabs in the page content. Staff access to an individual action depends on the permission and location rules in the [tenant access guard](../backend/src/router/tenant-access.ts).

| Sidebar menu | Page tabs in display order | Staff access |
| --- | --- | --- |
| Platform | Overview → Vendors → Plans | Super Admin only |
| Catalog | Products → Categories → Menus → Pricing rules | Products, Categories, and Menus. The group opens Products. |
| Operations | Inventory → Cash sessions → Reconciliation → Catalog import | Cash sessions plus Inventory with `inventory.adjust`. The group opens Inventory if granted, otherwise Cash sessions. |
| Management | Staff → Locations → Devices → Audit log | Locations only. The group opens Locations. |
| Settings | Workspace → Color palette | Vendor Owner only |

Dashboard, Orders, Analytics, and Notifications are standalone pages. Inventory uses a view selector for Stock balances and Connected order ledger. Catalog import uses a stepper. The Business profile form uses Logo URL and Upload image tabs inside the Sheet.

## Super Admin pages

| Page | Route | Page structure and actions | Records displayed or maintained |
| --- | --- | --- | --- |
| Overview | `/platform/overview` | Platform tabs, service health cards, vendor and plan counts, background jobs, and trading totals. Refresh reloads the summary. | API uptime, error rate, p95 latency, worker availability, vendor counts by status and plan, job counts, orders across active vendors, and sync records awaiting review. The page reads aggregate data. |
| Vendors | `/platform/vendors` | Search and filter by business type, status, or plan. The paginated directory opens Create vendor and Vendor details Sheets. Details support profile and image management, plan changes, payment recording, activation delivery, provisioning retry, suspend, resume, schedule deletion, and restore when eligible. | Parent vendor record and customer code, owner contact details, registered sites, country, timezone, currency, business profile and images, assigned plan, activation, provisioning jobs, subscription payments, and lifecycle history. |
| Plans | `/platform/plans` | Paginated plan cards with Create, View, and Edit Sheets. | Plan code and name, staff and location limits, price and currency, monthly or yearly billing period, and availability for assignment. |

## Vendor workspace pages

### Standalone pages

| Page | Route | Access | Page structure, actions, and data |
| --- | --- | --- | --- |
| Dashboard | `/dashboard` | Owner and Staff | Shows recent orders and Owner shortcuts or Staff shift tools. The sales overview, order mix, and period, location, or currency filters follow Analytics access. Reads orders and computed sales metrics. |
| Orders | `/workspace/orders` | Owner and Staff | Search and filter by status. Sheets handle draft creation and edits, details, payment, cancellation, and returns. Records contain order number, site, order type, customer details, items, totals, payment status and method, and returns. Cash, UPI, and Card record externally collected payments. Owners can settle refunds. Staff edits, cancellations, and returns require the corresponding grants. |
| Analytics | `/workspace/analytics` | Owner and Staff with revenue access | Select a period and location. Shows computed order counts, dine-in and takeaway counts, gross and paid sales, discounts, taxes, charges, refunds, and device sync freshness. |
| Notifications | `/workspace/notifications` | Owner and Staff | Search a paginated accordion of the signed-in user's notices. Each entry shows the message, received time, and read state. Mark one or all as read updates the read timestamp and shows a toast. |

### Catalog tabs

| Tab | Route | Access | Page structure, actions, and data |
| --- | --- | --- | --- |
| Products | `/workspace/products` | Owner and Staff | Search and paginate products. Owner Sheets maintain name, description, SKU, size or variant, stock unit, units per sale, price, category links, availability, tax, inventory tracking, opening stock, and low-stock threshold. The list displays on-hand stock from balances. Staff with `catalog.edit` can change availability. |
| Categories | `/workspace/categories` | Owner and Staff | Search and paginate categories. Owners maintain name, description, display order, and active state. |
| Menus | `/workspace/menus` | Owner and Staff | Search and paginate menus. Owners maintain name, description, active state, and ordered product references. Publishing creates a customer-facing menu snapshot with a link and QR code. Owners can revoke it. |
| Pricing rules | `/workspace/pricing` | Owner | Search and paginate rules. Owners maintain discounts, taxes, and charges, with fixed amounts or percentage rates, active state, automatic application, and inclusive or taxable options. |

### Operations tabs

| Tab | Route | Access | Page structure, actions, and data |
| --- | --- | --- | --- |
| Inventory | `/workspace/inventory` | Owner and Staff with `inventory.adjust` | Stock balances shows product, SKU, location, on-hand quantity, and last update from `stock_balance`. Connected order ledger shows quantity changes, balances, reasons, and times from `stock_ledger`. Import counts update balances and their movement history, so a balance can exist with an empty connected-order ledger. |
| Cash sessions | `/workspace/cash` | Owner and Staff | Shows device setup and cash session history. Eligible users can open or close a drawer and record cash in or out. Stores drawer references, location, opening float, cash movements, counted close, and notes. Owners can review session details. The cash workflow uses a browser device binding and an IndexedDB queue for pending events. |
| Reconciliation | `/workspace/reconciliation` | Owner | Search and open stock, cash, and device sync exceptions. Shows exception type, report time, resolution, and resolution time. Eligible cases can be marked reviewed. |
| Catalog import | `/workspace/imports` | Owner | Upload CSV, XLS, XLSX, or JSON up to 512 KB. Steps run in order through Categories, Products, Menus, Pricing rules, and Inventory. Preview validation before committing catalog records or location-specific stock counts. Search batch history and download per-row reports. Stores batch metadata, status, and row results. |

### Management tabs

| Tab | Route | Access | Page structure, actions, and data |
| --- | --- | --- | --- |
| Staff | `/workspace/staff` | Owner | Search staff and open management Sheets. The vendor user record holds identity, invitation or account status, assigned locations, grants, discount limits, and revenue visibility. |
| Locations | `/workspace/locations` | Owner and Staff | Paginated list of sites with name, code, address, default flag, and active state. Owners create and edit locations. Staff see their assigned sites. |
| Devices | `/workspace/devices` | Owner | Search registered devices and review status, ready date, and last sync. Eligible actions include approval, snapshot publication, suspension, and retirement. Device records and snapshots live in the vendor database. Browser registration and preparation start from Cash sessions. |
| Audit log | `/workspace/audit` | Owner | Search recorded business actions. Entries show the action, affected record, actor, and timestamp. |

### Settings tabs

| Tab | Route | Access | Page structure, actions, and data |
| --- | --- | --- | --- |
| Workspace | `/settings` | Owner | Sheets cover starter setup, Business profile, Manage images, Held uploads, and Request account deletion. Maintains business type, description, logo and other image references, and setup status. Held uploads lists qualifying sync receipts and supports retry. Deletion submits a request for platform review. |
| Color palette | `/settings/color-palette` | Owner | Shows the Bizly theme reference inside Settings. Theme colors come from the app's styles. |

Searchable record pages reset to the first page when filters change. Lists use API pagination where the response includes page totals. View, create, and edit Sheets stay on the current page route.

## Account access and pages outside the menus

| Page or state | Route | Access | Page structure and data |
| --- | --- | --- | --- |
| Vendor sign-in | `/<customer_code>/sign-in` | Vendor Owner and Staff | Verifies the customer code, loads vendor branding when available, and authenticates into that vendor workspace. The browser keeps the active vendor session in session storage. |
| Platform sign-in | `/platform` | Super Admin | Authenticates a platform account and opens Overview. The browser keeps the platform session separately in session storage. |
| Vendor activation | `/activate` | Invited Vendor Owner | Accepts an activation token and sets the initial account password. |
| Account password | `/account-password` | Vendor Owner and Staff | Requests a reset email, accepts a staff invitation, resets a password from a valid link, or changes the signed-in user's password. |
| Sign-up | `/sign-up` | Visitor | Placeholder registration form. Vendor onboarding uses provisioning and invitation links. |
| Email verification | `/validate` | Visitor | Placeholder verification-code form. Verify and resend are unwired. |
| Published menu | `/public-menu/<token>` | Anyone with a valid link | Reads a published snapshot of menu name, description, items, images, prices, and currency. Items paginate. |
| Bill | `/bill/<code>` | Authorized vendor users | Opens from Orders or a bill QR code. Shows the sale, site, line items, totals, and payment details. The browser provides printing and saving as PDF. |
| Color palette reference | `/color-palette` | Visitor | Public reference for Bizly theme colors. The Platform footer links here with `?from=platform`. |
| About | `/about` | Vendor Owner and Staff | Product information placeholder hidden from the sidebar. |
| Workspace entry | `/` and `/home` | Vendor Owner and Staff | Redirects to Dashboard after vendor workspace access checks. |
| Page not found | Unmatched path, including `/sign-in` | Anyone | Shows a missing-page message. The bare sign-in path explains that an organization-specific link is required. |

The vendor route guard sends accounts with a required password change to Account password. Owners with incomplete workspace setup are directed to Settings when opening Dashboard. Restricted workspace pages redirect to Dashboard.

See the [project overview](./PROJECT_OVERVIEW.md) for the workflows that connect these pages.
