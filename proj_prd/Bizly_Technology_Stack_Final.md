# Bizly — Technology Stack & Architecture Specification

## 1. Document Overview

| Item | Decision |
|---|---|
| Product | **Bizly** |
| Product Type | Multi-tenant B2B SaaS |
| Platform | Mobile-first responsive web application |
| Connectivity | **Online-only** |
| Backend | **Node.js + Fastify + TypeScript** |
| Database | **MongoDB Atlas** |
| Frontend | **React + TypeScript + Vite** |
| UI System | **shadcn/ui** |
| UI Enhancement | **Aceternity UI + React Bits + Bklit UI** |
| Icons | **Lucide Icons** |
| Authentication | Username/email + password |
| Vendor Provisioning | Super Admin creates vendor and provides initial password |
| Payment Processing | None; payments are recorded manually |
| Billing | Browser-based bill with **barcode**; no printer in current scope |
| Currency | **Multi-currency** |
| Architecture | Modular monolith |
| Priority | **High performance, low latency, fast response, smooth UI, minimal loading** |

This technology stack is derived from the Bizly E2E PRD and is optimized around the counter/order-entry workflow, where response speed and reliability directly affect daily business operations. fileciteturn1file0L5-L9

---

# 2. Business-Driven Technology Decisions

## 2.1 Backend

**Decision: Node.js + Fastify + TypeScript**

Fastify is selected instead of a heavier backend framework because Bizly requires fast order operations, low API overhead, predictable request processing, and horizontal scalability.

### Backend principles

- TypeScript only.
- Strict TypeScript configuration.
- No JavaScript backend source files.
- REST API.
- Schema-driven request/response validation.
- Server-side authorization on every protected request.
- Tenant scope enforced at repository/data-access level.
- Business logic kept independent from HTTP routes.
- No unnecessary microservices.
- No unnecessary network hops.
- Atomic order confirmation.
- Idempotent transaction endpoints.
- Async processing only for non-critical work.

### Backend package stack

| Concern | Technology |
|---|---|
| Runtime | Node.js Active LTS |
| Framework | Fastify |
| Language | TypeScript |
| API | REST + JSON |
| API Documentation | `@fastify/swagger` + OpenAPI |
| Validation | Zod → **Fastify JSON Schema** *(revised — see §38)* |
| Fastify Validation Adapter | `fastify-type-provider-zod` *(not required — native schema validation)* |
| Serialization | Fastify schemas / `fast-json-stringify` |
| Database Driver | Mongoose *(revised — see §38)* |
| Authentication Session | Secure HTTP-only cookie session |
| Password Hashing | `@node-rs/argon2` → **bcryptjs** *(revised — see §38)* |
| Authorization | Fastify `preHandler` guards |
| Rate Limiting | `@fastify/rate-limit` |
| Security Headers | `@fastify/helmet` |
| CSRF | `@fastify/csrf-protection` |
| Compression | `@fastify/compress` |
| Backpressure | `@fastify/under-pressure` |
| Logging | Pino / Fastify logger |
| Environment Validation | Zod *(deferred — env parsing is not yet needed)* |
| Background Jobs | MongoDB-backed scheduler |
| File Storage | Amazon S3 |
| Multipart Upload | `@fastify/multipart` *(added — see §38)* |
| Spreadsheet Parsing | `exceljs` — CSV + XLSX *(added — see §38)* |
| QR + Barcode Rendering | `bwip-js` — server-side PNG |
| Email | Amazon SES |
| Error Monitoring | Sentry |
| Testing | Vitest + Fastify `inject` |
| API Integration Testing | Supertest-compatible Fastify injection approach |
| Code Quality | ESLint + Prettier |
| Dependency Analysis | dependency-cruiser |

---

# 3. Frontend Technology Stack

## 3.1 Core

| Concern | Technology | Reason |
|---|---|---|
| Framework | React | Mature ecosystem and component model |
| Language | TypeScript | Shared types and safer development |
| Build | Vite | Fast development and optimized production builds |
| Styling | Tailwind CSS | Low runtime overhead |
| Routing | React Router | Lazy route loading and role-based routing |
| Server State | TanStack Query | Cache, prefetch, background refresh |
| Local State | Zustand | Lightweight cart/draft state |
| Forms | React Hook Form | Fast uncontrolled forms |
| Validation | Zod | Shared frontend/backend schemas |
| Tables | TanStack Table | Efficient data tables |
| Virtualization | TanStack Virtual | Large-list performance |
| Dates | date-fns + timezone support | Vendor timezone correctness |
| Icons | Lucide React | Consistent, tree-shakable icons |

---

# 4. UI Component Stack

Bizly will use the requested UI ecosystem with strict responsibilities.

