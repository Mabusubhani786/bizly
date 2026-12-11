# Bizly: Present Codebase and Database Structure

> **Database update:** This is the pre-cutover audit snapshot. The backend now uses Supabase Postgres and Drizzle. See the [current schema](../SCHEMA.md) and [backend setup](../backend/drizzle/README.md) for entry points, migrations and seed commands.

> Snapshot: 2026-12-11 · `c4f4c3f`
> Sources of truth: `backend/src`, `frontend/src`, `backend/src/schemas`, generated [`SCHEMA.md`](../SCHEMA.md).
> Current product requirements: [`PRD/`](../PRD). Earlier product notes live in [`proj_prd/`](../proj_prd).
> [Completed work](./TASK_COMPLETED.md) · [Pending work](./TASK_PENDING.md) · [E2E review](./E2E_REVIEW.md) · [Execution plan](./EXECUTION_PLAN.md)

| Item | Value |
|---|---|
| Product | Bizly, mobile-first vendor POS, payments recorded only |
| Backend | Node.js + TypeScript, Fastify 5, Mongoose 7.5 |
| Frontend | Vite 8, React 19, TypeScript 6, TanStack Router, Tailwind CSS 4, shadcn/ui, Base UI |
| Database | MongoDB via a configured URI, 12 collections. Transactions require a replica set or sharded deployment. |
| Backend source files | 48 |
| Frontend source files | 88 (62 are shadcn/ui components) |
| Auth | Hand-rolled JWT HS256, access + rotating refresh tokens |

---

## 1. Repository layout

```text
bizly/
├── README.md
├── SCHEMA.md                     # Generated DB reference (npm run db:docs)
├── PRD/                          # Product requirements and architecture
│   ├── Bizly_Product_Requirements_Specification_v3.md
│   └── Bizly_Architecture_and_E2E_Flow.md
├── proj_prd/                     # Older/parallel product docs, pages, tech stack
├── docs/
│   ├── TASK_COMPLETED.md
│   ├── TASK_PENDING.md
│   └── CODEBASE_STRUCTURE.md      # This file
├── backend/                      # Fastify API
├── frontend/                     # Vite React app
└── thoughts/                     # Session continuity notes
```

Dependency and build directories include `node_modules/`, `frontend/dist/` and `frontend/.tanstack/`. TanStack generates `frontend/src/routeTree.gen.ts`, which is tracked.

---

## 2. Backend

### 2.1 Tree

```text
backend/
├── index.ts                      # Server entry: CORS, routes, listen on 4000
├── package.json                  # Scripts: dev, test, db:*
├── tsconfig.json
├── .env.example
└── src/
    ├── config/db/dbConfig.ts      # Mongoose connection (MONGODB_URI or DB_* parts)
    ├── router/index.ts           # Every route, /api/v1 prefix
    ├── controllers/
    │   ├── auth.controller.ts    # Alias of jwt_user endpoints
    │   ├── jwt_user.controller.ts# Sign-in, refresh, revoke, me
    │   ├── business.controller.ts
    │   ├── user.controller.ts
    │   ├── category.controller.ts
    │   ├── product.controller.ts
    │   ├── menu.controller.ts
    │   ├── pricing-rule.controller.ts
    │   ├── order.controller.ts   # Draft CRUD + confirm/cancel/return
    │   ├── stock-ledger.controller.ts   # Read only
    │   ├── audit-event.controller.ts    # Read only
    │   ├── notification.controller.ts   # Read + mark read
    │   ├── health.controller.ts
    │   └── role.controller.ts
    ├── helper/
    │   ├── rest.controller.ts    # Generic CRUD, pagination, search, soft delete
    │   ├── order-engine.ts       # Confirm/cancel/return transactions
    │   ├── order-totals.ts       # RULE-03 pure arithmetic
    │   ├── auth.guard.ts         # Bearer token check
    │   ├── jwtTokenGenerater.ts  # HS256 sign/verify
    │   ├── password.helper.ts    # bcrypt hash/verify
    │   ├── response-formatter.ts
    │   ├── token.helper.ts
    │   ├── rest.controller.test.ts
    │   └── auth.guard.verify.ts
    ├── modules/role.definitions.ts  # 3 roles, permission ceiling
    ├── schemas/                  # 12 Mongoose models + shared field helpers
    │   ├── index.ts              # Model registry
    │   ├── business.schema.ts
    │   ├── user.schema.ts
    │   ├── user-auth-token.schema.ts
    │   ├── category.schema.ts
    │   ├── product.schema.ts
    │   ├── menu.schema.ts
    │   ├── pricing-rule.schema.ts
    │   ├── order.schema.ts
    │   ├── stock-ledger.schema.ts
    │   ├── notification.schema.ts
    │   ├── audit-event.schema.ts
    │   ├── counter.schema.ts
    │   └── shared/{fields.ts, immutable.ts}
    └── db/
        ├── schema.ts             # Apply collections + indexes
        ├── post-install.ts       # Seed business, locations, Super Admin, Owner
        ├── reset.ts              # Drop database
        ├── drop-legacy.ts        # Remove customer/role/plan collections
        └── schema-docs.ts        # Generate SCHEMA.md
```

