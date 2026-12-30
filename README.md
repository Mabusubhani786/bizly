# Bizly

Bizly is a browser-based point-of-sale and operations web application for food vendors, from a single stall to a multi-location business. Owners manage staff, menus, pricing, inventory, and reporting. Staff take dine-in and takeaway orders and run cash drawers. Customers pay outside Bizly. Staff record Cash, UPI, or Card in the order.

## Run locally

Use Node.js 24 from [`.nvmrc`](.nvmrc), npm, and a PostgreSQL cluster. Registry mode uses a PostgreSQL login that can create databases and roles during setup and vendor provisioning. Use a fresh local cluster or a development Supabase project. Run these commands from the repository root.

```sh
nvm use                     # Run nvm install first if Node 24 is missing
npm --prefix backend ci
npm --prefix frontend ci
cp -n backend/.env.example backend/.env
cp -n frontend/.env.example frontend/.env
```

### 1. Configure and initialize the database

| File | Settings |
| --- | --- |
| [`backend/.env`](backend/.env.example) | Set `DATABASE_URL` to your PostgreSQL cluster connection, `DB_NAME=bizly`, and `BIZLY_DATABASE_MODE=registry`. Set `JWT_SECRET` and `VENDOR_DB_ENCRYPTION_KEY` using separate values from `openssl rand -hex 32`. Set `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` to bootstrap a platform account. |
| [`frontend/.env`](frontend/.env.example) | Set `VITE_API_URL=http://localhost:4000/api/v1`. If you change either service's URL, update the frontend API URL and the backend's `CORS_ORIGINS` as needed. |
| Worker settings in `backend/.env` | Set `PLATFORM_FRONTEND_ORIGIN` to the frontend URL, plus `PLATFORM_SMTP_URL` and `PLATFORM_SMTP_FROM` for activation and invitation mail. Set `PLATFORM_WORKER_DATABASE_URL` if the worker uses a separate operator connection. |

```sh
npm --prefix backend run db:setup
```

