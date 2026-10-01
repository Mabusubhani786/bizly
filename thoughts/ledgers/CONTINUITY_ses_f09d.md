---
session: ses_f09d
updated: 2026-10-01T07:15:54.848Z
---

# Session Summary

## Goal
Maintain a structured MongoDB/Mongoose schema for the `bizly` database with singular `snake_case` collections, parent/customer-scoped data, explicit schema/seed/reset commands, and a seeded Super Admin.

## Constraints & Preferences
- Ponytail mode: **full** — minimum working changes, no speculative abstractions, no unnecessary dependencies, reuse existing code.
- Use Node 24; the repository `.nvmrc` requests Node 24.
- Do not create or restore unit tests; no test command is required.
- Do not add extra controllers or routes.
- Collection names must be singular `snake_case`, e.g. `user_auth_token`, `audit_event`.
- `bizly` is treated as the parent database.
- Parent collections to preserve during reset: `user`, `customer`, `role`, `user_auth_token`, `audit_event`.
- Database schema and seed must be explicit post-install commands; do not use an automatic npm `postinstall` hook that connects to MongoDB.
- Existing Mongoose/MongoDB functionality must be reused before adding code.
- Hardcoded bootstrap credentials are acknowledged as unsafe and marked with a `ponytail:` comment.

## Progress
### Done
- [x] Deleted `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/test/` and removed the `"test"` script from `backend/package.json`.
- [x] Removed unused `notDeleted` and `immutableDocumentOptions` exports from `shared/fields.ts`.
- [x] Replaced tenant terminology with customer:
  - `tenant_id` → `customer_id`
  - `tenantField()` → `customerField()`
  - `ref: "Tenant"` → `ref: "Customer"`
  - `tenants` → `customer`
- [x] Renamed `platform/tenant.schema.ts` to `platform/customer.schema.ts` and renamed related types/model identifiers.
- [x] Renamed `platform/session.schema.ts` to `platform/user-auth-token.schema.ts`, model `Session` to `UserAuthToken`, collection `sessions` to `user_auth_tokens`.
- [x] Added `platform/role.schema.ts` with `Role`, `ROLE_SCOPES`, `RoleScope`, role metadata, permissions, and customer scope.
- [x] Confirmed parent auth schemas include `user`, `user_auth_token`, `role`, and `audit_event`; `customer` is the top-level customer entity.
- [x] Added `/backend/src/db/schema.ts` to connect and call `syncIndexes()` on every registered model without inserting data.
- [x] Added `/backend/src/db/seed.ts` with idempotent `seedRoles()` and `seedSuperAdmin()` functions.
- [x] Seeded the configured Atlas database successfully:
  - `bizly@gmail.com`
  - password `bizly_786`
  - role `SUPER_ADMIN`
  - `customer_id: null`
  - `must_change_password: true`
- [x] Added structured npm commands:
  - `db:schema`
  - `db:seed`
  - `db:setup`
  - `db:reset`
  - `db:fresh`
- [x] Added `/backend/src/db/reset.ts` with explicit reset behavior and parent collection preservation.
- [x] Root-caused the reset issue: Mongoose `autoIndex` recreated dropped declared collections on the next connection, making dropping appear ineffective.
- [x] Updated reset behavior to empty declared non-parent collections and drop orphan collections in the prior implementation.
- [x] Updated collection names to singular form.
- [x] Updated collection names to snake_case in code:
  - `audit_event`
  - `import_batch`
  - `pricing_rule`
  - `stock_ledger`
  - plus the already-snake names
- [x] Updated `reset.ts` keep list to:
  - `user`
  - `customer`
  - `role`
  - `user_auth_token`
  - `audit_event`
- [x] Removed `db:reset:dry` from the intended command set in code, but the package script still needs removal.
- [x] Previously verified Node 24 TypeScript compilation and Mongoose model registration.
- [x] Previously verified live database reset behavior:
  - test `customer`, `order`, and `location` data was removed
  - orphan `jwt_auth` was dropped
  - `user` and `role` data survived
  - Super Admin password still verified

### In Progress
- [ ] Remove `"db:reset:dry": "tsx src/db/reset.ts --dry"` from `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/package.json`.
- [ ] Reconcile the latest request with the current reset implementation:
  - latest wording requests dropping all non-parent collections
  - current `reset.ts` empties declared collections and drops only orphans
  - a raw MongoDB reset without importing schemas would avoid Mongoose `autoIndex` recreating collections
- [ ] Run the final Node 24 verification after the remaining edits.
- [ ] Run `db:fresh` to migrate the live database from old plural/camelCase collection names to snake_case names.
- [ ] Verify the final live database has no legacy plural or camelCase collection names.

### Blocked
- No external blocker.
- One semantic conflict remains: dropping declared collections is undone when Mongoose models connect with `autoIndex`; the next implementation must either use raw MongoDB collection operations during reset or explicitly retain the current empty-not-drop behavior.

