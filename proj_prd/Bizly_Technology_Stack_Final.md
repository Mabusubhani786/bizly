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
| Validation | Zod |
| Fastify Validation Adapter | `fastify-type-provider-zod` |
| Serialization | Fastify schemas / `fast-json-stringify` |
| Database Driver | Official `mongodb` driver |
| Authentication Session | Secure HTTP-only cookie session |
| Password Hashing | `@node-rs/argon2` |
| Authorization | Fastify `preHandler` guards |
| Rate Limiting | `@fastify/rate-limit` |
| Security Headers | `@fastify/helmet` |
| CSRF | `@fastify/csrf-protection` |
| Compression | `@fastify/compress` |
| Backpressure | `@fastify/under-pressure` |
| Logging | Pino / Fastify logger |
| Environment Validation | Zod |
| Background Jobs | MongoDB-backed scheduler |
| File Storage | Amazon S3 |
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
```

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
```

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
```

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
│   └── audit/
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

**Vitest**

Test:

- Pricing engine.
- Currency calculations.
- Discount limits.
- Tax calculations.
- Charge calculations.
- Permission logic.
- Inventory calculations.
- Return calculations.

## API Tests

Fastify injection tests for:

- Authentication.
- Tenant isolation.
- Order confirmation.
- Inventory concurrency.
- Cancellation.
- Returns.
- Analytics permissions.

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
| Database Driver | Official MongoDB Driver |
| Architecture | Modular Monolith |
| API | REST |
| Validation | Zod |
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
| Barcode Scan | BarcodeDetector + fallback |
| Authentication | Email/username + password |
| Password Hash | Argon2id |
| Sessions | Secure HTTP-only cookies |
| Files | S3 |
| CDN | Cloud CDN |
| Email | Amazon SES |
| Monitoring | Sentry |
| Logging | Pino |
| Jobs | MongoDB-backed scheduler |
| Unit Testing | Vitest |
| E2E | Playwright |
| Load Testing | k6 |
| Package Manager | pnpm |
| Code Quality | ESLint + Prettier |
| PWA | vite-plugin-pwa |
| Connectivity | Online-only |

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
