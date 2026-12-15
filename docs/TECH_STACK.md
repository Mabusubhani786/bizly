# Bizly technology stack

Bizly will run as a React progressive web app backed by a Fastify API and a separate worker process from the same backend codebase. The initial deployment uses one Supabase PostgreSQL cluster with a `bizly` platform database and a separate trading database for each vendor. [PRD architecture](../PRD/Bizly_Architecture_and_E2E_Flow.md) · [Database layout](../backend/drizzle/README.md) · [Schema reference](../SCHEMA.md)

## Backend

| Area | Selection | How it fits Bizly |
| --- | --- | --- |
| Runtime and API | Node.js 24 LTS, TypeScript 6, Fastify 5 | Keep `/api/v1` JSON REST. Use Fastify JSON Schema for request validation and response schemas, with OpenAPI generated from those schemas. [Node.js releases](https://nodejs.org/en/about/previous-releases) · [Fastify validation](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) |
| Database access | Drizzle ORM, Postgres.js, Drizzle Kit | Use the parent database for the Super Admin and organization directory. Resolve the authenticated vendor to its dedicated database and runtime login. Bound connection pools across active vendors. Run provisioning and migrations separately with the operator role. [Connection service](../backend/src/db/workflow-connections.ts) · [Backend manifest](../backend/package.json) |
| Identity and authorization | Fastify application auth with bcrypt password hashes and PostgreSQL-backed sessions | Keep platform and vendor access separate. Check the live session, organization status, role and location grants on protected requests. For the browser, use an in-memory short-lived access token and a secure, HttpOnly refresh cookie on the same HTTPS origin. |
| Background work | Node.js worker with durable PostgreSQL receipts and outbox | Accept an upload only after committing its receipt. Apply receipts in device sequence with idempotent retries. Send notifications and run lifecycle jobs through the worker. Keep order, stock, cash and daily reporting writes in the vendor database. [Receipt processor](../backend/src/db/sync-receipts.ts) |
| Real-time updates | Private Supabase Broadcast and a PostgreSQL outbox | Publish receipt invalidations after commit. The token endpoint issues location-scoped access to approved topics. [Token endpoint](../backend/src/controllers/realtime.controller.ts) · [Outbox delivery](../backend/src/db/workflow-delivery.ts) |
| Email | Nodemailer over SMTP | The worker sends activation, invitation, password reset and notification emails from the PostgreSQL outbox. Keep SMTP credentials server-side and record delivery attempts for retries. [Nodemailer SMTP](https://nodemailer.com/smtp.html) |
| Verification | Existing backend tests and disposable PostgreSQL workflow suite | Exercise authorization, two-vendor isolation, duplicate and out-of-order receipts, and recovery against the actual database engine. [Database workflow suite](../backend/scripts/test-db-workflows.sh) |

## Frontend

| Area | Selection | How it fits Bizly |
| --- | --- | --- |
| App and routes | React 19, TypeScript 6, Vite 8, TanStack Router | Keep file-based routing for Super Admin, Owner, Staff and published QR menu screens. Serve the app and API on the same HTTPS origin. [Frontend manifest](../frontend/package.json) |
| UI and reporting | Tailwind CSS 4, shadcn/ui with Base UI, Lucide, Recharts | Keep the existing component library and chart server-prepared reporting totals. |
| Offline checkout | IndexedDB, a service worker and Cache Storage | Store approved snapshots and the durable queue in IndexedDB. Save the sale, its local stock movement and the queue item in one transaction. Serve the app shell and versioned assets from Cache Storage so an approved device can reopen offline. [Device database](../frontend/src/lib/device-db.ts) |
| API and sync | Existing Fetch client with a foreground sync loop | Upload on startup, reconnect and when the app becomes active. Track **Received** and **Applied** separately and surface review outcomes. Browser Background Sync can supplement the foreground loop where supported. [API client](../frontend/src/lib/api.ts) · [MDN Background Sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API) |
| Live data | Supabase JavaScript client with private channels | Refetch authorized REST data after receipt invalidation and reconnect. [Receipt subscription](../frontend/src/hooks/use-receipt-realtime.ts) |
| QR menus and receipts | `qrcode`, printable receipt view and PDF export | Menu QR opens the vendor's published read-only menu. Receipt QR encodes an opaque lookup link and appears on the printed or exported receipt. Authorized vendor users can retrieve the receipt after sync. The selling device can still print from its local sale offline. [QR library](https://github.com/soldair/node-qrcode) |
| Browser verification | Playwright | Cover setup, approved-device checkout, offline reload, reconnect and two-device reconciliation through the UI. |

## Integration order

Use the [E2E guide](./E2E_REVIEW.md) for the current implementation and verification. The remaining integration work includes the production build, device-first browser checkout and restart recovery, and hosted Realtime and worker verification.

## Payment scope

Checkout records payments already received as **Cash**, **UPI** or **Card**. Recording the outstanding balance saves the method and marks the order Paid. Gateways, payment QR and online billing are out of scope. Cash drawer records and manual subscription bookkeeping remain accounting records. [PRD scope update](../PRD/Bizly_Product_Requirements_Specification_v3.md)

The [module execution plan](./EXECUTION_PLAN.md) tracks delivery by PRD module. The [database worklist](./modules/DATABASE.md) tracks outstanding reconciliation, retention and recovery work.