## 4.1 shadcn/ui — Primary UI System

**shadcn/ui is the core functional design system.**

Use it for:

- Buttons
- Inputs
- Selects
- Dropdowns
- Dialogs
- Sheets
- Tabs
- Forms
- Tables
- Command menus
- Toasts
- Alerts
- Cards
- Navigation
- Filters
- Pagination
- Mobile interaction patterns

All core operational screens should be built primarily with shadcn/ui.

---

## 4.2 Aceternity UI — Premium Enhancement Layer

Use Aceternity UI selectively for:

- Login experience
- Setup/onboarding
- Super Admin dashboard
- Empty states
- Success states
- Premium visual sections
- Subtle dashboard motion

Do **not** use heavy Aceternity animations inside:

- Order entry
- Cart
- Payment recording
- Cancellation
- Returns
- Inventory adjustment

The operational counter path must remain visually simple and fast.

---

## 4.3 React Bits — Micro-Interaction Layer

Use React Bits selectively for:

- KPI count-up
- Welcome states
- Success feedback
- Subtle page transitions
- Lightweight background effects

Use TypeScript + Tailwind variants.

React Bits components must never become a dependency of core business functionality.

---

## 4.4 Bklit UI — Analytics Visualization

Use Bklit UI for:

- Revenue charts
- Sales trends
- Order charts
- Category/product charts
- Dine-in vs Take-away charts
- Payment-method visualization
- Inventory analytics
- KPI visualization

Charts must be lazy-loaded because analytics is not part of the critical order-entry path.

---

## 4.5 Lucide Icons

Use `lucide-react` as the standard icon library.

Rules:

- Use individual icon imports.
- Avoid multiple icon libraries.
- Keep icon style consistent.
- Use icons for operational actions, navigation, status and feedback.
- Do not replace icons with heavy image assets.

---

# 5. UI Performance Architecture

The UI must feel immediate on mid-range mobile devices.

## Performance rules

- No blocking animations on operational screens.
- Animate only `transform` and `opacity`.
- Avoid layout-triggering animations.
- Use optimistic local cart updates.
- Give button/tap feedback within 100 ms.
- Use skeletons instead of unnecessary spinners.
- Lazy-load non-critical routes.
- Lazy-load charts.
- Lazy-load barcode scanning.
- Lazy-load animation-heavy components.
- Virtualize large lists.
- Use `content-visibility: auto` where appropriate.
- Use `useDeferredValue` / `startTransition` for expensive search/filter operations.
- Prefetch predictable routes.
- Keep order-entry JavaScript bundle small.
- Avoid unnecessary global state.
- Avoid unnecessary component re-renders.
- Memoize cart rows and expensive calculations.
- Use stable React keys.
- Keep operational pages free of decorative effects.

---

# 6. Recommended Frontend Packages

```text
react
react-dom
typescript
vite
react-router-dom

tailwindcss
shadcn/ui
@radix-ui/*

@tanstack/react-query
@tanstack/react-table
@tanstack/react-virtual

zustand

react-hook-form
zod

date-fns
@date-fns/tz

lucide-react

sonner
vaul

motion

bwip-js

browser-image-compression

vite-plugin-pwa
web-vitals
```

Additional UI packages should only be introduced when an actual requirement cannot be implemented efficiently using the existing stack.

---

# 7. Authentication & Access Control

## 7.1 Authentication Decision

Bizly will **not use phone + OTP authentication**.

The authentication model is:

```text
Super Admin
    ↓
Creates Vendor
    ↓
Creates Owner account
    ↓
System generates initial password
    ↓
Super Admin securely shares credentials
    ↓
Owner logs in
    ↓
Owner is required to change initial password
    ↓
Owner activates business
```

## 7.2 Login

Supported login:

- Email/username
- Password

Not supported:

- Phone OTP
- SMS OTP
- Social login
- Passwordless login

## 7.3 Security

- Passwords stored using Argon2id.
- Initial password is temporary.
- Initial password must be changed after first login.
- Passwords are never stored in plain text.
- Session stored using secure HTTP-only cookies.
- `Secure` enabled in production.
- `SameSite` configured appropriately.
- Session revocation supported.
- Permission changes take effect on the next request.
- Suspended/deleted users cannot authenticate.
- Rate limiting applied to authentication endpoints.
- Generic authentication errors prevent account enumeration.

---

# 8. Multi-Tenant Architecture

Bizly uses a strict tenant-isolation model.

```text
Platform
│
├── Super Admin
│
└── Tenant
    ├── Owner
    ├── Staff
    ├── Locations
    ├── Categories
    ├── Products
    ├── Menus
    ├── Pricing Rules
    ├── Orders
    ├── Payments
    ├── Inventory
    ├── Returns
    ├── Notifications
    └── Audit Logs
```

