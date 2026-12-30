# Bizly end-to-end guide and verification

Reviewed on 15 December 2026 against commit `02aa4f5`. This guide records the current implementation, how to run it, and which parts were verified. Product scope and acceptance criteria are defined in the [product PRD](../PRD/Bizly_Product_Requirements_Specification_v3.md), [architecture flows](../PRD/Bizly_Architecture_and_E2E_Flow.md#6-end-to-end-flows), and [security design](../PRD/Bizly_Security_Design.md). The [module index](./modules/README.md) maps the detailed requirements and worklists.

## Run the project

Use Node 24 from [the repository preset](../.nvmrc). Install dependencies with `npm ci` in both `backend/` and `frontend/`. For a fresh registry environment, copy each package's `.env.example` to `.env` and fill in the deployment values.

1. Configure the backend with the cluster's `DATABASE_URL`, `DB_NAME=bizly`, `BIZLY_DATABASE_MODE=registry`, `JWT_SECRET`, and `VENDOR_DB_ENCRYPTION_KEY`. Run `npm run db:setup` from `backend/` to initialize the parent and provision the vendors listed in `backend/drizzle/post-install.json`. Use `npm run db:connections:check` to probe already-provisioned vendor databases.
2. Start the API with `npm run dev` from `backend/`. Start `npm run platform:worker` in a separate terminal with its operator database connection, frontend origin, and SMTP configuration. The worker handles provisioning, email and lifecycle jobs. Configure Storage and Realtime separately when those features are in scope.
3. Set `VITE_API_URL` to the backend URL including `/api/v1`, then run `npm run dev` from `frontend/`. A Super Admin signs in at `/platform`. Vendors use `/sign-in` with their organization code, or the organization-specific sign-in link.
4. Use `GET /api/v1/health` to check API and registry reachability. Tenant sessions and trading requests use the vendor database resolved through the parent registry. The parent holds platform records and encrypted vendor credentials. Connection log formatting removes URL passwords and query strings.

See the [database and worker setup](../backend/drizzle/README.md), [backend environment template](../backend/.env.example), and [frontend environment template](../frontend/.env.example).

## Business journey

Super Admin creates a plan and a vendor with initial sites. The worker provisions that vendor's database and sends the Owner activation link. The Owner activates, signs in with the organization code, finishes workspace setup, and adds catalog and staff records. The connected checkout creates a draft, confirms inventory and prices, records Cash, UPI or Card, and completes the order. The bill QR opens the protected bill, and Analytics shows the effect of the completed sale. Bizly records external settlements. Payments are collected outside Bizly.

For device work, an Owner approves a device and publishes a workspace snapshot. Intake records a durable receipt before application, and the device can check the resulting status. Vendor triggers queue receipt inserts and status transitions in the same transaction for the private Broadcast worker. Cash operations use the IndexedDB queue. Connected browser checkout currently submits sales through the online order routes. [Platform routes](../backend/src/controllers/platform.controller.ts) · [Vendor routes](../backend/src/router/index.ts) · [Device queue](../frontend/src/lib/device-db.ts) · [Realtime rollout](modules/REALTIME_PLAN.md)

## PRD flow coverage

| PRD flow | Current implementation and evidence | Remaining acceptance |
| --- | --- | --- |
| **E2E-1 Overall journey** | Platform provisioning, SMTP capture and activation, vendor setup, staff invitation, catalog and connected checkout are implemented. The browser fixture covers setup through a completed Cash sale, protected bill and Analytics. | Complete and verify the device-first branch, offline staff sale and hosted service handoffs. |
| **E2E-2 Sign-in and device setup** | Separate platform and vendor sessions, code-based tenant routing, account recovery and staff activation. API tests cover two vendors, session rotation, device registration and approval, snapshot access and acknowledgement. | Browser restart and offline unlock with an approved device, including revoked and expired grants. |
| **E2E-3 Sale and sync** | Connected checkout uses draft, confirm, payment and complete routes. Local API and database tests cover receipt intake, sequencing, duplicate references, device payment and held or applied outcomes. The worker publishes private receipt and connected order invalidations to the affected location. | Save and print a sale from browser local storage before upload, prove recovery across restart and reconnect, and verify receipt and connected order invalidations on live Supabase Realtime. |
| **E2E-4 Cancel and return** | Online cancellation and return queue Owner notices when a staff member cancels or a manual refund is due. Daily reminders continue until the refund is settled. Database fixtures cover reversals, amount caps, duplicate protection and stock handling. | Browser coverage for paid and unpaid cancellation, partial returns, refund settlement and offline reversal review. |
| **E2E-5 Stock and reconciliation** | Inventory ledger, location balances and exception resolution routes exist. Database scenarios cover two-device shortage, count cutoffs, late movements, reconciliation and low-stock inbox events. | Complete the Owner and Staff browser walkthrough for physical counts, shortages and corrections. |
| **E2E-6 Day close and reports** | The browser has cash open, cash in or out and close actions backed by IndexedDB. Local tests check cash access, blind review and daily projections. Analytics exposes Today, Last 2 Days, Last 7 Days, This Week and This Month. | Browser disconnect, restart and replay for day close, plus verified report totals and access across all periods, time zones and locations. |
| **E2E-7 Suspension and deletion** | Platform tests exercise suspension, device holds, deletion, restore and purge against disposable PostgreSQL, captured SMTP and a storage fixture. The browser fixture covers deletion request and platform review. | Staging worker, live storage cleanup, backup expiry and restore rehearsal. |
| **Adjacent flows** | CSV/XLSX import, per-row results, authenticated bill retrieval and public menu publication or revocation have routes. Local tests cover import and menu publication, and the browser fixture covers CSV results and the bill QR. | Corrected-file retry through the browser, public menu scan after revocation and browser print/export checks. |

See the [workflow integration suite](../backend/src/db/workflow.integration.ts), [platform integration suite](../backend/src/db/platform.integration.ts), and [Playwright scenario](../frontend/tests/super-admin.spec.ts) for exact assertions.

## Run verification

Run the database suites with local PostgreSQL binaries available through `pg_config --bindir` or `PG_BIN`. The scripts create their own disposable loopback clusters and use fixture secrets. The browser flag also starts the frontend, local API and fixture services. Install Playwright Chromium or set `BIZLY_CHROME_EXECUTABLE` to an installed Chrome executable.

```sh
npm --prefix backend run build
npm --prefix backend test
npm --prefix frontend run build
npm --prefix frontend run lint
npm --prefix backend run test:db:workflows
npm --prefix backend run test:platform
BIZLY_PLATFORM_BROWSER=1 npm --prefix backend run test:platform
```

## Verification on 15 December 2026

| Check | Result |
| --- | --- |
| Backend TypeScript and order totals regression | Passed. |
| Database workflows | Passed on disposable PostgreSQL, including two-vendor isolation, ordered receipts and payments, stock and returns, cash review, projections and maintenance. |
| Platform API | Passed on disposable PostgreSQL, with captured SMTP and a local storage fixture. |
| Playwright browser journey | Passed in Chrome. Covers Super Admin and Owner onboarding, import, staff invitation and activation, connected checkout, bill QR, Analytics, and deletion request and review. Uses local fixtures and the Vite development server. |
| Frontend production build | TypeScript passed. Vite failed twice while resolving the `@supabase/postgrest-js` ESM entry. The installed package declared `dist/index.mjs`, and its `dist` directory contained only the CommonJS build and related files. |
| Frontend lint | Failed with two `react-hooks/set-state-in-effect` errors and 17 warnings. The errors are in [carousel.tsx](../frontend/src/components/ui/carousel.tsx) and [use-mobile.ts](../frontend/src/hooks/use-mobile.ts). |

Hosted deployment, live SMTP, live Supabase Storage and Realtime, backup recovery, and offline browser sale recovery were outside this run.
