# Bizly Task Tracker: Completed Flow

See the [current implementation plan](./modules/IMPLEMENTATION_PLAN.md) for the latest code baseline, pending APIs, and workflow acceptance checks.

> Audit date: 2026-12-11 · `c4f4c3f`
> Sources: `PRD/Bizly_Product_Requirements_Specification_v3.md`, `PRD/Bizly_Architecture_and_E2E_Flow.md`, `backend/src`, `frontend/src`.
> [Pending work](./TASK_PENDING.md) · [E2E evidence](./E2E_REVIEW.md) · [Module execution plan](./EXECUTION_PLAN.md)

## How this file is maintained

- A row moves here from `TASK_PENDING.md` only when the PRD behavior exists in code and can be exercised through an API or UI.
- `Complete` means the stated FR/feature behavior is present. Cross-cutting gaps (for example missing RBAC) are tracked under their own ID, not repeated on every row.
- Partial work stays in the pending file with its status and gap.
- After every change: tick the checkbox, update the score table, and update the same count in `TASK_PENDING.md`.

## Status legend

| Mark | Meaning |
|---|---|
| ✅ | Complete: the PRD behavior exists in code |
| 🟡 | Partial: schema, one path, or infrastructure exists; acceptance criteria not met |
| ⬜ | Not started |
| ⏸ | Deferred: Phase 2 / not confirmed for MVP |

## Score snapshot

| Item | Total | ✅ Complete | 🟡 Partial | ⬜ Not started | ⏸ Deferred |
|---|---:|---:|---:|---:|---:|
| Features (F-01..F-28) | 28 | 0 | 15 | 12 | 1 |
| MVP features (F-01..F-20, F-22..F-28) | 27 | 0 | 15 | 12 | 0 |
| Functional requirements (FR-001..085) | 85 | 5 | 20 | 60 | 0 |
| Non-functional requirements | 23 | 0 | 4 | 19 | 0 |
| Business rules (RULE-01..29) | 29 | 2 | 8 | 19 | 0 |
| Acceptance criteria (AC-01..48) | 48 | 0 fully verified | 0 | 48 | 0 |
| Architecture parts (Architecture §4 table) | 10 | 0 | 3 | 7 | 0 |
| End-to-end flows (E2E-1..7) | 7 | 0 | 5 | 2 | 0 |

The browser sign-in and session shell, database bootstrap and connected API sale path were exercised locally. Zero of 28 features and zero of seven journeys meet their full PRD scope. The inventory below records implemented pieces that can be reused.

## Implemented inventory

### 1. Backend foundation

| Item | Evidence | Notes |
|---|---|---|
| Fastify 5 server with CORS allowlist | `backend/index.ts` | Origins from `CORS_ORIGINS`; bearer header allowed |
| MongoDB + Mongoose connection | `backend/src/config/db/dbConfig.ts` | Single database |
| 12 Mongoose models registered | `backend/src/schemas/index.ts` | business, user, user_auth_token, category, product, menu, pricing_rule, order, stock_ledger, notification, audit_event, counter |
| Generic REST controller | `backend/src/helper/rest.controller.ts` | Pagination, search, sort, soft delete, pre-save/post-find hooks |
| Response envelope | `backend/src/helper/response-formatter.ts` | Used by all controllers |
| Route prefix `/api/v1` | `backend/src/router/index.ts` | Ping, health, auth entry routes, JWT aliases and role metadata are public. Business routes require a bearer token. |

### 2. Authentication and sessions (F-05 partial)

| Capability | Evidence | Notes |
|---|---|---|
| Email + password sign-in | `backend/src/controllers/jwt_user.controller.ts` | Active users only; generic credential error |
| JWT access + refresh tokens (HS256) | `backend/src/helper/jwtTokenGenerater.ts` | Hand-rolled; typed `access` / `refresh` |
| Refresh-token rotation | `jwt_user.controller.ts` | Old hash replaced; concurrent refresh guarded |
| Refresh-token revocation | `jwt_user.controller.ts` | Single session or all sessions |
| Refresh tokens stored hashed | `backend/src/schemas/user-auth-token.schema.ts` | SHA-256; TTL index |
| `GET /auth/me` | `jwt_user.controller.ts` | Validates bearer token and looks for any live refresh session and active account for that user. |
| bcrypt password hashing | `backend/src/helper/password.helper.ts`, `user.schema.ts` pre-hooks | Hash on save and on `findOneAndUpdate` |
| Bearer-token guard | `backend/src/helper/auth.guard.ts` | Signature, expiry, token type only |
| Frontend sign-in form wired to API | `frontend/src/components/auth/sign-in-form.tsx` | Session saved; redirect to `/home` |
| Frontend token refresh and logout | `frontend/src/lib/api.ts`, `frontend/src/lib/session.ts` | Access-token refresh before expiry |