Every vendor-owned document contains a tenant identifier.

Example:

```text
tenantId
```

Every repository operation requires an authenticated tenant context.

### Isolation rules

- No cross-tenant queries.
- Tenant ID is never accepted blindly from the client.
- Tenant scope comes from the authenticated session.
- Repository methods require tenant context.
- Cross-tenant identifiers return `404`.
- Super Admin business-data access is technically restricted.
- Automated tests verify tenant isolation.

---

# 9. MongoDB Architecture

## Database

**MongoDB Atlas**

MongoDB is selected because Bizly contains document-oriented entities such as orders, order items, pricing snapshots, inventory ledgers and tenant configuration.

Use the official MongoDB Node.js driver instead of a heavy ODM.

### Core collections

```text
tenants
users
plans
locations
categories
products
menus
pricingRules
orders
payments
cancellations
returns
stockLedgers
notifications
auditEvents
sessions
counters
jobs
importBatches  (optional, if import history is retained — F-22)
```

The `publicToken` for published menus (F-23) lives on the `menus` document as a
sparse unique index; it needs no collection of its own.

## Data strategy

### Embed when:

- Data belongs tightly to one parent.
- Data is normally read together.
- Historical snapshot must remain immutable.

Examples:

- Order items inside orders.
- Pricing snapshots inside orders.
- Currency snapshot inside orders.
- Applied tax/discount/charge snapshots inside orders.

### Reference when:

- Data is independently managed.
- Data changes independently.
- Data is reused across many records.

Examples:

- Product.
- Category.
- User.
- Location.
- Pricing configuration.

---

# 10. MongoDB Performance Strategy

## Required indexes

Indexes must be designed around actual query patterns.

Examples:

```text
users:
  { email: 1 }
  { tenantId: 1, status: 1 }

products:
  { tenantId: 1, active: 1 }
  { tenantId: 1, sku: 1 }
  { tenantId: 1, barcode: 1 }

orders:
  { tenantId: 1, locationId: 1, createdAt: -1 }
  { tenantId: 1, orderNumber: 1 }
  { tenantId: 1, billCode: 1 }
  { tenantId: 1, status: 1, createdAt: -1 }

stockLedgers:
  { tenantId: 1, productId: 1, createdAt: -1 }

auditEvents:
  { tenantId: 1, createdAt: -1 }
  { tenantId: 1, actorId: 1, createdAt: -1 }

menus:
  { tenantId: 1, publicToken: 1 }   # sparse unique — F-23 public lookup
```

The `menus.publicToken` index is the single hottest read in F-23: it is the only
query on the public route, and it is unauthenticated, so it must never degrade to
a collection scan (stack §10 hot-path rules).

Indexes must be validated with MongoDB `explain()`.

### Hot-path rules

- No collection scans.
- No unbounded queries.
- Use projections.
- Use keyset pagination for large datasets.
- Avoid expensive `$lookup` operations on counter workflows.
- Avoid unnecessary population-style queries.
- Use aggregation only where required.
- Keep analytics queries optimized through indexes and rollups.

---

# 11. Order Confirmation Architecture

Order confirmation is the most performance-sensitive business operation.

Target:

```text
p95 <= 300 ms
p99 <= 600 ms
```

The request should follow:

```text
Client
  ↓
Fastify
  ↓
Session + Permission
  ↓
Product validation
  ↓
Authoritative pricing calculation
  ↓
MongoDB transaction
  ├── Order
  ├── Order counter
  ├── Stock update
  ├── Stock ledger
  └── Audit event
  ↓
Commit
  ↓
Response
```

Notifications and analytics rollup work happen after the transaction and never block the confirmation response.

---

# 12. Idempotency

Critical mutations must be idempotent.

Required operations:

- Order confirmation
- Payment recording
- Cancellation
- Return
- Inventory adjustment

Each mutation receives an idempotency key.

Repeated requests with the same key must not create duplicate business records.

This protects against:

- Double taps.
- Slow mobile networks.
- Browser retries.
- Request timeouts.
- Reverse-proxy retries.

---

# 13. Inventory Concurrency

Stock must never become incorrect because two staff members sell the final item simultaneously.

Use conditional atomic MongoDB updates and transactions.

Example business behavior:

```text
Stock = 1

Staff A → confirms
Staff B → confirms

Only one transaction succeeds.

Other transaction:
Insufficient stock
```

Inventory must maintain an immutable stock ledger.

---

# 14. Multi-Currency Architecture

Multi-currency is a confirmed requirement.

## Currency model

Use:

- ISO 4217 currency codes.
- Currency minor units.
- Currency exponent.
- Integer money representation.

Example:

