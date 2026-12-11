# Bizly PostgreSQL schema

The [parent schema](backend/drizzle/parent/schema.ts) belongs in `bizly`. It stores platform Super Admin accounts, plans, vendor metadata and database routing and readiness, and the globally unique vendor Owner email directory. It contains no catalog, order, or stock tables.

Each vendor database uses the [trading schema](backend/drizzle/schema.ts) and its [SQL migrations](backend/drizzle/migrations/). Vendor Owners and Staff use their vendor's database. See the [database setup](backend/drizzle/README.md) for the provisioning flow and connection details.

| Table | Purpose |
|---|---|
| `users` | Application accounts, role and location grants. JWT sessions continue using the account UUID. |
| `user_auth_tokens` | Hashed refresh tokens, expiry, revocation, and rotation history, linked to the account UUID. |
| `business` | Singleton trading profile, with location and manual payment labels. |
| `categories` | Display order, activation and soft deletion. Live names are unique. |
| `products` | Prices in minor units, stock balance and category references. Live SKUs are unique. |
| `menus` | Menu items, price overrides and publishing metadata. |
| `pricing_rules` | Versioned discounts, taxes and charges. Live names are unique within each rule kind. |
| `orders` | Drafts and sale history with line, applied-rule and payment snapshots. Order number, bill code and confirmation reference are unique when present. |
| `counters` | Number allocation for orders. |
| `stock_ledger` | Signed order movements with before/after stock balances. |
| `notifications` | Recipient-scoped messages and read timestamps. |
| `audit_events` | Actor, action, entity and before/after evidence. |

Scalar constraints and operational indexes live in PostgreSQL. Nested locations, sale lines, and related snapshots use typed JSONB. Confirm, cancel, and return update orders and stock within one transaction. All application tables have row-level security enabled. The Fastify backend connects through Postgres.js and is the application entry point.

Every application table has an auto-incrementing integer `id` and a separate unique `uuid`. It also has `created_time` and `updated_time` as timestamps with time zone, and `created_by` and `updated_by` as text with a default of `system`. Authenticated app writes use the account UUID as audit text. A database trigger maintains `updated_time` on updates.

`0000_initial_users` and `0001_backend_postgres` represent the previous schema. The pending `0002_record_identity_and_audit` migration preserves existing UUIDs, order and session references, timestamps, and the serial user IDs. New backend code expects this migration. Existing accounts and business data from a legacy deployment need a separate import and reconciliation before production cutover.
