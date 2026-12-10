# Bizly Schema Reference — Final (single-business)

| Item | Value |
|---|---|
| Status | Final design, replaces the multi-tenant `SCHEMA.md`. Updated with the client decisions in `Bizly_Pages_and_Menus_Final.md` |
| Based on | Previous `SCHEMA.md` (16 collections), PRD v1.1, Technology Stack (R-8, R-9), Implementation Plan v1.1 |
| Database | One MongoDB database: `bizly` |
| Collections | **12** (was 16) |

This file is hand-written design. `npm run db:docs` will overwrite it with generated output once the schemas under `backend/src/schemas/` are rewritten to match.

---

## 1. Design rules

1. **One database, no tenant key.** No `customer_id`, no parent/client split, no `useDb()`.
2. **Minimal fields.** A field exists only if a PRD requirement reads or writes it.
3. **Nest only when it earns it.** An embedded object `{}` is used only when it groups three or more fields. An array `[]` is used only for repeating data. Anything smaller stays a flat field.
4. **Embed what is read together and bounded** (order items, payments, returns). **Reference what is managed independently** (product, category, user).
5. **Foreign keys carry minimal data.** A reference is stored as `{ _id, name }`, so lists and bills render without a join. Nothing else from the target is copied.
6. **Money** is an integer in minor units, field names end in `_minor`. Rates are basis points, field names end in `_bps`. Never floats.
7. **Soft delete** is one boolean, `is_deleted`. Who and when live in `audit_event`.
8. **Timestamps** are `created_date` and `updated_date` on every mutable collection (Mongoose `timestamps` option). Immutable collections have `created_date` only.
9. **Ids** are ObjectIds, except the fixed `business` document and `counter` keys.

Unique names and SKUs use **partial unique indexes** filtered on `is_deleted: false`, so a deleted record does not block its name and restore can detect a conflict (EC-31).

---

## 2. Collections at a glance

| # | Collection | Docs | Holds | Embedded inside |
|---|---|---|---|---|
| 1 | `business` | exactly 1 | Profile and settings | `locations[]`, `payment_methods[]` |
| 2 | `user` | few | Owner and Staff logins | `locations[]`, `one_time_token{}` |
| 3 | `user_auth_token` | per device | Refresh-token sessions | none |
| 4 | `category` | many | Product categories | none |
| 5 | `product` | many | Sellable catalog and stock | `categories[]` |
| 6 | `menu` | few | Special menus, public QR token | `items[]` |
| 7 | `pricing_rule` | few | Discount, tax and charge rules | `targets[]`, `order_types[]` |
| 8 | `order` | many | Orders, bills, payments, cancellations, returns | `items[]`, `rules[]`, `totals{}`, `discount{}`, `payments[]`, `cancellation{}`, `returns[]` |
| 9 | `stock_ledger` | many | Immutable stock movements | none |
| 10 | `notification` | rolling | In-app alerts | none |
| 11 | `audit_event` | many | Immutable audit trail | none |
| 12 | `counter` | tiny | Order-number sequences | none |

### What changed from the old `SCHEMA.md`

| Old collection | Now | Why |
|---|---|---|
| `customer` | `business` (1 document) | The vendor record becomes a settings singleton. Lifecycle, plan, owner and purge fields are gone |
| `plan` | **Removed** | No plans in single-business |
| `role` | **Removed** | Roles are code constants (`role.definitions.ts`, plan D-10). The collection was only a mirror |
| `location` | `business.locations[]` | A few rows, always read with settings, referenced by id |
| `payment` | `order.payments[]` | One order has a few payments, always read with it |
| `cancellation` | `order.cancellation{}` | At most one per order |
| `return` | `order.returns[]` | Few per order. Embedding lets the "returned ≤ purchased" check be one atomic update |
| `user`, `user_auth_token`, `audit_event`, `category`, `product`, `menu`, `pricing_rule`, `order`, `stock_ledger` | Kept, trimmed | `customer_id` removed everywhere |
| (new) `notification` | Added | F-19 in-app alerts had no collection |
| (new) `counter` | Added | Atomic order-number sequence (RULE, F-12) |

Not created: `import_batch` (PRD marks it optional `[R]`) and `job` (no scheduler; purge is an operator task).

---

## 3. Collection definitions

`*` = required. `→` marks a foreign key. Types: `str`, `num`, `bool`, `date`, `id` (ObjectId).

### 3.1 `business` — one document