```text
INR 100.50
```

is stored as:

```text
10050 minor units
```

Never use JavaScript floating-point arithmetic for financial calculations.

## Tenant currency

Each vendor has:

```text
defaultCurrency
supportedCurrencies[]
```

Each order stores a currency snapshot:

```text
currencyCode
currencyExponent
exchangeRateSnapshot
```

This guarantees historical orders remain reproducible even when currency settings later change.

## Exchange rates

For MVP:

- Vendor can operate in multiple configured currencies.
- Currency conversion is server-authoritative.
- Exchange rates are stored with timestamps.
- Historical orders use the rate captured at transaction time.
- Existing orders are never recalculated because of a later rate change.

Automatic external exchange-rate integration should be isolated behind a provider interface so it can be introduced or replaced without changing order logic.

---

# 15. Money Calculation

Use a shared money module between frontend and backend.

Rules:

```text
Money = integer minor units
Currency = ISO 4217
Rate = scaled integer / decimal-safe representation
```

Calculation order:

```text
Subtotal
↓
Discount
↓
Taxable Base
↓
Tax
↓
Charges
↓
Grand Total
```

All final rounding must use the currency's minor-unit rules.

The server is authoritative.

The frontend calculates totals locally for instant feedback, then the server recalculates before confirmation.

---

# 16. Bill & Barcode Architecture

## Printer

**No printer support is included in the current scope.**

Bills are displayed digitally.

Supported output:

- On-screen bill.
- Browser print can remain a browser capability only if later required.
- PDF generation can be provided when needed.
- Bill sharing can be added without changing the order model.

## Barcode

Every confirmed bill receives a unique `billCode`.

Example:

```text
BIZLY-20260930-LOC01-000123
```

The barcode contains a compact bill reference rather than the full financial data.

Recommended format:

**Code 128**

> **Revised (F-23, see §39).** The bill carries a **QR code** rather than a
> linear Code 128 barcode, because a QR is readable by any phone camera without a
> dedicated scanner, which is the actual staff workflow. The payload and the
> `billCode` format are unchanged: the QR encodes the compact bill reference and
> nothing else. `bwip-js` renders both, so the scanner pipeline below is retained
> for the Code 128 case.

The bill displays:

```text
Bill Number
Date / Time
Location
Items
Subtotal
Discount
Tax
Charges
Grand Total
Payment Status
Barcode
```

Barcode generation:

```text
bwip-js
```

Barcode scanning:

```text
Native BarcodeDetector
        ↓
Polyfill where required
        ↓
HID keyboard-wedge scanner support
```

The scanner resolves the `billCode` through an indexed API query.

No sensitive customer or financial data should be encoded directly inside the barcode.

---

# 17. Bill Lookup Flow

```text
Scan Barcode
     ↓
Extract billCode
     ↓
GET /orders/by-bill-code/:billCode
     ↓
Tenant + permission validation
     ↓
Indexed MongoDB lookup
     ↓
Return bill
```

The bill-code lookup must be tenant-scoped.

---

# 18. API Architecture

REST endpoints are organized by business module.

```text
/api/v1/auth
/api/v1/platform
/api/v1/vendors
/api/v1/users
/api/v1/locations
/api/v1/categories
/api/v1/products
/api/v1/menus
/api/v1/pricing
/api/v1/orders
/api/v1/payments
/api/v1/inventory
/api/v1/returns
/api/v1/cancellations
/api/v1/analytics
/api/v1/notifications
/api/v1/audit
/api/v1/import          # F-22 — multipart, :entity ∈ category|product|menu|inventory
/api/v1/public/menu     # F-23 — unauthenticated, read-only, token-scoped
```

The `/api/v1/public/*` prefix is the **only** unauthenticated surface in the API.
It is deliberately segregated so that a route added under it cannot inherit the
tenant-scoped session guards by accident.

Use:

- HTTP caching where useful.
- ETags for stable bootstrap/configuration data.
- Compact JSON responses.
- Pagination for large collections.
- Field projection.
- Consistent error format.
- OpenAPI documentation.

---

# 19. Backend Module Structure

```text
src/
├── app/
├── config/
├── plugins/
├── modules/
│   ├── auth/
│   ├── platform/
│   ├── vendors/
│   ├── users/
│   ├── locations/
│   ├── catalog/
│   ├── pricing/
│   ├── orders/
│   ├── payments/
│   ├── inventory/
│   ├── returns/
│   ├── cancellations/
│   ├── analytics/
│   ├── notifications/
│   ├── audit/
│   ├── import/
│   └── publicMenu/
├── database/
│   ├── collections/
│   ├── indexes/
│   ├── repositories/
│   └── transactions/
├── shared/
│   ├── money/
│   ├── currency/
│   ├── permissions/
│   ├── errors/
│   └── validation/
└── server.ts
```

