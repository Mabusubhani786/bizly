# Bizly PostgreSQL schema

The [parent schema](backend/drizzle/parent/schema.ts) belongs in `bizly`. It stores Super Admins, plans, vendors, the unique Owner email directory, hashed activation links, lifecycle events, subscription payments, templates and content-free purge receipts. Each vendor registry row has a unique `organization_code` alongside its numeric ID and UUID. The registry maps the code to the vendor's database name and runtime role. Trading records live in the vendor databases.

The parent registry groups country, time zone, currency code, and currency exponent in `organization_details`. Provisioning uses these values to seed the vendor's `business` profile. The vendor profile stores its operating settings, contact information, tax details, receipt settings, and locations.

The parent `vendor_site` directory links each site to the vendor's Owner record and identifies it by the UUID of the matching tenant location. Provisioning and upgrades refresh the site's code, name, and active/default status. Vendor users and detailed site records live in the vendor databases.

`vendor.vendor_name` stores the physical PostgreSQL database name, such as `roastery_coffee_house`. New vendor codes are generated separately as eight characters with lowercase letters, digits, and at least one underscore. The parent `vendor_database_credential` stores the password-free PostgreSQL URL and the encrypted login password separately. The Owner's application password hash stays in the tenant's `user` table.

`bizly.public."user"` holds one `SUPER_ADMIN` account linked to the `platform` row in the parent `site` table. The `password` field stores the existing application password hash. Each vendor has its own `public."user"` table for Owner and Staff accounts. PostgreSQL derives `role_id` and `role_name` from `role_code` using the fixed PRD roles. The `user.role_id` foreign key references the local `role.id`. The parent catalog seeds Super Admin, and each vendor catalog seeds Vendor Owner and Vendor Staff. Role permissions come from the application definitions and per-user grants.

| Role ID | Role code | Role name |
|---|---|---|
| 1 | `SUPER_ADMIN` | Super Admin |
| 2 | `VENDOR_OWNER` | Vendor Owner |
| 3 | `VENDOR_STAFF` | Vendor Staff |

Each vendor database uses the [trading schema](backend/drizzle/schema.ts), the [workflow schema](backend/drizzle/workflow-schema.ts) and their [SQL migrations](backend/drizzle/migrations/). Vendor Owners and Staff use their vendor's database. See the [database setup](backend/drizzle/README.md) for the provisioning flow and connection details.

| Table | Purpose |
|---|---|
| `role` | Read-only role reference rows for the vendor. |
| `user` | Application accounts, role and location grants. JWT sessions continue using the account UUID. |
| `user_auth_token` | Hashed refresh tokens, expiry, revocation, and rotation history, linked to the account UUID. |
| `business` | Singleton trading profile with locations and `payment_methods` containing Cash, UPI and Card. Managed vendor databases store the same `organization_code` as the parent registry. |
| `category` | Display order, activation and soft deletion. Live names are unique. |
| `product` | Prices in minor units, stock balance and category references. Live SKUs are unique. |
| `menu` | Menu items, price overrides and publishing metadata. |
| `pricing_rule` | Versioned discounts, taxes and charges. Live names are unique within each rule kind. |
| `order` | Drafts and sale history with line, applied-rule and settlement snapshots. `receipt_code` is the unique QR lookup key. Order number, bill code and confirmation reference are unique when present. |
| `counter` | Number allocation for orders. |
| `stock_ledger` | Signed order movements with before/after stock balances. |
| `notification` | Recipient-scoped messages and read timestamps. |
| `audit_event` | Actor, action, entity and before/after evidence. |

| Tables | Workflow purpose |
|---|---|
| `location`, `workspace_snapshot` | Canonical locations and versioned offline workspace data. |
| `device`, `device_user` | Device approval, readiness, user and location access. |
| `sync_receipt`, `reconciliation_exception` | Durable intake, device order, replay and conflict handling, status and review evidence. |
| `stock_movement`, `stock_balance` | Per-location journal and projected balances, including physical counts. |
| `receipt_order`, `payment_record`, `order_reversal` | Receipt-to-order identity, linked device settlements and reversals. New settlements record Cash, UPI or Card. Historical labels and amounts are preserved. |
| `cash_session`, `cash_movement`, `daily_sale` | Drawer movements and close, and daily/location sale and reversal summaries. |
| `notification_outbox` | Recipient delivery schedule, attempts, delivery or terminal failure state, and last error code. |
| `realtime_outbox` | Tenant-local receipt status changes written in the receipt transaction, with location scope and a pending-publication index. |
| `import_batch`, `import_row`, `menu_publication` | Import history and revocable public menu versions. |

Table names are singular. Parent and vendor setup apply the Drizzle layout physically, with the sequence-backed `id` first, then domain fields, then `created_time`, `updated_time`, `created_by`, `updated_by`, and the unique `uuid`. The column reorder runs in one transaction per database after its schema migrations. It copies existing rows and restores sequences, constraints, indexes, triggers, row security, and grants. Tables already in order are skipped. `created_by` and `updated_by` default to `system`. The core trading tables use an update-time trigger and the workflow schema uses Drizzle update hooks.

Parent and vendor migrations are separate. The tenant workflow migration backfills valid legacy location UUIDs. Existing sale, stock and session data still need a cutover and reconciliation before using the new flow in production. Current migrations were exercised locally on disposable PostgreSQL. See the [database module](docs/modules/DATABASE.md) for verified flows and pending integration.