### 2.2 Request flow

```mermaid
flowchart LR
    C["HTTP client"] --> F["Fastify index.ts"]
    F --> CORS["CORS allowlist"]
    CORS --> R["router/index.ts"]
    R --> PUB["Public routes: ping, health, auth, roles"]
    R --> G["requireAuth guard"]
    G --> CT["Controller"]
    CT --> RC["RestController generic CRUD"]
    CT --> OE["Order engine"]
    OE --> OT["Totals engine"]
    RC --> M["Mongoose model"]
    OE --> M
    M --> DB[("MongoDB bizly")]
```

Layers:

| Layer | Responsibility | Main files |
|---|---|---|
| Entry | CORS, route registration, listen | `backend/index.ts` |
| Routing | Prefix `/api/v1`, public vs authenticated scope | `src/router/index.ts` |
| Guard | Verify bearer access token | `src/helper/auth.guard.ts` |
| Controllers | HTTP shape, validation handoff | `src/controllers/*` |
| Generic CRUD | Query, paginate, search, soft delete, hooks | `src/helper/rest.controller.ts` |
| Domain engine | Order confirm/cancel/return, stock, counters | `src/helper/order-engine.ts` |
| Totals | RULE-03 arithmetic in integer minor units | `src/helper/order-totals.ts` |
| Models | Fields, indexes, invariants | `src/schemas/*` |
| Persistence | Mongoose connection, schema sync, seed | `src/config/db`, `src/db` |

### 2.3 Route map

All routes are under `/api/v1`.

**Public**

| Method | Path | Handler |
|---|---|---|
| GET | `/ping` | Liveness string |
| GET | `/health` | Health probe |
| POST | `/auth/sign-in` | Sign in |
| POST | `/auth/refresh` | Rotate token pair |
| POST | `/auth/revoke` | Revoke session(s) |
| POST | `/jwt_user/token` | Legacy sign-in alias |
| POST | `/jwt_user/refresh` | Legacy refresh alias |
| POST | `/jwt_user/revoke` | Legacy revoke alias |
| GET | `/roles` | Role definitions |
| GET | `/roles/:role_code` | One role |

**Authenticated (bearer token)**

| Method | Path | Notes |
|---|---|---|
| GET | `/auth/me` | Validate token, report refresh window |
| GET, PUT, PATCH | `/business` | Singleton settings; no list/create/delete |
| GET, POST | `/users` | No DELETE route |
| GET, PUT, PATCH | `/users/:id` | |
| CRUD | `/categories`, `/products`, `/menus`, `/pricing_rules`, `/orders` | GET list, GET id, POST, PUT id, PATCH id, DELETE id |
| POST | `/orders/:id/confirm` | Counter, totals snapshot, stock |
| POST | `/orders/:id/cancel` | Reason required |
| POST | `/orders/:id/returns` | Items, quantity, restock |
| GET | `/stock_ledger`, `/stock_ledger/:id` | Read only |
| GET | `/audit_events`, `/audit_events/:id` | Read only |
| GET | `/notifications`, `/notifications/:id` | Read |
| PATCH | `/notifications/read-all` | Mark all read |
| PATCH | `/notifications/:id/read` | Mark one read |