Each module follows:

```text
routes
  ↓
schemas
  ↓
service
  ↓
repository
  ↓
MongoDB
```

> **Revised (see §38).** This four-layer ceremony is collapsed to three for the
> current implementation. The retained generic REST controller already merges
> routes, service and repository for plain CRUD modules, so it is used for those.
> Explicit services are written only where business logic exists — orders,
> pricing, stock, analytics, import, public menu. Add the repository layer back
> when a module needs to hide more than one storage detail.

Routes must remain thin.

Business logic belongs in services.

Database access belongs in repositories.

---

# 20. Background Processing

Bizly does not require Redis or Kafka for the current scale.

Use a MongoDB-backed job scheduler for:

- Tenant purge.
- Purge warnings.
- Plan expiry notifications.
- Email retries.
- Refund reminders.
- Notification retries.
- Analytics rollups.
- Cleanup jobs.

Background jobs must use distributed locking so the same job cannot execute simultaneously on multiple API instances.

---

# 21. File & Image Storage

Do not store large images directly inside MongoDB.

Use:

**Amazon S3 + CDN**

Flow:

```text
Browser
  ↓
Request presigned upload URL
  ↓
S3
  ↓
CDN
  ↓
Product image
```

Frontend image processing:

- WebP.
- Maximum practical dimensions.
- Compression before upload.
- Small thumbnails for lists.

This keeps API payloads small.

---

# 22. Email

Email is used for:

- Vendor onboarding.
- Staff invitations.
- Password reset.
- Plan expiry.
- Account status.
- Deletion/purge warnings.

Recommended:

**Amazon SES**

Email must never block an order transaction.

---

# 23. Monitoring & Observability

Recommended:

- Sentry for application errors.
- Pino structured logs.
- Request latency metrics.
- MongoDB query monitoring.
- API error-rate monitoring.
- Event-loop delay monitoring.
- Memory monitoring.
- Job failure monitoring.
- Database connection monitoring.
- Web Vitals monitoring.

Never log:

- Passwords.
- Session secrets.
- Sensitive authentication tokens.
- Full customer data unnecessarily.
- Unnecessary financial payloads.

---

# 24. Performance Architecture

## Primary performance strategy

Bizly should remain a **modular monolith** rather than starting with microservices.

Reason:

- Fewer network hops.
- Lower latency.
- Easier transactions.
- Easier development.
- Easier debugging.
- Lower infrastructure cost.
- Faster deployment.
- MongoDB transactions remain straightforward.

Microservices can be introduced later only when a measurable scaling or organizational requirement exists.

## Target architecture

```text
                    CDN
                     │
                     ▼
              React SPA
                     │
              HTTPS / REST
                     │
                     ▼
              Load Balancer
                     │
          ┌──────────┴──────────┐
          ▼                     ▼
     Fastify API            Fastify API
          │                     │
          └──────────┬──────────┘
                     ▼
              MongoDB Atlas
                     │
          ┌──────────┴──────────┐
          ▼                     ▼
       S3 / CDN             Email / Sentry
```

---

# 25. Performance Targets

| Layer | Target |
|---|---|
| Tap feedback | ≤ 100 ms |
| Local cart update | ≤ 50 ms |
| API read p95 | ≤ 100 ms |
| API read p50 | ≤ 30 ms |
| Order confirmation p95 | ≤ 300 ms |
| Order confirmation p99 | ≤ 600 ms |
| Analytics p95 | ≤ 400 ms |
| Indexed MongoDB query p95 | ≤ 10 ms |
| MongoDB transaction | ≤ 50 ms target |
| LCP | ≤ 2.0 s p75 |
| INP | ≤ 100 ms p75 |
| CLS | ≤ 0.05 |
| Animation | 60 FPS target |
| Hot-path long tasks | None |

These engineering targets are intentionally stricter than the contractual PRD performance floor. fileciteturn1file0L71-L94

---

# 26. Frontend Loading Strategy

## Initial load

```text
CDN
 ↓
HTML
 ↓
Critical CSS / JS
 ↓
Application shell
 ↓
Authenticated bootstrap
 ↓
Route-specific data
```

## Order-entry route

The order-entry route receives priority over:

- Analytics.
- Super Admin animations.
- Large charts.
- Barcode scanning.
- Non-critical settings.
- Decorative effects.

The initial order-entry bundle should remain small.

## Bootstrap optimization

A single bootstrap request should provide commonly required vendor configuration:

- User permissions.
- Location.
- Currency.
- Categories.
- Menus.
- Pricing rules.
- Small/medium catalog.

Use ETags and tenant configuration versioning to avoid repeatedly downloading unchanged data.

