# Bizly PostgreSQL schema

The [parent schema](backend/drizzle/parent/schema.ts) belongs in `bizly`. It stores Super Admins, plans, vendors, the unique Owner email directory, hashed activation links, lifecycle events, subscription payments, templates and content-free purge receipts. It contains no catalog, order, or stock tables.

Each vendor database uses the [trading schema](backend/drizzle/schema.ts), the [workflow schema](backend/drizzle/workflow-schema.ts) and their [SQL migrations](backend/drizzle/migrations/). Vendor Owners and Staff use their vendor's database. See the [database setup](backend/drizzle/README.md) for the provisioning flow and connection details.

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

| Tables | Workflow purpose |
|---|---|
| `locations`, `workspace_snapshots` | Canonical locations and versioned offline workspace data. |
| `devices`, `device_users` | Device approval, readiness, user and location access. |
| `sync_receipts`, `reconciliation_exceptions` | Durable intake, device order, replay and conflict handling, status and review evidence. |
| `stock_movements`, `stock_balances` | Per-location journal and projected balances, including physical counts. |
| `receipt_orders`, `payment_records`, `order_reversals` | Receipt-to-order identity, linked payment entries and reversals. |
| `cash_sessions`, `cash_movements`, `daily_sales` | Drawer movements and close, and daily/location sale and reversal summaries. |
| `notification_outbox`, `import_batches`, `import_rows`, `menu_publications` | Business event delivery, import history and public menu versions. |

Every application table has an auto-incrementing integer `id`, a separate unique `uuid`, and time-zone-aware `created_time` and `updated_time`. `created_by` and `updated_by` are text and default to `system`. Application writes can set actor UUIDs as text. The existing trading tables use an update-time trigger and the workflow schema uses Drizzle update hooks.

Parent and vendor migrations are separate. The tenant workflow migration backfills valid legacy location UUIDs. Existing sale, stock and session data still need a cutover and reconciliation before using the new flow in production. Current migrations were exercised locally on disposable PostgreSQL. See the [database module](docs/modeule/DATABASE.md) for verified flows and pending integration.