`_id` is the fixed string `"business"`. The bootstrap command creates it; the Owner edits it; it is never deleted.

| Field | Type | Notes |
|---|---|---|
| `name`* | str | Business name |
| `logo_url` | str | S3/CDN URL, never the image |
| `address`, `phone`, `email` | str | Receipt header data |
| `country`* | str | |
| `timezone`* | str | IANA name. All period boundaries use it |
| `currency_code`* | str | ISO 4217 |
| `currency_exponent`* | num | Minor-unit digits (2 for INR) |
| `tax_registration_number` | str | Optional |
| `receipt_header`, `receipt_footer` | str | |
| `week_starts_on` | num | `0` or `1`, default `1` |
| `negative_stock_policy` | str | `block` (default) or `allow` |
| `return_window_days` | num | Default `7` |
| `setup_completed` | bool | Gates ordering until wizard finishes |
| `payment_methods` | `[ ]` | `{ label*, is_active }`. Default `[{ label: "Cash", is_active: true }]`. Labels only, never processed |
| `locations` | `[ ]` | `{ _id, code*, name*, address, phone, is_default, is_active, is_deleted }`. At least one, at most **100**; exactly one default. `code` (e.g. `LOC01`) feeds order and bill codes |

Indexes: none beyond `_id`.

### 3.2 `user`

| Field | Type | Notes |
|---|---|---|
| `name`* | str | |
| `email`* | str | Lowercased, unique |
| `phone` | str | |
| `password`* | str | bcrypt hash |
| `role_code`* | str | `SUPER_ADMIN`, `VENDOR_OWNER` or `VENDOR_STAFF` |
| `status`* | str | `invited`, `active`, `deactivated` |
| `must_change_password` | bool | True for the bootstrapped Owner |
| `discount_limit_bps` | num | Default `0` (FR-019) |
| `discount_max_minor` | num | Optional cap in money; null = none |
| `revenue_visible` | bool | Default `false` |
| `permissions` | `[ ]` | Staff grants, from: `catalog.edit`, `inventory.adjust`, `order.edit`, `order.cancel`, `order.return`. Empty for Super Admin and Owner (they hold theirs by role) |
| `locations` | `[ ]` | `{ _id → business.locations, name }`. Staff only; empty for Super Admin and Owner |
| `failed_login_count`, `locked_until` | num, date | 5 failures → 15 min lock (FR-014) |
| `one_time_token` | `{ }` | `{ purpose: invite\|reset, hash, expires_at }`. Null when unused. Used for the Owner invite (created by Super Admin) and Staff invites. Replaces a token collection |

Indexes: `email` unique · `status`.

### 3.3 `user_auth_token`

One document per logged-in device. Only the hash of the refresh token is stored.

| Field | Type | Notes |
|---|---|---|
| `user_id`* | id → user | |
| `refresh_token_hash`* | str | |
| `device_info`, `ip_address` | str | |
| `is_revoked` | bool | |
| `refresh_expires_at`* | date | |
| `created_date` | date | |

Indexes: `refresh_token_hash` unique · `user_id` · `refresh_expires_at` **TTL** (`expireAfterSeconds: 0`, expired sessions delete themselves).

### 3.4 `category`

| Field | Type | Notes |
|---|---|---|
| `name`* | str | |
| `description` | str | |
| `display_order` | num | |
| `is_active` | bool | |
| `is_deleted` | bool | |

Indexes: `name` unique where `is_deleted: false` · `display_order`.

### 3.5 `product`

| Field | Type | Notes |
|---|---|---|
| `name`* | str | |
| `description`, `image_url` | str | |
| `sku` | str | Optional, unique among non-deleted |
| `price_minor`* | num | ≥ 0 |
| `categories` | `[ ]` | `{ _id → category, name }` |
| `is_available` | bool | Staff-toggleable. False hides it from ordering |
| `is_taxable` | bool | |
| `track_inventory` | bool | |
| `stock` | num | Running total. One business-wide pool (OQ-07) |
| `low_stock_threshold` | num | |
| `is_deleted` | bool | |

Indexes: `sku` unique, partial (`sku` is a string and `is_deleted: false`) · `categories._id` · `name`.

### 3.6 `menu`

| Field | Type | Notes |
|---|---|---|
| `name`* | str | |
| `description` | str | |
| `is_active` | bool | |
| `is_published` | bool | Public QR page is live |
| `public_token` | str | 24 random bytes, base64url. Null until published |
| `items` | `[ ]` | `{ product_id → product, name, price_minor }`. `price_minor` null means base price |
| `is_deleted` | bool | |