---

# 27. Online-Only Connectivity Behavior

Bizly is online-only.

There is no:

- Offline order queue.
- Offline database.
- Offline payment queue.
- Offline inventory synchronization.

However, the application should detect connectivity state.

When disconnected:

```text
Connection Lost
      ↓
Show non-blocking banner
      ↓
Disable Confirm
      ↓
Preserve local draft
      ↓
Reconnect
      ↓
Allow confirmation
```

Local UI state may preserve an unfinished order, but the server remains the source of truth.

---

# 28. PWA Strategy

The application can use PWA capabilities for:

- Installable experience.
- Static asset caching.
- Faster repeat launch.
- Home-screen access.

PWA must **not** imply offline business processing.

Recommended:

```text
vite-plugin-pwa
Workbox
```

Cache:

- Static assets.
- Application shell.
- Icons.
- Fonts if any.

Do not cache sensitive business data indiscriminately.

---

# 29. Security Architecture

Required controls:

- TLS.
- Secure cookies.
- Argon2id password hashing.
- Rate limiting.
- CSRF protection.
- Helmet security headers.
- Input validation.
- Output validation.
- Tenant-level authorization.
- Repository-level tenant scoping.
- Least-privilege database access.
- Audit logging.
- Secret management.
- S3 presigned URLs.
- No sensitive data in client logs.
- No secrets in source control.

---

# 30. Testing Stack

## Unit Tests

**`node --test`** *(revised — see §38 R-4)*

Test:

- Pricing engine.
- Currency calculations.
- Discount limits.
- Tax calculations.
- Charge calculations.
- Permission logic.
- Inventory calculations.
- Return calculations.
- Import row validation and upsert behaviour.
- Public menu payload allow-list (no-leak assertion).

## API Tests

Fastify injection tests for:

- Authentication.
- Tenant isolation.
- Order confirmation.
- Inventory concurrency.
- Cancellation.
- Returns.
- Analytics permissions.
- Import upload and per-row report.
- Public menu isolation and revocation.

## Database Tests

MongoDB test environment for:

- Transactions.
- Unique indexes.
- Conditional stock updates.
- Tenant isolation.
- Idempotency.

## E2E Tests

Recommended:

**Playwright**

Critical flows:

```text
Vendor creation
→ Owner login
→ Password change
→ Business setup
→ Product creation
→ Staff creation
→ Order creation
→ Payment recording
→ Barcode generation
→ Barcode lookup
→ Cancellation
→ Return
→ Inventory
→ Analytics
```

## Performance Tests

Recommended:

**k6**

Test:

- Login.
- Catalog loading.
- Order confirmation.
- Barcode lookup.
- Analytics.
- Concurrent inventory sales.

---

# 31. Code Quality & Development Standards

Required:

- TypeScript `strict: true`.
- ESLint.
- Prettier.
- Husky.
- lint-staged.
- Conventional commits.
- Automated CI checks.
- Dependency vulnerability scanning.
- Bundle-size budgets.
- MongoDB `explain()` validation for hot queries.
- No `any` on business-critical code.
- No direct database access from routes.
- No hard-coded business rules.
- No duplicated pricing logic.

---

# 32. Shared Packages

Use a monorepo for shared TypeScript modules.

Recommended:

**pnpm workspaces**

```text
apps/
├── web/
└── api/

packages/
├── contracts/
├── validation/
├── money/
├── currency/
├── pricing/
├── permissions/
└── config/
```

Shared packages should contain:

- API contracts.
- Zod schemas.
- Money types.
- Currency definitions.
- Pricing calculation logic.
- Permission types.
- Shared constants.

This prevents frontend/backend calculation drift.

---

# 33. Recommended Project Structure

```text
bizly/
├── apps/
│   ├── web/
│   └── api/
│
├── packages/
│   ├── contracts/
│   ├── money/
│   ├── currency/
│   ├── pricing/
│   ├── validation/
│   └── permissions/
│
├── tests/
│   ├── e2e/
│   ├── performance/
│   └── security/
│
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

---

# 34. Deployment Stack

## Frontend

Recommended:

- Cloudflare Pages / equivalent CDN hosting.
- CDN distribution.
- Brotli compression.
- HTTP/3.
- Immutable hashed assets.

## Backend

Recommended:

- AWS ECS/Fargate or equivalent managed container platform.
- Minimum 2 always-on API instances in production.
- Horizontal scaling.
- Load balancer.
- Health checks.
- Rolling deployment.

## Database

**MongoDB Atlas**

Recommended:

- Replica set.
- Same-region application/database placement.
- Point-in-time recovery.
- Automated backups.
- Appropriate indexes.
- Connection pooling.

## Storage

**Amazon S3**

## Email

**Amazon SES**

## Monitoring

**Sentry + infrastructure monitoring**

---

# 35. Environment Strategy

```text
Development
     ↓