No dedicated route exists for analytics, import, devices, sync, cash session, plans, vendors, public menu, QR, payment recording, or order completion. Generic order PUT can write embedded fields, but it runs no domain logic.

---

## 3. Frontend

### 3.1 Tree

```text
frontend/
├── index.html
├── vite.config.ts
├── components.json               # shadcn config
├── package.json
└── src/
    ├── main.tsx                  # Root render + providers
    ├── App.tsx
    ├── index.css
    ├── routeTree.gen.ts          # Generated by TanStack Router
    ├── routes/
    │   ├── __root.tsx
    │   ├── __authLayout.tsx
    │   ├── __authLayout/
    │   │   ├── sign-in.tsx
    │   │   ├── sign-up.tsx        # Shell only, no endpoint
    │   │   ├── validate.tsx       # Shell only, no endpoint
    │   │   └── $customer_code/sign-in.tsx
    │   └── __mainLayout/
    │       ├── index.tsx         # Redirect entry
    │       ├── home.tsx          # Placeholder
    │       ├── about.tsx         # Placeholder
    │       └── settings.tsx      # Placeholder
    ├── components/
    │   ├── auth/sign-in-form.tsx
    │   ├── theme-provider.tsx
    │   ├── theme-toggle.tsx
    │   └── ui/                  # 62 shadcn/ui components
    ├── config/menu.ts           # Sidebar: Home, About, Settings
    ├── hooks/
    │   ├── use-customer.ts       # Calls removed /customers API
    │   └── use-mobile.ts
    └── lib/
        ├── api.ts               # Backend client, auth, session bridge
        ├── session.ts           # Token claims + storage
        ├── types.ts             # Hand-written response types
        └── utils.ts
```

### 3.2 User-facing routes

| Route | State | What it does |
|---|---|---|
| `/sign-in` | Working | Email/password sign-in |
| `/$customer_code/sign-in` | Broken | Resolves a tenant through removed `/customers/*` endpoints |
| `/sign-up` | Shell | No submit, no endpoint |
| `/validate` | Shell | No verify/resend endpoint |
| `/home` | Placeholder | Heading only |
| `/about` | Placeholder | Heading only |
| `/settings` | Placeholder | Heading only |

The frontend has no order, catalog, inventory, staff, analytics, or admin screens yet.

---

## 4. Database

### 4.1 Connection and configuration

- Driver: Mongoose `^7.5.0`.
- Server: MongoDB Atlas (SRV connection string).
- Database: `bizly` from `MONGODB_URI`, or `DB_NAME` fallback.
- Env: `MONGODB_URI`, or `DB_USER` / `DB_PASSWORD` / `DB_HOST` / `DB_NAME` / `DB_OPTIONS`.
- No SQL migration system. `npm run db:schema` calls `model.syncIndexes()` for each registered model.
- One database, one business document. There is no tenant database in the current code.

> `backend/src/config/db/dbConfig.ts` still exports `parentDbName` and `clientDbPrefix`. `parentDbName` is used by `db:reset`; `clientDbPrefix` is unused legacy residue from the former per-tenant database design.

### 4.2 Conventions

| Convention | Rule |
|---|---|
| Money | Integer minor units (`price_minor`, `amount_minor`, `grand_minor`) |
| Rates | Basis points (`discount_limit_bps`, `value` when percent) |
| Names on refs | `{ _id, name }` snapshots, not joins |
| Soft delete | `is_deleted: boolean`; reads filter it out |
| Immutability | `immutableDocument()` on stock ledger and audit event |
| Timestamps | `created_date`, `updated_date` via shared options |
| Embedded children | Always read with the parent, so embedded: locations, payment methods, menu items, order items/rules/payments/cancellation/returns |
| ID style | Business `_id` is the literal `"business"`; counter `_id` is a string key; everything else ObjectId |