Indexes: `name` unique where `is_deleted: false` · `public_token` unique, partial (string).

The public response is built from an explicit allow-list (name, description, price, image), never by stripping fields from this document (F-23).

### 3.7 `pricing_rule`

One collection for discounts, taxes and charges.

| Field | Type | Notes |
|---|---|---|
| `kind`* | str | `discount`, `tax`, `charge` |
| `name`* | str | |
| `value_type`* | str | `percent` or `fixed` |
| `value`* | num | Basis points when `percent`, minor units when `fixed` |
| `scope` | str | Discounts only: `order` or `item` |
| `applies_to` | str | Taxes: `all`, `categories`, `products` |
| `targets` | `[ ]` | `{ _id, name }` of the categories or products when `applies_to` is not `all` |
| `order_types` | `[ ]` | Charges: `dine_in`, `take_away`. Default both |
| `is_inclusive` | bool | Taxes only |
| `is_taxable` | bool | Charges only |
| `is_auto_apply` | bool | |
| `is_active` | bool | |
| `version` | num | Bumped on edit. For audit, not recomputation (RULE-06) |
| `is_deleted` | bool | |

Indexes: (`kind`, `name`) unique where `is_deleted: false` · (`kind`, `is_active`).

### 3.8 `order`

The one rich document. Everything needed to reproduce a bill is inside it, so reads never join and later edits to products or rules cannot change a confirmed order (RULE-06, EC-07).

| Field | Type | Notes |
|---|---|---|
| `order_number` | str | Null while `draft`. Unique once set |
| `bill_code` | str | Null while `draft`. Encoded in the bill QR. Unique once set |
| `order_type`* | str | `dine_in` or `take_away` |
| `status`* | str | `draft`, `confirmed`, `completed`, `cancelled`, `partially_returned`, `fully_returned` |
| `payment_status` | str | `unpaid`, `partial`, `paid` |
| `location`* | `{ }` | `{ _id → business.locations, name }` |
| `created_by`* | `{ }` | `{ _id → user, name }` |
| `menu` | `{ }` | `{ _id → menu, name }`. Null if no special menu |
| `table_ref`, `note` | str | Optional |
| `customer_name`, `customer_phone` | str | Optional |
| `currency_code`, `currency_exponent` | str, num | Snapshot at confirmation (EC-17) |
| `items` | `[ ]` | See below |
| `rules` | `[ ]` | Snapshot of applied rules: `{ rule_id, kind, name, value_type, value, is_inclusive, amount_minor }` |
| `discount` | `{ }` | `{ type, value, rule_id, limit_bps }`. `limit_bps` is the actor's limit at confirmation. Null if none |
| `totals` | `{ }` | `{ subtotal_minor, discount_minor, taxable_base_minor, tax_minor, charge_minor, rounding_minor, grand_minor }` (RULE-03) |
| `payments` | `[ ]` | `{ method, amount_minor, change_minor, reference, is_pay_later, by: { _id, name }, at }`. Append-only, at most **20** |
| `cancellation` | `{ }` | `{ reason_code, reason_note, by: { _id, name }, at, refund_due_minor, refund_settled_at }`. Null unless cancelled |
| `returns` | `[ ]` | `{ _id, at, by: { _id, name }, reason_note, items: [{ item_id, name, qty, restock, refund_minor }], refund_minor, refund_settled_at }`. Append-only, at most **20** |
| `refund_pending` | bool | True while any refund is unsettled. Drives the filter and the daily reminder |
| `idempotency_key` | str | Unique once set (FR-035) |
| `confirmed_at`, `completed_at` | date | |

**`items[]`** entry: `{ _id, product_id → product, name, qty, unit_price_minor, discount_minor, tax_minor, total_minor, returned_qty }`. `name` and price are snapshots. `returned_qty` is incremented with a guard so over-returns are impossible (AC-26). Per-line discount and tax make proportional refunds reproducible (EC-08).

Indexes:
- `order_number` unique, partial (string)
- `bill_code` unique, partial (string)
- `idempotency_key` unique, partial (string)
- (`status`, `confirmed_at` desc)
- (`location._id`, `confirmed_at` desc)
- (`created_by._id`, `created_date` desc), also serves held drafts
- `returns.at` (analytics attribute returns to the period they occur, RULE-07)
- `refund_pending`, partial (`true`)

