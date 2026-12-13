# Bizly technology stack

Bizly will run as a React progressive web app backed by a Fastify API and a separate worker process from the same backend codebase. The initial deployment uses one Supabase PostgreSQL cluster with a `bizly` platform database and a separate trading database for each vendor. [PRD architecture](../PRD/Bizly_Architecture_and_E2E_Flow.md) · [Database layout](../backend/drizzle/README.md) · [Schema reference](../SCHEMA.md)

## Backend

| Area | Selection | How it fits Bizly |
| --- | --- | --- |
| Runtime and API | Node.js 24 LTS, TypeScript 6, Fastify 5 | Keep `/api/v1` JSON REST. Use Fastify JSON Schema for request validation and response schemas, with OpenAPI generated from those schemas. [Node.js releases](https://nodejs.org/en/about/previous-releases) · [Fastify validation](https://fastify.dev/docs/latest/Reference/Validation-and-Serialization/) |
| Database access | Drizzle ORM, Postgres.js, Drizzle Kit | Use the parent database for the Super Admin and organization directory. Resolve the authenticated vendor to its dedicated database and runtime login. Bound connection pools across active vendors. Run provisioning and migrations separately with the operator role. [Connection service](../backend/src/db/workflow-connections.ts) · [Backend manifest](../backend/package.json) |
| Identity and authorization | Fastify application auth with bcrypt password hashes and PostgreSQL-backed sessions | Keep platform and vendor access separate. Check the live session, organization status, role and location grants on protected requests. For the browser, use an in-memory short-lived access token and a secure, HttpOnly refresh cookie on the same HTTPS origin. |
| Background work | Node.js worker with durable PostgreSQL receipts and outbox | Accept an upload only after committing its receipt. Apply receipts in device sequence with idempotent retries. Send notifications and run lifecycle jobs through the worker. Keep order, stock, cash and daily reporting writes in the vendor database. [Receipt processor](../backend/src/db/sync-receipts.ts) |
| Real-time updates | Redis Pub/Sub with the `redis` client and `@fastify/websocket` | Publish lightweight order, stock and sync status events after PostgreSQL commits. Authorize each socket for its tenant and locations using a short-lived, single-use ticket issued by the authenticated REST API. Close sockets on revocation. [Redis Pub/Sub](https://redis.io/docs/latest/develop/use-cases/pub-sub/) · [Fastify WebSocket](https://github.com/fastify/fastify-websocket) |
| Email | Nodemailer over SMTP | The worker sends activation, invitation, password reset and notification emails from the PostgreSQL outbox. Keep SMTP credentials server-side and record delivery attempts for retries. [Nodemailer SMTP](https://nodemailer.com/smtp.html) |
| Verification | Existing backend tests and disposable PostgreSQL workflow suite | Exercise authorization, two-vendor isolation, duplicate and out-of-order receipts, and recovery against the actual database engine. [Database workflow suite](../backend/scripts/test-db-workflows.sh) |

## Frontend

| Area | Selection | How it fits Bizly |
| --- | --- | --- |
| App and routes | React 19, TypeScript 6, Vite 8, TanStack Router | Keep file-based routing for Super Admin, Owner, Staff and published QR menu screens. Serve the app and API on the same HTTPS origin. [Frontend manifest](../frontend/package.json) |
| UI and reporting | Tailwind CSS 4, shadcn/ui with Base UI, Lucide, Recharts | Keep the existing component library and chart server-prepared reporting totals. |
| Offline checkout | IndexedDB, a service worker and Cache Storage | Store approved snapshots and the durable queue in IndexedDB. Save the sale, its local stock movement and the queue item in one transaction. Serve the app shell and versioned assets from Cache Storage so an approved device can reopen offline. [Device database](../frontend/src/lib/device-db.ts) |
| API and sync | Existing Fetch client with a foreground sync loop | Upload on startup, reconnect and when the app becomes active. Track **Received** and **Applied** separately and surface review outcomes. Browser Background Sync can supplement the foreground loop where supported. [API client](../frontend/src/lib/api.ts) · [MDN Background Sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API) |
| Live data | Native browser WebSocket over WSS | Refresh authorized data through REST when a live event arrives. Refresh again on reconnect to recover events missed during a disconnect. PostgreSQL remains the source of truth and device checkout can continue offline. |
| QR menus and receipts | `qrcode`, printable receipt view and PDF export | Menu QR opens the vendor's published read-only menu. Receipt QR encodes an opaque lookup link and appears on the printed or exported receipt. Authorized vendor users can retrieve the receipt after sync. The selling device can still print from its local sale offline. [QR library](https://github.com/soldair/node-qrcode) |
| Browser verification | Playwright | Cover setup, approved-device checkout, offline reload, reconnect and two-device reconciliation through the UI. |

## Integration order

1. **Backend.** Connect sign-in, refresh and protected REST routes to the parent registry and verified vendor connections. The Fastify routes still use one configured trading database. Prove cross-vendor access is blocked and revocation and suspension take effect on the next request.
2. **Frontend.** Restore the production build, wire checkout to IndexedDB and add the installable app shell. Verify that a completed local sale and its queued upload survive an offline restart.
3. **Backend and database.** Connect receipt intake and the worker. Verify that retries apply a sale once and that stock, cash and reports reconcile across two devices. Add Redis fan-out and WebSockets, then test tenant isolation and reconnect recovery. Wire Nodemailer to the outbox and test retries against a local SMTP server.
4. **Frontend and backend.** Ship public menu QR and authorized QR receipt lookup. Verify offline printing, receipt access after sync, and menu link revocation.

## Payment scope

Checkout records payments already received as **Cash**, **UPI** or **Card**. Recording the outstanding balance saves the method and marks the order Paid. Gateways, payment QR and online billing are out of scope. Cash drawer records and manual subscription bookkeeping remain accounting records. [PRD scope update](../PRD/Bizly_Product_Requirements_Specification_v3.md)

The [module execution plan](./EXECUTION_PLAN.md) tracks delivery by PRD module. The [database worklist](./modules/DATABASE.md) tracks outstanding reconciliation, retention and recovery work.