### 4.3 Collections (12)

| # | Collection | Purpose | Key fields | Main indexes |
|---|---|---|---|---|
| 1 | `business` | The one business settings document | `name`, `logo_url`, `address`, `phone`, `email`, `country`, `timezone`, `currency_code`, `currency_exponent`, `tax_registration_number`, `receipt_header`, `receipt_footer`, `week_starts_on`, `negative_stock_policy`, `return_window_days`, `setup_completed`, `payment_methods[]`, `locations[]` | none |
| 2 | `user` | Owner and Staff logins | `name`, `email`, `phone`, `password`, `role_code`, `status`, `must_change_password`, `discount_limit_bps`, `discount_max_minor`, `revenue_visible`, `permissions[]`, `locations[]`, `failed_login_count`, `locked_until`, `one_time_token` | `email` unique; `status`; `role_code`; `locked_until`; `one_time_token.hash` sparse |
| 3 | `user_auth_token` | Refresh-token session per device | `user_id`, `refresh_token_hash`, `refresh_expires_at`, `is_revoked`, `revoked_at`, `rotated_at`, `device_info`, `ip_address` | `refresh_token_hash` unique; `user_id + is_revoked`; TTL on `refresh_expires_at` |
| 4 | `category` | Catalog grouping | `name`, `description`, `display_order`, `is_active`, `is_deleted` | `name` unique; `display_order` |
| 5 | `product` | Sellable catalog and stock pool | `name`, `description`, `image_url`, `sku`, `price_minor`, `categories[]`, `is_available`, `is_taxable`, `track_inventory`, `stock`, `low_stock_threshold`, `is_deleted` | `sku` unique; `categories._id`; `name` |
| 6 | `menu` | Special menu and public QR surface | `name`, `description`, `is_active`, `is_published`, `public_token`, `items[]` (`product_id`, `name`, `price_minor`, `display_order`), `is_deleted` | `name` unique; `public_token` unique sparse |
| 7 | `pricing_rule` | Discount, tax or charge | `kind`, `name`, `value_type`, `value`, `scope`, `applies_to`, `targets[]`, `order_types[]`, `is_inclusive`, `is_taxable`, `is_active`, `is_auto_apply`, `version`, `is_deleted` | `kind + name` unique; `kind + is_active` |
| 8 | `order` | Sale, bill, embedded payments/returns/cancellation | `order_number`, `bill_code`, `idempotency_key`, `order_type`, `status`, `payment_status`, `location`, `created_by`, `menu`, `table_ref`, `note`, `customer_name`, `customer_phone`, `currency_code`, `currency_exponent`, `items[]`, `rules[]`, `discount`, `totals`, `payments[]`, `cancellation`, `returns[]`, `refund_pending`, `confirmed_at`, `completed_at` | `order_number` unique; `bill_code` unique; `idempotency_key` unique; `status + confirmed_at`; `location._id + confirmed_at`; `created_by._id + created_date`; `returns.at`; `refund_pending` |
| 9 | `stock_ledger` | Immutable stock movement history | `product`, `delta`, `before`, `after`, `reason`, `note`, `order_id`, `actor` | `product._id + created_date`; `order_id` |
| 10 | `notification` | Per-recipient in-app alerts | `user_id`, `type`, `text`, `ref`, `read_at` | `user_id + read_at + created_date`; TTL 90 days on `created_date` |
| 11 | `audit_event` | Immutable accountability trail | `actor`, `action`, `entity`, `before`, `after`, `ip_address` | `created_date`; `actor._id + created_date`; `entity.type + entity.id` |
| 12 | `counter` | Atomic order-number sequences | `_id` = `order:<location_code>:<yyyymmdd>`, `seq` | `_id` only |