### 3.9 `stock_ledger`

Append-only. A correction is a new opposing entry, never an edit (FR-044).

| Field | Type | Notes |
|---|---|---|
| `product`* | `{ }` | `{ _id → product, name }` |
| `delta`* | num | Signed |
| `before`*, `after`* | num | |
| `reason`* | str | `opening_stock`, `order_confirmed`, `order_edited`, `order_cancelled`, `return_restocked`, `manual_adjustment`, `import` |
| `note` | str | |
| `order_id` | id → order | When the movement comes from an order |
| `actor`* | `{ }` | `{ _id → user, name }` |
| `created_date` | date | |

Indexes: (`product._id`, `created_date` desc) · `order_id`.

### 3.10 `notification`

| Field | Type | Notes |
|---|---|---|
| `user_id`* | id → user | Recipient. One document per recipient |
| `type`* | str | `low_stock`, `out_of_stock`, `order_cancelled`, `refund_due` |
| `text`* | str | |
| `ref` | `{ }` | `{ kind, id }` of the target (product or order) for deep links |
| `read_at` | date | |
| `created_date` | date | |

Indexes: (`user_id`, `read_at`, `created_date` desc) · `created_date` **TTL** 90 days `[A]`.

### 3.11 `audit_event`

Never edited and never expired. Retained indefinitely (client decision; 24 months is the minimum). Any archive is an operator task.

| Field | Type | Notes |
|---|---|---|
| `actor`* | `{ }` | `{ _id → user, name, role }` |
| `action`* | str | e.g. `owner.create`, `owner.reset`, `order.cancel`, `price.change`, `permission.change`, `stock.adjust`, `record.restore`, `auth.login` |
| `entity`* | `{ }` | `{ type, id }` |
| `before`, `after` | mixed | Free-form evidence of the change |
| `ip_address` | str | |
| `created_date` | date | |

Indexes: `created_date` desc · (`actor._id`, `created_date` desc) · (`entity.type`, `entity.id`). No TTL.

### 3.12 `counter`

| Field | Type | Notes |
|---|---|---|
| `_id` | str | `order:<location_code>:<yyyymmdd>` in the business timezone |
| `seq`* | num | Incremented atomically with `$inc` inside the confirm transaction |

---

## 4. Foreign keys and the minimal data kept

| From | Field | Points to | Data stored beside the id | Updated on rename? |
|---|---|---|---|---|
| `user` | `locations[]` | `business.locations` | `name` | Yes |
| `product` | `categories[]` | `category` | `name` | Yes |
| `menu` | `items[]` | `product` | `name`, `price_minor` override | `name` yes |
| `pricing_rule` | `targets[]` | `category` / `product` | `name` | Yes |
| `order` | `location`, `created_by`, `menu` | location, user, menu | `name` | **Never** (historical) |
| `order` | `items[].product_id` | `product` | `name`, price, discount, tax | **Never** |
| `stock_ledger` | `product`, `actor` | product, user | `name` | **Never** |
| `stock_ledger` | `order_id` | `order` | none | n/a |
| `notification` | `user_id`, `ref` | user, product/order | `kind` | n/a |
| `audit_event` | `actor`, `entity` | user, any | `name`, `role`, `type` | **Never** |
| `user_auth_token` | `user_id` | `user` | none | n/a |

**Rename rule.** Live documents (first four rows) are updated by the service in the same transaction as the rename, using one `updateMany`. Historical documents are snapshots and are never rewritten, which is what keeps bills and audit evidence true.

**Delete rule.** A category, product, menu, rule or location is only ever soft-deleted, so these references never dangle. Hard deletion happens only through the operator-run purge (FR-058).

---

## 5. Atomic operations (MongoDB transactions)

| Operation | Writes inside one `withTransaction` |
|---|---|
| **Confirm order** | `counter` `$inc` → order number and bill code · `product` conditional decrement (`stock >= qty`, or unconditional when policy is `allow`) · `stock_ledger` rows · `order` draft → confirmed with snapshots · `audit_event` · `notification` if a threshold is crossed |
| **Edit order** | `order` recompute · `product` stock delta · `stock_ledger` · `audit_event` |
| **Cancel order** | `order` status, `cancellation{}`, `refund_pending` · `product` stock restored · `stock_ledger` · `audit_event` · `notification` to Owner if cancelled by Staff |
| **Return** | `order` `$push` to `returns[]` with guarded `items.$[i].returned_qty` increment, status update · `product` stock if `restock` · `stock_ledger` · `audit_event` |
| **Import** | Upserts to `category`, `product`, `menu`, or stock fields, plus `stock_ledger` rows (`import`) |