### 3. Business settings (F-06 partial)

| Capability | Evidence | Notes |
|---|---|---|
| Business profile read/update | `backend/src/controllers/business.controller.ts` | Name, logo URL, address, phone, email, country, timezone, currency, tax number, receipt text, week start, negative-stock policy, return window |
| Locations embedded in business | `backend/src/schemas/business.schema.ts` | Default location verified on the seeded database. Setup gate and active location validation are pending. |
| Payment method labels embedded | `business.schema.ts` | Defaults to Cash; labels only, no processing |
| Settings snapshot on orders | `order.schema.ts` | Currency code and exponent frozen per order |

### 4. Staff and user records (F-07 partial)

| Capability | Evidence | Notes |
|---|---|---|
| User CRUD (no DELETE route) | `backend/src/controllers/user.controller.ts`, `router/index.ts` | Create/read/update; deactivate by status |
| Role codes as constants | `backend/src/modules/role.definitions.ts` | `SUPER_ADMIN`, `VENDOR_OWNER`, `VENDOR_STAFF` |
| Staff grant fields | `backend/src/schemas/user.schema.ts` | `discount_limit_bps`, `discount_max_minor`, `revenue_visible`, `permissions[]`, `locations[]` |
| Five grantable permission codes | `role.definitions.ts` | `catalog.edit`, `inventory.adjust`, `order.edit`, `order.cancel`, `order.return` |
| Invite/reset token slot | `user.schema.ts` | `one_time_token` with hashed value and expiry (no endpoint yet) |
| Login lockout fields | `user.schema.ts` | `failed_login_count`, `locked_until` (no logic yet) |

### 5. Catalog

| Feature / FR | Capability | Evidence |
|---|---|---|
| F-08 / FR-022 partial | Category CRUD, single-database unique live name, display order, soft delete | `backend/src/controllers/category.controller.ts`, `category.schema.ts` |
| F-09 / FR-023 partial | Product CRUD, unlimited count, SKU unique among live rows, soft delete | `product.controller.ts`, `product.schema.ts` |
| F-09 / FR-024 ✅ | Price edits never rewrite past orders (price snapshot on order line) | `order.schema.ts` |
| F-10 partial | Menu CRUD with embedded items, per-menu price, active flag | `menu.controller.ts`, `menu.schema.ts` |
| F-10 / F-23 partial | Hard-to-guess public token field and unique sparse index | `menu.schema.ts` |

### 6. Pricing rules (F-11 partial)

| Capability | Evidence | Notes |
|---|---|---|
| Discount / tax / charge in one model | `backend/src/schemas/pricing-rule.schema.ts` | `kind` discriminator |
| Percent (basis points) or fixed value | `pricing-rule.schema.ts` | Integer money and rates only |
| Scope, applies-to, targets, order types, inclusive tax, taxable charge | `pricing-rule.schema.ts` | Configuration fields exist. The calculation does not enforce all applicability and tax behavior. |
| Active, auto-apply, version | `pricing-rule.schema.ts` | Version increments on definition change in `pricing-rule.controller.ts` |
| CRUD | `pricing-rule.controller.ts` | Generic REST |

### 7. Orders (F-12, F-13, F-16, F-17 partial)

