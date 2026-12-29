# Bizly multi-vendor platform

Bizly is a mobile-first point-of-sale and operations platform for independent food vendors. Each vendor operates its own workspace and can manage multiple locations. Operators take dine-in and takeaway orders, manage inventory and cash, and record payments customers made externally by Cash, UPI, or Card.

This overview describes the current working tree. For the three account roles, visitor access, route inventory, and screen layouts, see [Multi-vendor roles and pages](MULTI_VENDOR_ROLES_AND_PAGES.md).

## How vendors are separated

| Layer | Responsibility |
| --- | --- |
| Parent platform | The `bizly` database holds platform accounts, the vendor registry, plans and subscriptions, provisioning jobs, and lifecycle records. The Super Admin manages onboarding and sees aggregate operational figures. |
| Vendor workspaces | Each provisioned vendor has a dedicated PostgreSQL trading database containing its users, locations, catalog, orders, stock, cash sessions, devices, and audit history. |
| Request routing | The organization code in the vendor sign-in link resolves to a vendor through the registry. Subsequent requests use the authenticated vendor identity. The API applies account, role, and location rules to the requested operation. |
| Background worker | Provisions vendor databases, sends account links and queued email, runs lifecycle jobs, and delivers configured Realtime updates. |

[Database provisioning](../backend/drizzle/README.md) · [Organization routing](../backend/src/router/organization-routing.ts) · [Platform worker](../backend/src/db/platform-worker.ts)

## Implemented features

### Platform administration and workspace setup

| Feature | What works today |
| --- | --- |
| Platform overview | Super Admin can review API and worker health, vendor and plan counts, job status, aggregate order trends, and sync indicators. The overview also charts vendors by business type. |
| Vendor provisioning | Super Admin creates a vendor under a plan and enters the Owner and initial site details. The worker provisions the trading database and sends an activation link. The Owner sets a password and completes the workspace setup. |
| Plans, billing, and lifecycle | Super Admin manages subscription plans, records subscription payments, changes vendor plans, retries provisioning or activation delivery, and suspends or resumes vendors. Owner deletion requests go to platform review. The lifecycle supports scheduled deletion, eligible restore, and worker-driven purge. |
| Sign-in and account recovery | Platform and vendor sessions are separate. Platform sign-in supports login throttling and passkey enrollment, recovery, and sign-in. Vendor users enter through their organization-specific link. The account flow handles Owner activation, Staff invitations, password reset, and password changes. |
| Business profile, staff, and sites | Owners manage the workspace profile and images, locations, Staff invitations, location assignments, action permissions, discount limits, and revenue visibility. |

### Catalog, checkout, and inventory

| Feature | What works today |
| --- | --- |
| Products and categories | Owners maintain categories and sellable products with prices, SKUs, sizes or variants, availability, tax settings, and stock tracking. Staff with the catalog permission can change product availability. |
| Menus and pricing | Owners configure menu items, optional menu prices, checkout schedules, and rules for discounts, taxes, and charges. They can publish or revoke a menu snapshot shared by link or QR code. Public menu search covers the full snapshot before pagination. New snapshots include any category labels available when published. |
| Catalog import | Owners can preview and import categories, products, menus, pricing rules, and inventory from CSV, XLS, XLSX, or JSON files up to 512 KB. Batch history includes per-row results. |
| Connected checkout and bills | Orders shows today’s volume, orders awaiting completion, completed orders, and cancellations. Operators use the searchable checkout catalog and cart to create a dine-in or takeaway draft, preview totals, confirm the sale, record payment, and complete the order. Confirmation stores the priced order and updates tracked stock. Authorized vendor users can open the protected bill or its QR link and use browser printing or PDF saving. |
| Order corrections | Eligible unpaid confirmed orders can be revised. Authorized users can cancel orders or record returns and restock where applicable. Owners record refund settlement after the external refund. |
| Inventory and reconciliation | Inventory shows stock balances by location and a connected-order ledger. The balances view charts stock health and replenishment needs for the current results page. Authorized users can record stock adjustments. Owners can review reconciliation exceptions and retry eligible held uploads. |

### Offline operations, reporting, and history

| Feature | What works today |
| --- | --- |
| Device preparation | Browser registration starts in Cash sessions. An Owner approves the device and publishes a workspace snapshot. A prepared browser can unlock Offline sales with its device PIN. |
| Offline sales and sync | The browser can save sales and bills locally, record payments and permitted stock changes or same-device returns, and print a local bill. IndexedDB retains pending events. On reconnect, the assigned operator can sync with a valid session. The API applies receipts in device order, handles duplicate references, and holds eligible conflicts for review. |
| Cash sessions | Eligible operators open a drawer, record cash in or out, and submit a close count. The device queue retains pending cash events. Owners can review cash sessions and reconciliation details. |
| Dashboard and analytics | Trading overview groups period, location, and chart metric selectors with prior-period comparison and CSV export. The metric cards precede sales and order volume trends, the dine-in and takeaway mix, the order activity heatmap, order statuses, payment methods, and sales by location. With no orders in either period, the trend shows zero in the vendor’s currency for paid sales and the order mix shows an empty ring. Staff with revenue access see the sales report. Other Staff see scoped shift and order counts. Analytics also shows top products by net quantity. Sales by staff is restricted to Owners. |
| Notifications and audit | Users can mark their own inbox notices as read. The worker delivers queued email. Owners can filter audit history by date, actor, and event type. |

## Technology and integrations in use

| Technology | Current use |
| --- | --- |
| React, Vite, TanStack Router, shadcn, Tailwind CSS, and ECharts | Platform, vendor, and public screens share the Bizly UI reference’s Atelier Palatial v20 layout dimensions, spacious panels, 10/12/14 px Manrope and Playfair Display type scale, theme palettes, and SVG glyphs. The browser uses IndexedDB and a production service worker for Offline sales. |
| Node.js, Fastify, Drizzle, and PostgreSQL | REST API, data access, migrations, and separate parent and vendor databases. |
| Supabase | Optional Storage for vendor images and private Realtime updates for receipt and connected-order changes. Supabase PostgreSQL is supported for hosted database connections. |
| Nodemailer | SMTP delivery through the platform worker, including activation, invitation, password reset, and lifecycle mail. |

[Frontend entry](../frontend/src/main.tsx) · [API routes](../backend/src/router/index.ts) · [Backend environment settings](../backend/.env.example)

## Local verification

Both builds, platform API integration, and all five Chrome tests passed in the chart verification run. Chrome exercised Dashboard and Analytics before the first order and after trading activity, including the Analytics column chart at desktop and mobile widths. Earlier checks covered backend regressions, PostgreSQL workflows, record and public menu search, and role-aware page search. At `48af38e`, the production service worker opened Offline sales in a fresh Chrome tab with the network disconnected.

The complete offline sale journey from browser restart through reconnect and database upload, physical-device printing, and hosted Supabase and SMTP still require acceptance checks. [Run and test commands](../README.md#build-and-verify)