`db:setup` initializes the `bizly` parent and provisions the vendors listed in `backend/drizzle/post-install.json`. For pre-activated sample vendors on loopback PostgreSQL, run `npm --prefix backend run db:setup -- --local-demo`. Use `npm --prefix backend run db:list` to find the organization codes. See the [database guide](backend/drizzle/README.md#parent-and-vendor-provisioning) for migrations, child provisioning, and maintenance.

### 2. Start the services

Run each command in a separate terminal from the repository root.

| Service | Command | Check |
| --- | --- | --- |
| API | `npm --prefix backend run dev` | [Health endpoint](http://localhost:4000/api/v1/health) and [Swagger UI](http://localhost:4000/docs) |
| Platform worker | `npm --prefix backend run platform:worker` | Worker activity appears in Platform → Overview. The worker handles vendor provisioning, queued email, and lifecycle jobs. |
| Web app | `npm --prefix frontend run dev` | [Platform sign-in](http://localhost:5173/platform) or `http://localhost:5173/<customer_code>/sign-in` for an Owner or Staff member. Use the organization's code as the path segment. |

From a fresh parent database, sign in at `/platform`, create a plan and vendor, then follow the Owner activation link sent by the worker. Use an SMTP capture service in development to read that email. The [end-to-end guide](docs/E2E_REVIEW.md) has the longer walkthrough.

## How Bizly works

| Workflow | Steps |
| --- | --- |
| Vendor onboarding | Super Admin creates a subscription plan and vendor with initial sites. The worker provisions the vendor database and sends the activation link. The Owner sets a password and finishes workspace setup. |
| Catalog and staff | The Owner creates products and categories, builds menus, sets discounts, taxes and charges, and invites staff with location assignments and permissions. Catalog import supports a preview and per-row results. Published menu links and QR codes open `/public-menu/<token>`. |
| Connected sale | Staff create a draft for a location, confirm the order to apply server-calculated totals and tracked stock movements, record payment, and complete the sale. Authorized vendor users can open the bill at `/bill/<code>` and print or save it as a PDF. |
| Offline device | Register the browser from Cash sessions, have the Owner approve it and publish a snapshot, then prepare the browser and set an offline PIN. At `/offline-device`, operators can unlock the workspace and record sales locally. IndexedDB holds the pending records. With connectivity and a matching signed-in vendor session, the device uploads them and reports held items for review. |
| Daily operations | Staff open and close cash sessions and record cash movements. Authorized users handle cancellations and returns. Owners settle refunds, review inventory and sync exceptions, and check sales in Analytics. |
| Platform operations | Super Admin manages plans, records subscription payments, and handles vendor suspension and deletion. A vendor scheduled for deletion can be restored during the 30-day retention window. The parent database tracks lifecycle events and queued work. |

The offline navigation service worker is generated by the production build. To try an offline reload locally, run `npm --prefix frontend run build` and `npm --prefix frontend run preview -- --port 5173 --strictPort` after stopping the frontend development server. Prepare the browser while connected before testing offline mode.

## Architecture and code map

The Vite/React 19 frontend uses TanStack Router, Tailwind CSS, and shadcn/ui. The TypeScript API uses Fastify and Drizzle with PostgreSQL. Hosted environments can enable Supabase Storage for images and private Supabase Realtime events for receipt updates.

```mermaid
flowchart LR
    UI["React workspaces"] --> API["Fastify REST API /api/v1"]
    UI <--> Device["IndexedDB snapshot and queue"]
    API --> Parent[("Parent database: bizly")]
    API --> Vendor[("Dedicated database per vendor")]
    Worker["Platform worker"] --> Parent
    Worker --> Vendor
    Worker --> Mail["SMTP delivery"]
```

The parent database holds platform accounts, the vendor registry, plans, subscriptions, and lifecycle jobs. Each vendor database holds its own users, locations, catalog, orders, inventory, cash sessions, and audit history. Vendor sign-in resolves the organization code through the registry. Subsequent requests use the authenticated organization and apply role, permission, and location checks. Platform sessions are separate and require a passkey when `PLATFORM_WEBAUTHN_ORIGIN` is configured.

| Where | What to look for |
| --- | --- |
| [`frontend/src/routes/`](frontend/src/routes) and [`frontend/src/config/`](frontend/src/config) | Platform and vendor layouts, sign-in and public routes, menus, and workspace definitions. |
| [`frontend/src/components/pages/`](frontend/src/components/pages) and [`frontend/src/lib/`](frontend/src/lib) | Checkout, cash, imports, and device flows, plus the API client, sessions, and IndexedDB queue. |
| [`backend/index.ts`](backend/index.ts) and [`backend/src/router/`](backend/src/router) | API startup, CORS, REST endpoints, organization routing, and access checks. |
| [`backend/src/controllers/`](backend/src/controllers) and [`backend/src/helper/`](backend/src/helper) | HTTP handlers, order lifecycle and totals, and shared business rules. |
| [`backend/src/db/`](backend/src/db) | Provisioning, the platform worker, receipt sync, reconciliation, and integration fixtures. |
| [`backend/drizzle/`](backend/drizzle) and [`SCHEMA.md`](SCHEMA.md) | Parent and vendor schemas, migrations, and database reference. |

## Build and verify

Run from the repository root.

```sh
npm --prefix backend run build
npm --prefix backend test
npm --prefix frontend run build
npm --prefix frontend run lint
```

`npm --prefix backend start` starts the API without watch mode. The frontend build writes deployable files to `frontend/dist/`.

The integration suites create disposable loopback PostgreSQL clusters. They need PostgreSQL server binaries on the path returned by `pg_config --bindir`, or set `PG_BIN` to the binary directory. The browser run also requires Playwright Chromium or an installed Chrome executable supplied through `BIZLY_CHROME_EXECUTABLE`.

```sh
npm --prefix backend run test:db:workflows
npm --prefix backend run test:platform
BIZLY_PLATFORM_BROWSER=1 npm --prefix backend run test:platform
```

## More documentation

- [Page and access inventory](docs/PAGES.md)
- [Database setup, provisioning, and maintenance](backend/drizzle/README.md)
- [Supabase Realtime setup and rollout](docs/modules/REALTIME_PLAN.md)
- [End-to-end walkthrough and verification history](docs/E2E_REVIEW.md)
- [Product requirements](PRD/Bizly_Product_Requirements_Specification_v3.md), [architecture flows](PRD/Bizly_Architecture_and_E2E_Flow.md), and [module worklists](docs/modules/README.md)

> **Working name.** Trademark and domain availability for “Bizly” are open. See OQ-01 in the product requirements.