| Capability | Evidence | Notes |
|---|---|---|
| Draft order CRUD | `backend/src/controllers/order.controller.ts` | Order type mandatory in schema |
| Confirm transaction | `backend/src/helper/order-engine.ts` | Counter `$inc`, order number, bill code, totals snapshot, guarded stock decrement, ledger rows |
| Idempotent confirm | `order-engine.ts`, `order.schema.ts` unique partial index | Same-key sequential retry verified for the same draft. Concurrent and offline behavior remain pending. |
| Confirm assigns unique number | `order-engine.ts` | `LOCATION-YYYYMMDD-0001` from counter |
| Rule snapshot on confirm | `order-engine.ts` | Aggregate totals are persisted. Applied-rule and per-line amounts remain incomplete. |
| Cancel with mandatory reason | `order-engine.ts`, `order.controller.ts` | Restock verified. The flag is currently set for an unpaid order with a nonzero total. |
| Return items | `order-engine.ts` | Restock and sequential quantity guard verified. The refund derives from unpopulated line totals. |
| Order statuses in schema | `order.schema.ts` | draft, confirmed, completed, cancelled, partially/fully returned |
| Payments embedded | `order.schema.ts` | Method label, amount, change, reference, pay-later flag |
| Cancellation embedded | `order.schema.ts` | Reason, actor, time, refund due, settled time |
| Returns embedded | `order.schema.ts` | Items, restock flag, refund, settled time |
| Partial unique indexes | `order.schema.ts` | Order number, bill code, idempotency key |

### 8. Inventory (F-15 partial)

| Capability | Evidence | Notes |
|---|---|---|
| Per-product tracking flag, stock, low-stock threshold | `backend/src/schemas/product.schema.ts` | Stock is one business-wide pool |
| Immutable stock ledger | `backend/src/schemas/stock-ledger.schema.ts` | Signed delta, before/after, reason, actor, order ref |
| Ledger written on confirm | `order-engine.ts` | Negative delta, reason `order_confirmed` |
| Ledger written on cancel | `order-engine.ts` | Restock delta, reason `order_cancelled` |
| Ledger written on return | `order-engine.ts` | Restock delta, reason `return_restocked` |
| Oversell guard | `order-engine.ts` | `stock >= qty` in the update filter |
| Read-only ledger API | `backend/src/controllers/stock-ledger.controller.ts` | GET only |

### 9. Audit and notifications (infrastructure only)

| Capability | Evidence | Notes |
|---|---|---|
| Audit event schema | `backend/src/schemas/audit-event.schema.ts` | Immutable, no TTL, actor/before/after |
| Audit read API | `backend/src/controllers/audit-event.controller.ts` | GET only; no writer exists |
| Notification schema | `backend/src/schemas/notification.schema.ts` | Per-recipient, 90-day TTL |
| Notification read API | `backend/src/controllers/notification.controller.ts` | List, get, mark read, mark all read; no creator exists |

### 10. Frontend shell

| Capability | Evidence | Notes |
|---|---|---|
| Vite + React 19 + TanStack Router | `frontend/src` | File-based routes |
| shadcn/ui component library | `frontend/src/components/ui` | Large generated set |
| Auth layout and main layout | `frontend/src/routes/__authLayout.tsx`, `__mainLayout.tsx` | Sidebar, session footer, theme toggle |
| Session-gated app routes | `__mainLayout.tsx` `beforeLoad` | Redirects to sign-in without a live session |
| Sign-in page | `frontend/src/routes/__authLayout/sign-in.tsx` | Uses shared form |
| Workspace routes | `home.tsx`, `about.tsx`, `settings.tsx` | Placeholder screens |

---

## Completed requirement IDs

Implemented functional requirements at their stated scope are `FR-019` (default staff settings), `FR-024` (product price edits preserve prior stored orders), `FR-031` (required order type in persistence), `FR-036` (draft hold and resume through the API), and `FR-042` (manual-only payments scope).

Implemented business rules are `RULE-02` and `RULE-12`. The portions of `RULE-06` implemented today are stored sale aggregates. Full monetary snapshot behavior is pending.

## Runtime evidence

- Backend TypeScript and nine generic REST checks passed.
- A fresh MongoDB replica set received all 12 collections. Bootstrap ran twice and produced a usable default location and Owner account.
- Browser sign-in, rejected credentials, reload and logout passed. The API smoke covered settings, catalog, draft, confirm/retry, stock, cancellation and return. Refund defects remain open.
- Frontend application TypeScript and lint failed. Browser smoke ran with a Vite-only bundle from a temporary copy.

See the [verification record](./E2E_REVIEW.md#verification-record) for inputs, observed results and checks still pending.