Idempotency is the unique `order.idempotency_key` index: a duplicate key returns the existing order, with no separate table.

---

## 6. Enums

| Enum | Values |
|---|---|
| `role_code` | `SUPER_ADMIN`, `VENDOR_OWNER`, `VENDOR_STAFF` |
| `user.status` | `invited`, `active`, `deactivated` |
| `order.status` | `draft`, `confirmed`, `completed`, `cancelled`, `partially_returned`, `fully_returned` (add `preparing`, `ready` in Phase 2, A-07) |
| `order.payment_status` | `unpaid`, `partial`, `paid` |
| `order_type` | `dine_in`, `take_away` |
| `pricing_rule.kind` | `discount`, `tax`, `charge` |
| `pricing_rule.value_type` | `percent`, `fixed` |
| `stock_ledger.reason` | `opening_stock`, `order_confirmed`, `order_edited`, `order_cancelled`, `return_restocked`, `manual_adjustment`, `import` |
| `notification.type` | `low_stock`, `out_of_stock`, `order_cancelled`, `refund_due` |

---

## 7. Deliberately left out (add when the PRD confirms)

| Left out | Reason |
|---|---|
| `category.parent_id` | Sub-categories are an `[A]` assumption (OQ-06) |
| `product.barcode`, variants, add-ons | Not in the PRD (OQ-06) |
| `menu` schedule, order-type applicability | Deferred in the plan; F-10 assumption |
| `menu.image_url` | Not required by F-10 |
| Per-location stock | OQ-07; would need a stock collection keyed by (product, location) |
| `import_batch` | Optional `[R]` |
| `order` `preparing` / `ready` | Optional states, A-07 |
| `created_by` / `updated_by` on catalog records | Covered by `audit_event` |

---

## 8. Migration from the current code

| Area | Action |
|---|---|
| `src/schemas/parent/` and `src/schemas/client/` | Merge into one `src/schemas/` registry on the default connection |
| `customer`, `plan`, `role`, `location`, `payment`, `cancellation`, `return` schema files | Delete |
| Every `customer_id` field and `{ customer_id, … }` index | Remove. Rebuild indexes from §3 |
| `User` | Role codes stay `SUPER_ADMIN`, `VENDOR_OWNER`, `VENDOR_STAFF`. Replace `first_name` / `middle_name` / `last_name` with `name`. Add `locations[]`, `one_time_token`. Drop `activated_at`, `deactivated_at`, `created_by`, `updated_by`, `last_login_at` |
| `Product.price` | Rename to `price_minor`. Drop `barcode`, `is_active`, `deleted_at`, `deleted_by`. Add `categories[]` snapshots |
| `Menu` | Drop schedule fields and `image_url`. Items gain `name` |
| `Order` | Fold in payments, cancellation and returns. Rename money fields into `totals{}` |
| `client-db.ts`, `provisionClientDb()`, `db:client` script | Delete |
| `db:schema` | Now applies all 12 collections to the one database |
| `db:post-install` | Becomes the bootstrap command: `business` document, default location, **Super Admin** (credentials from secret config). The Super Admin then creates the Owner in the app |
| `db:reset` | Today it keeps `user`, `role`, `customer`, `user_auth_token`, `audit_event`, `plan`. New keep-list: `business`, `user`, `user_auth_token`, `audit_event`. Everything else is dropped. `audit_event` survives a reset, matching the no-expiry decision |

Because no vendor data exists yet (STATUS.md: client collections are schema only), the migration is a rewrite, not a data move. `db:fresh` rebuilds.

---

## 9. Decisions (closed)

| # | Item | Decision |
|---|---|---|
| 1 | Payments and returns inside `order` | Accepted. Service rejects more than 20 payments or 20 returns per order |
| 2 | Locations inside `business` | Accepted. Cap of 100 locations |
| 3 | `audit_event` TTL | Removed. Retained indefinitely, 24 months minimum |
| 4 | Name propagation | `{ _id, name }` kept. Live documents updated on rename, historical ones never |
| 5 | Driver | Mongoose (plan D-1). Technology Stack to be amended |

Full reasoning is in `Bizly_Pages_and_Menus_Final.md` §1.
