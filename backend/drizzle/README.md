# Supabase Postgres setup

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

The [schema reference](../../SCHEMA.md) lists the 12 application tables. The pending `0002_record_identity_and_audit` migration adds a sequence-backed `id`, a separate `uuid`, and common audit fields to every application table. The updated backend requires that schema before startup. Legacy data requires a separate import and reconciliation before switching a live deployment.

[Supabase Drizzle setup](https://supabase.com/docs/guides/database/drizzle) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
