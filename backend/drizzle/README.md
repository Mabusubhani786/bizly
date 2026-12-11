# Bizly database layout

One PostgreSQL cluster hosts two kinds of application database.

| Database | Data it owns | Connection |
|---|---|---|
| `bizly` | Vendor and Owner directory, plans, provisioning state, and Super Admin accounts | Platform/operator connection |
| `bizly_vendor_<vendor UUID without hyphens>` | Business profile, tenant users, sessions, catalog, sales, stock, and tenant audit | Dedicated vendor login `bizly_app_<vendor-code>` |

The Owner and Staff of one vendor share its database. The parent directory stores the Owner's email and UUID for discovery. The corresponding tenant account uses that UUID. Credentials for tenant users belong in the tenant database, while the Super Admin credential stays in the parent.

## Parent and vendor provisioning

Configure `DATABASE_CLUSTER_URL` in the operator environment with the cluster's `postgres` database and a role with `CREATEDB`. Use a direct connection or the Supavisor session pooler. The normal API connection must use the dedicated vendor role and the vendor database name. Store its password outside the parent registry.

Run the parent setup and register an explicit plan from `backend/`. Optional `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` bootstrap the platform account.

```sh
npm run db:parent:setup
npm run db:parent:plan -- --code starter --name Starter --staff-limit 5 --location-limit 1
```

Before provisioning a vendor, create its dedicated login through the cluster admin connection and set its password securely. With `psql`, for a vendor with code `coffee_shop`:

```sql
CREATE ROLE bizly_app_coffee_shop LOGIN;
```

Use `\password bizly_app_coffee_shop` in `psql` to enter its password without putting it in the SQL text.

```sh
npm run db:vendor:provision -- --code coffee_shop --name "Coffee Shop" --plan starter \
  --owner-email owner@example.com --owner-name "Business Owner" --owner-phone "+919876543210" \
  --country IN --timezone Asia/Kolkata --currency INR --currency-exponent 2
```

The command reserves the vendor and unique Owner email in `bizly`, creates a database from `template0`, applies the trading migrations, and seeds the business profile, default location, Cash label, and invited Owner. It grants access to that vendor's database login and records database readiness. Repeat the same command to retry a failed step. Provisioning leaves the vendor Pending and the owner Invited. The activation email, password activation, and portal-wide tenant routing are subsequent application work. An existing database without this provisioner's ownership marker requires operator review before adoption.

On hosted Supabase, connect to these databases through PostgreSQL or Supavisor by database name. Supabase Dashboard, Auth and Data API integration stays tied to the default `postgres` database. The commands depend on the cluster role's ability to create databases. [Supavisor FAQ](https://supabase.com/kb/troubleshooting/supavisor-faq-YyP5tI) · [Supabase dashboard visibility](https://supabase.com/kb/troubleshooting/manually-created-databases-are-not-visible-in-the-supabase-dashboard-4415aa).

## Existing single-database setup

Bizly uses Drizzle and Postgres.js for all backend persistence. The runtime client uses the Supabase transaction pooler with prepared statements disabled. Keep connection strings in the ignored `backend/.env`.

In the Supabase Connect panel, copy the IPv4 **Transaction pooler** URI to `DATABASE_URL` and the **Direct connection** or **Session pooler** URI to `DATABASE_MIGRATION_URL`. Replace the database password placeholders with the URL-encoded password. Set `JWT_SECRET` for API sign-in and configure the Owner and Super Admin bootstrap emails and passwords to create local application accounts.

Run these commands from `backend/`.

```sh
npm ci
npm run db:setup
npm run db:postgres:check
npm start
```

`db:setup` applies migrations and seeds the singleton business, its default location, and any configured accounts. Rerunning it keeps existing passwords and business settings. Use `npm run db:postgres:generate` after editing [schema.ts](./schema.ts), then review the generated SQL before applying it.

The [schema reference](../../SCHEMA.md) lists the application tables. The existing API binds to one trading database per process. Parent migrations are generated with `npm run db:parent:generate` and are separate from the trading migrations. Legacy data requires a separate import and reconciliation before switching a live deployment.

[Supabase Drizzle setup](https://supabase.com/docs/guides/database/drizzle) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
