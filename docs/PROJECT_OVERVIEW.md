# Bizly project overview

Bizly is a mobile-first point-of-sale and operations app for independent food vendors. Owners and staff can take dine-in and takeaway orders, record payments, manage stock and review sales across one or more locations. Cash, UPI and card payments happen outside Bizly. Staff record the payment method in the order.

See the [page inventory](./PAGES.md) for routes, page purposes and access.

## Who uses Bizly

| User | What they do |
| --- | --- |
| Super Admin | Manage subscription plans, provision vendor accounts, review platform health and manage the vendor account lifecycle. |
| Vendor Owner | Set up the business and its locations, manage staff, configure the catalog and pricing, and oversee stock, sales, devices and reconciliation. |
| Vendor Staff | Take and manage orders, record payments and perform cash operations. Assigned locations and permissions govern access to additional actions and data. |
| Customer | Open a published menu from a link or QR code to browse items and prices. |

## Core workflows

| Workflow | How it works |
| --- | --- |
| Vendor onboarding | A Super Admin creates a plan and a vendor account. The worker provisions the vendor database and queues activation email delivery. The Owner follows the activation link, signs in and completes setup in Settings. |
| Catalog setup | The vendor creates categories and products, builds menus and configures pricing rules. Owners can import catalog data and publish a menu link or QR code for customers. |
| Counter sale | Staff open Orders, create a draft with products and a location, confirm the order, record the external payment and complete the sale. The protected bill can be printed or saved as a PDF. |
| Stock and corrections | Inventory shows stock balances and ledger movements. Authorized users can cancel orders or record returns. Owners review reconciliation exceptions and record refund settlement. |
| Cash and reporting | Staff use Cash sessions to open a drawer, record movements and close it. Owners review sessions and use Analytics to see sales and refunds by period and location. |

## System architecture

| Component | Responsibility |
| --- | --- |
| [Frontend](../frontend/package.json) | React, TypeScript and Vite, with TanStack Router, Tailwind CSS and shadcn/ui. The browser provides separate platform and vendor workspaces and stores the device queue in IndexedDB. |
| [API](../backend/src/router/index.ts) | Fastify REST endpoints under `/api/v1`. The server handles authentication, role and location checks, and business operations such as order confirmation. |
| [Database](../backend/drizzle/README.md) | PostgreSQL and Drizzle. In registry mode, the parent database holds platform records and the vendor directory. Each vendor has a dedicated trading database. |
| [Platform worker](../backend/src/db/platform-worker.ts) | Runs vendor provisioning and account lifecycle jobs, delivers queued email and handles work queued for background processing. |

## Repository map

| Location | What to look for |
| --- | --- |
| [frontend/src/routes](../frontend/src/routes) | Route layouts, authentication, dashboards, settings and public pages. |
| [frontend/src/config](../frontend/src/config) | Navigation, page access rules and workspace record definitions. |
| [frontend/src/components/pages](../frontend/src/components/pages) | Shared workspace layouts and workflows for orders, cash, imports and media. |
| [backend/src/controllers](../backend/src/controllers) | HTTP handlers for platform and vendor operations. |
| [backend/src/db](../backend/src/db) | Persistence, vendor provisioning, receipts, cash, synchronization and integration tests. |
| [PRD](../PRD) | Product requirements, architecture flows and security design. |

## Run and verify

Use Node 24 and install dependencies with `npm ci` in both `backend/` and `frontend/`. The [end-to-end guide](./E2E_REVIEW.md#run-the-project) covers PostgreSQL setup, the API, the worker and the frontend. Super Admins enter at `/platform`. Vendor users sign in at `/<customer_code>/sign-in` using the link their vendor provides.

The connected checkout submits orders through the online API. The browser has an IndexedDB queue for cash operations, and the backend supports device receipt intake and reconciliation. The [E2E verification record](./E2E_REVIEW.md#prd-flow-coverage) tracks remaining acceptance work for offline browser sales and hosted integrations.