Staging
     ↓
Production
```

Each environment must have independent:

- Database.
- Secrets.
- S3 bucket/path.
- Email configuration.
- Monitoring environment.
- API credentials.

Never use production data in development.

---

# 36. Technology Decision Summary

| Area | Final Technology |
|---|---|
| Frontend | React + TypeScript |
| Frontend Build | Vite |
| Backend | Node.js + Fastify + TypeScript |
| Database | MongoDB Atlas |
| Database Driver | Mongoose *(§38 R-1)* |
| Architecture | Modular Monolith |
| API | REST |
| Validation | Fastify JSON Schema *(§38 R-2)* |
| State | TanStack Query + Zustand |
| Forms | React Hook Form |
| Tables | TanStack Table |
| Virtualization | TanStack Virtual |
| Styling | Tailwind CSS |
| Functional UI | shadcn/ui |
| Premium UI | Aceternity UI |
| Micro UI | React Bits |
| Analytics UI | Bklit UI |
| Icons | Lucide |
| Animation | Motion / LazyMotion |
| Barcode | bwip-js |
| QR Code | bwip-js — server-rendered PNG *(F-23, §39)* |
| Barcode Scan | BarcodeDetector + fallback |
| Bulk Import | exceljs — CSV + XLSX *(F-22, §39)* |
| File Upload | @fastify/multipart *(F-22, §39)* |
| Authentication | Email/username + password |
| Password Hash | bcryptjs *(§38 R-3)* |
| Sessions | Secure HTTP-only cookies |
| Files | S3 |
| CDN | Cloud CDN |
| Email | Amazon SES |
| Monitoring | Sentry |
| Logging | Pino |
| Jobs | MongoDB-backed scheduler |
| Unit Testing | `node --test` *(§38 R-4)* |
| E2E | Playwright |
| Load Testing | k6 |
| Package Manager | pnpm |
| Code Quality | ESLint + Prettier |
| PWA | vite-plugin-pwa |
| Connectivity | Online-only |

> Rows marked *(§38 …)* supersede the corresponding decision stated earlier in
> this document. Bulk import (F-22) and QR (F-23) are specified in §39.

---

# 37. Final Architecture Decision

Bizly should be implemented as a **TypeScript-first modular monolith**:

```text
React + TypeScript + Vite
        │
        ├── shadcn/ui
        ├── Aceternity UI
        ├── React Bits
        ├── Bklit UI
        └── Lucide
        │
        ▼
Fastify + Node.js + TypeScript
        │
        ├── REST API
        ├── Zod validation
        ├── RBAC
        ├── Tenant isolation
        ├── Pricing engine
        ├── Order engine
        ├── Inventory engine
        └── Analytics
        │
        ▼
MongoDB Atlas
        │
        ├── Orders
        ├── Inventory
        ├── Catalog
        ├── Users
        ├── Tenants
        ├── Analytics
        └── Audit