## Key Decisions
- **`bizly` is the parent database**: reset preserves five parent collections rather than a collection literally named `bizly`.
- **Customer replaces tenant**: customer-owned records use `customer_id`; platform records such as Super Admin, plans, and roles may have no customer scope.
- **Auth-token table is renamed, not duplicated**: `user_auth_token` replaces `sessions`.
- **Role collection mirrors code constants**: `/backend/src/modules/role.definitions.ts` remains the authority for legal role codes and permissions; `/backend/src/schemas/platform/role.schema.ts` is a database catalogue.
- **`tenant.*` RBAC identifiers remain unchanged**: they are persisted permission names, not schema fields.
- **Email is the login identifier**: no `username` field was added; the seeded identity uses `bizly@gmail.com`.
- **Password is hashed explicitly during seeding**: `updateOne()` bypasses Mongoose save hooks.
- **Seed is idempotent**: roles are upserted by role identity and the Super Admin by email.
- **Schema creation and seed data are separate**: `db:schema` writes no rows; `db:seed` inserts parent data.
- **No automatic database postinstall hook**: an actual npm `postinstall` connection can fail on fresh clones without `.env`; explicit commands are safer.
- **Singular snake_case collection naming**: all final collection declarations should use names such as `user`, `customer`, `user_auth_token`, and `audit_event`.
- **Reset must enumerate actual database collections**: model-only enumeration misses orphaned collections left by renames.
- **Reset currently preserves parent documents**: the existing Super Admin and role catalogue must survive reset.

## Next Steps
1. Edit `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/package.json` to remove `"db:reset:dry"`.
2. Decide and implement the literal reset behavior requested:
   - preferred root-cause approach: make `reset.ts` use MongoDB collection listing/dropping without importing `../schemas/index.ts`, so Mongoose `autoIndex` cannot recreate collections during the reset operation.
   - preserve `KEEP = ["user", "customer", "role", "user_auth_token", "audit_event"]`.
3. Keep `db:fresh` as the ordered post-install workflow:
   ```bash
   npm run db:reset && npm run db:schema && npm run db:seed
   ```
4. Search for old collection names and stale plural references:
   ```bash
   grep -rn "users\|roles\|customers\|auditEvent\|stockLedger\|pricingRule\|importBatch\|sessions\|jwt_auth" backend/src backend/package.json
   ```
5. Run Node 24 verification:
   ```bash
   source ~/.nvm/nvm.sh
   nvm use 24
   cd /Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend
   npx tsc -p tsconfig.json --noEmit
   ```
6. Run `npm run db:fresh` against the configured Atlas database.
7. Verify:
   - only `user`, `customer`, `role`, `user_auth_token`, and `audit_event` survive the reset phase
   - all final collection names are singular snake_case
   - no legacy `users`, `roles`, `customers`, `sessions`, `jwt_auth`, `auditEvent`, `stockLedger`, `pricingRule`, or `importBatch` collections remain
   - `user` contains the Super Admin
   - `role` contains the three canonical roles
   - `bizly_786` verifies against the stored bcrypt hash
8. Do not add tests, controllers, migrations for production data, or new dependencies unless explicitly requested.

## Critical Context
- Project root: `/Users/subhani/Desktop/Own-projects/developing_projects/bizly`
- Backend root: `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend`
- PRD: `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/proj_prd/Bizly_Product_Requirements_Specification.md`
- Configured database name is `bizly`.
- Final intended collection names are:
  ```text
  audit_event
  cancellation
  category
  counter
  customer
  import_batch
  job
  location
  menu
  notification
  order
  payment
  plan
  pricing_rule
  product
  return
  role
  stock_ledger
  user
  user_auth_token
  ```
- Parent collections that must survive reset:
  ```text
  user
  customer
  role
  user_auth_token
  audit_event
  ```
- Important identifiers:
  - `customerField()`
  - `Role`
  - `UserAuthToken`
  - `Customer`
  - `seedRoles()`
  - `seedSuperAdmin()`
  - `connectDB`
  - `hashPassword`
  - `verifyPassword`
  - `KEEP`
- `ROLE_DEFINITIONS` contains:
  - `SUPER_ADMIN`
  - `VENDOR_OWNER`
  - `VENDOR_STAFF`
- Live Super Admin seed:
  - email: `bizly@gmail.com`
  - password: `bizly_786`
  - role: `SUPER_ADMIN`
  - `customer_id: null`
  - `must_change_password: true`
- `db:seed` uses `$setOnInsert` for the Super Admin, so rerunning it does not reset an existing password.
- The live Atlas database was already modified during this session.
- No commit has been created.
- `backend/package.json` currently still contains `db:reset:dry`; this is the immediate pending edit.
- Existing Node 14 caused a `tsx` syntax failure; use Node 24.
- Existing seed verification uses `verifyPassword("bizly_786", storedPassword)`.
- A previous test insert hit `E11000` because `customer.owner_email` is uniquely indexed and multiple null values collided; this is an existing schema consideration.

## File Operations
### Read
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/package.json`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/config/db/dbConfig.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/controllers/jwt_user.controller.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/db/reset.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/helper/password.helper.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/modules/role.definitions.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/index.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/customer.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/tenant.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/user.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/session.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/user-auth-token.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/shared/fields.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/shared/immutable.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/test/schemas.test.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/proj_prd/Bizly_Product_Requirements_Specification.md`

### Modified
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/package.json`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/controllers/jwt_user.controller.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/db/reset.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/db/schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/db/seed.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/index.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/catalog/category.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/catalog/location.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/catalog/menu.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/catalog/product.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/ops/audit-event.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/ops/counter.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/ops/import-batch.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/ops/job.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/ops/notification.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/ops/stock-ledger.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/orders/cancellation.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/orders/order.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/orders/payment.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/orders/return.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/customer.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/plan.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/role.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/user-auth-token.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/user.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/pricing/pricing-rule.schema.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/shared/fields.ts`
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/seed.ts` (moved to `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/db/seed.ts`)
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/tenant.schema.ts` (renamed to `customer.schema.ts`)
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/src/schemas/platform/session.schema.ts` (renamed to `user-auth-token.schema.ts`)
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/test/role.definitions.test.ts` (deleted)
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/test/role.routes.test.ts` (deleted)
- `/Users/subhani/Desktop/Own-projects/developing_projects/bizly/backend/test/schemas.test.ts` (deleted)