Full generated field and index reference: [`SCHEMA.md`](../SCHEMA.md).

### 4.4 Relationships

```mermaid
erDiagram
    BUSINESS ||--o{ USER : "locations embedded"
    BUSINESS ||--o{ ORDER : "location embedded"
    USER ||--o{ ORDER : "created_by"
    USER ||--o{ USER_AUTH_TOKEN : "sessions"
    USER ||--o{ NOTIFICATION : "recipient"
    USER ||--o{ AUDIT_EVENT : "actor"
    CATEGORY }o--o{ PRODUCT : "categories[]"
    MENU }o--o{ PRODUCT : "items[].product_id"
    PRICING_RULE }o--o{ ORDER : "rules snapshot"
    PRODUCT ||--o{ STOCK_LEDGER : "movements"
    ORDER ||--o{ STOCK_LEDGER : "order_id"
    ORDER ||--o{ COUNTER : "number sequence (logical)"
```

References are application-level. Embedded `{ _id, name }` values are snapshots, not foreign keys. MongoDB does not enforce them.

### 4.5 Bootstrap and seed

`npm run db:post-install` (`src/db/post-install.ts`):

- Upserts the `business` singleton with defaults.
- Seeds one default location and the Cash payment label for a fresh business.
- Creates the Super Admin from `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD`.
- Creates the Owner from `OWNER_EMAIL` / `OWNER_PASSWORD`. The built-in credential fallback is tracked as B-15.

### 4.6 Database commands

| Command | Effect |
|---|---|
| `npm run db:schema` | Create collections and sync declared indexes. Existing undeclared indexes can be removed. |
| `npm run db:post-install` | Seed business, locations, Super Admin, Owner |
| `npm run db:setup` | `db:schema` then `db:post-install` |
| `npm run db:reset` | Drop every collection in the database (irreversible) |
| `npm run db:fresh` | Reset, schema, post-install |
| `npm run db:docs` | Regenerate `SCHEMA.md` |
| `npm run db:drop-legacy` | Remove old `customer`, `role`, `plan` collections |

`db:reset` and `db:fresh` destroy data. Use only on a disposable database.

---

## 5. Where to change what

| Need | File / place |
|---|---|
| Add a business field | `schemas/business.schema.ts` + `controllers/business.controller.ts` projection + `SCHEMA.md` regen |
| Add a collection | New `schemas/*.schema.ts`, export in `schemas/index.ts`, mount in `router/index.ts` |
| Add a route | `router/index.ts`; controller under `src/controllers/` |
| Change order math | `helper/order-totals.ts` (pure) plus tests |
| Change confirm/cancel/return | `helper/order-engine.ts` |
| Change auth | `helper/jwtTokenGenerater.ts`, `helper/auth.guard.ts`, `controllers/jwt_user.controller.ts` |
| Change role ceiling | `modules/role.definitions.ts` |
| Add a frontend page | `frontend/src/routes/`; TanStack regenerates `routeTree.gen.ts` |
| Change frontend API calls | `frontend/src/lib/api.ts` |
| Change DB connection | `backend/src/config/db/dbConfig.ts` |

---

## 6. Known structural drift

1. `dbConfig.ts` keeps `clientDbPrefix` from the removed per-tenant database model. It is unused.
2. `frontend/src` still has the customer-code tenant flow, `Customer` types, and calls to `/customers/*`, which the backend no longer exposes.
3. `SCHEMA.md` is generated, but its prose can lag the schema docblocks. Regenerate with `npm run db:docs` after schema edits.
4. The README describes a multi-tenant product while the backend is a single business. This is tracked as `BLOCK-01` in `TASK_PENDING.md`.
5. The legacy-drop helper can emit a local data backup. The tracked Atlas credentials and unsafe bootstrap default are listed in the [review findings](./E2E_REVIEW.md#findings).
6. Order, inventory and pricing invariants cross generic and dedicated write paths. See the [architecture follow-through](./E2E_REVIEW.md#architecture-and-security-follow-through).