```

The architecture intentionally avoids unnecessary technologies that could increase latency or operational complexity.

**Primary engineering objective:**

> Make the order-entry experience feel instant while keeping server-side financial calculations authoritative, MongoDB transactions safe, tenant isolation strict, and the application scalable without introducing unnecessary infrastructure.

---

# 38. Stack Revisions — 2026-10-01

This section records deliberate departures from the decisions stated earlier in
this document, with the reason for each. It supersedes the affected rows in §2
and §36; everything not listed here stands as originally written.

| # | Original decision | Revised decision | Reason |
|---|---|---|---|
| R-1 | Official `mongodb` driver (§2, §9) | **Mongoose** | Already installed with working schemas. The official driver offers no functional advantage here — transactions and conditional atomic updates behave the same, and the model layer removes hand-written mapping code. |
| R-2 | Zod validation (§2, §37) | **Fastify JSON Schema** | A native platform feature with zero dependencies. It also feeds `@fastify/swagger` directly (§2 requires OpenAPI), which Zod would need an adapter to reach. |
| R-3 | `@node-rs/argon2` (§2, §7.3) | **bcryptjs** | Already installed. Argon2id is the stronger choice in the abstract, but it is a native module; bcryptjs avoids a build dependency for the current stage. Revisit before production. |
| R-4 | Vitest (§2, §30) | **`node --test`** | Built in. No test framework dependency is needed for the checks that matter at this stage. Revisit when the suite outgrows the built-in runner. |
| R-5 | Code 128 barcode (§16) | **QR code** | A QR is readable by any phone camera, which is the real staff workflow; a Code 128 needs a dedicated scanner. Payload format is unchanged and `bwip-js` renders both. |
| R-6 | pnpm monorepo with shared packages (§32) | **Single `money` module inside the API** | Server-side pricing is authoritative (§15), so the frontend never needs to compute totals — there is no drift to prevent, and no shared package is required. Revisit if client-side pricing is ever added. |
| R-7 | Four-layer module structure (§19) | **Three layers for CRUD modules** | See the note in §19. |

## Added dependencies

| Package | Purpose | Why required |
|---|---|---|
| `exceljs` | Read CSV and XLSX | No stdlib spreadsheet parser. Its built-in CSV reader covers `.csv` with the same dependency, so no separate CSV library is needed. |
| `@fastify/multipart` | File upload, size limits | Not built into Fastify; standard plugin. |
| `bwip-js` | QR and Code 128 rendering | Already mandated by §16; now also serves the F-23 QR surfaces. |

### Rejected alternatives

| Rejected | Reason |
|---|---|
| `xlsx` (SheetJS) from npm | The npm registry is pinned at `0.18.5`, which carries **CVE-2023-30533** (prototype pollution). Patched versions ship only from `cdn.sheetjs.com`, not npm. |
| Legacy `.xls` support | `.xls` is a legacy BIFF format; `exceljs` does not read it. Users re-save as `.xlsx`. Tracked as OQ-17. |
| A separate CSV parsing library | `exceljs` already reads CSV; a second parser would be redundant. |
| A background import job | Not yet needed at the current catalog sizes. See §39. |

---

# 39. Import & QR Architecture

## 39.1 Bulk Import (F-22)

```text
Owner
  ↓  POST /api/v1/import/:entity   (multipart)
Fastify + @fastify/multipart      (size cap enforced here)
  ↓
exceljs                           (csv + xlsx → rows)
  ↓
Row validator                     (per row, independent)
  ↓  valid rows
MongoDB transaction               (upsert on natural key)
  ↓
Per-row report  →  Owner
```

**Order of operations.** Validate every row *first*, then write only the valid
ones. This is what lets a failing row be reported without rolling back the
successful ones, which is the PRD requirement (§19 line 689).

**Upsert key.**

| Entity | Natural key |
|---|---|
| category | `name` (per tenant) |
| product | `sku` (per tenant) |
| menu | `name` (per tenant) |
| inventory | `sku` (per tenant) |

Import never deletes. Rows absent from the file are untouched.

**Money.** Decimal columns are parsed and converted to integer minor units by the
shared `money` module before they reach MongoDB. Floating point never enters the
pipeline.

**Caps.**

```text
File size       5 MB
Rows            5000
Transaction     single
```

> `ponytail:` whole-file import in a single synchronous transaction. The ceiling
> is 5000 rows held in memory with one HTTP request occupying a worker for the
> duration. Upgrade to a chunked background job with progress polling when a real
> vendor's catalog crosses that line — the per-row report shape is already what
> the polling UI would consume.

## 39.2 QR Surfaces (F-23)

| Surface | Endpoint | Auth | Payload |
|---|---|---|---|
| Bill QR | `GET /api/v1/orders/:id/bill-qr.png` | Session | `billCode` only |
| Menu QR image | `GET /api/v1/public/menu/:token/qr.png` | None | Public URL |
| Public menu data | `GET /api/v1/public/menu/:token` | None | Display fields only |

**Public route security.** This is the only unauthenticated read path in the
system, and it inverts the normal tenant-scope rule: scope comes from the token
lookup, never from a client-supplied tenant id (§8).

Controls:

- `publicToken` is 24 cryptographically random bytes, base64url-encoded.
- Sparse unique index on `menus.publicToken`.
- Only `published` menus resolve; unpublish or regenerate revokes immediately.
- The response is built from an explicit allow-list, never by stripping fields
  from a full menu document. Deny-by-default: a new field on the menu model
  cannot leak until it is deliberately added to the allow-list.
- No `sku`, stock count, cost price, tenant id, order or revenue data.

**Bill download.** The bill is server-rendered HTML and downloaded through the
browser's own print-to-PDF. No PDF library is required, and the print stylesheet
is a single `@media print` rule. §16 already places printer support out of scope.

> `ponytail:` bills download via browser print rather than a server PDF
> generator. The ceiling is that the output is the browser's rendering rather
> than a byte-stable document, so a vendor needing archival PDFs needs a real
> generator later.

## 39.3 Read-Only Boundary

The public menu page is display-only. It has no cart, no checkout, no ordering
and no customer account, which is what keeps it clear of the PRD's exclusion of
customer-facing QR **ordering** (§7 out-of-scope list).

Any future move toward customer ordering is a scope change requiring fresh
client approval — tracked as OQ-16.
