# Bizly database layout

One PostgreSQL cluster hosts two kinds of application database.

| Database | Data it owns | Connection |
|---|---|---|
| `bizly` | Vendor and Owner directory, Super Admins, plans, activation, subscription payment and lifecycle history | Platform/operator connection |
| Vendor database named after the business | Business, tenant users, devices, catalog, sync receipts, sales, stock, drawers, reports and audit | Dedicated vendor login `bizly_app_<vendor_name>` |

The Owner and Staff of one vendor share its database. The parent directory stores the Owner's email and UUID for discovery. The corresponding tenant account uses that UUID. Credentials for tenant users belong in the tenant database, while the Super Admin credential stays in the parent.

## Consolidated SQL

| File | Database structure |
|---|---|
| [parent.sql](./parent.sql) | Platform users and sessions, vendor registry and sites, plans and subscriptions, activation, images, lifecycle, and platform jobs |
| [vendor.sql](./vendor.sql) | The schema shared by every vendor, including users, locations, catalog, orders, payments, inventory, devices, cash sessions, reporting, and audit |

Each file contains the current table definitions, types, defaults, indexes, and row-level security settings. Primary keys, unique constraints, checks, and foreign keys appear inside their `CREATE TABLE` definitions. Tables are ordered so referenced tables exist before their foreign keys are declared. To regenerate the files after a Drizzle migration, run these commands from `backend/` with PostgreSQL 19 tools. Set `PG_BIN` if the binaries are outside the path returned by `pg_config --bindir`.

```sh
npm run db:sql:export
npm run db:sql:export -- --check
```

The exporter applies the Drizzle migrations and column layout in a disposable local cluster, restores each SQL file into an empty database, and compares the restored schema with the source. The files contain schema only. Application provisioning handles data seeds, migration tracking, per-vendor roles, and runtime grants. Continue using the existing Drizzle commands to install or upgrade application databases. The [Supabase Realtime policy](../supabase/realtime.sql) runs in its dedicated Realtime database.

## Check organization connections

Run these commands from `backend/` using `DATABASE_URL` and the `VENDOR_DB_ENCRYPTION_KEY` used during provisioning.

```sh
npm run db:connections:check
npm run db:connections:check -- --organization <organization_code>
```

The check reads `bizly.public.vendor` and verifies each ready vendor through its stored login. It checks the connected PostgreSQL database, runtime role and `business.organization_code`. The output lists the organization code, database name, connection result and registry status. All checks are read-only. Vendors that are still provisioning or have been purged are skipped. With an explicit organization code, a skipped or failed check returns a nonzero exit status.

Backend modules can open one `connectOrganizationDatabases()` instance and use `withOrganization(organizationCode, callback)` to query a verified vendor database. The callback owns the lifetime of the vendor connection and the instance should be closed at shutdown. Authenticate the caller and verify organization access before using the callback for an HTTP request.

Set `BIZLY_DATABASE_MODE=registry` and `DB_NAME=bizly` in `backend/.env` to run the multi-organization API with `npm run dev`. Keep `DATABASE_URL` set to the Supabase base URL. Startup reads the organization registry from `DB_NAME` and verifies each ready vendor database with its dedicated login. Each vendor client can reuse one connection and release it while idle. The API opens newly provisioned organizations on demand and closes all clients at shutdown.

An organization signs in with `POST /api/v1/auth/sign-in` and a JSON body such as `{"organization_code":"your_code","email":"owner@example.com","password":"your account password"}`. The required code can also be sent in `X-Organization-Code`. After sign-in, the signed token selects the database. Switching organizations requires signing in to the other organization.

The parent `bizly.public.vendor_database_credential` stores the vendor's password-free `connection_url` and its encrypted `password_encrypted` separately. The backend validates the stored URL against the configured cluster, database name and runtime role before attaching the decrypted password. API responses omit connection credentials. `npm run db:parent:setup` applies the parent migration and backfills missing URLs for registered vendors. Until the parent migration is applied, the backend builds each vendor URL from the existing registry record and encrypted password.

The API formats development console logs with `pino-pretty`, including local timestamps. Development is the default when `NODE_ENV` is unset. Set `NODE_ENV=production` for JSON output or `NODE_ENV=test` to disable the logger. With `LOG_LEVEL=info`, startup logs the registry result, each vendor connection result, and verified and failed totals. Connection logs omit passwords, query options, and fragments. Successful vendor records include the organization code, database name, role, lifecycle status and verification time. Set `LOG_LEVEL=debug` to also see successful organization routing by request ID.

## Parent and vendor provisioning

Vendor migration `0007_receipt_settlement_delivery` assigns QR receipt codes, creates the real-time outbox and adds notification failure tracking. Vendor migration `0008_restore_manual_payment_methods` gives existing and new profiles the three fixed options Cash, UPI and Card. Historical payment records retain their values. The parent schema needs no migration for these changes.

To record an already received payment on an order created through REST, send `POST /api/v1/orders/:id/payments` with `{"method":"UPI"}` and an authorized vendor session. It records the outstanding balance and returns the order with `payment_status` set to `paid`. For a device-created sale, submit a `settlement` receipt with `orderUuid` and `method` instead.

The setup commands use `DATABASE_URL` and switch Supabase shared transaction pooler URLs to session port `5432` internally. The setup role needs `CREATEDB`.

To set up the parent and three sample vendors together, set `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, and `VENDOR_DB_ENCRYPTION_KEY` in `backend/.env` and run this from `backend/`. Generate the key with `openssl rand -hex 32` and keep it in the deployment's secret store.

```sh
npm run db:post-install
```

Post-installation also creates and verifies the private `bizly` bucket when Supabase Storage is configured. Database-only installs skip bucket setup. Run `npm run storage:setup` from `backend/` to set up just the bucket.

For a local demo, set `DATABASE_URL` to a loopback PostgreSQL server and set `SUPER_ADMIN_EMAIL` and `VENDOR_DB_ENCRYPTION_KEY`. Run `npm run db:post-install -- --local-demo`. The installer activates the sample vendors and configures the Super Admin and sample Owner and Staff accounts with the shared password `Bizly_786!`, stored as bcrypt hashes. Vendor sign-in takes the organization code and a username such as `roastery_coffee_house_owner` or `roastery_coffee_house_staff`. The parent account's database username is `super_admin`.

For an existing demo cluster, run `npm run db:passwords:demo` from `backend/`. It sets the same demo password for every `public."user"` row in the `bizly` parent and registered vendor databases reached through `DATABASE_URL`, and verifies the stored bcrypt hashes. Account and vendor statuses are preserved, so an invited user still needs activation.

In registry mode, verify a vendor code with `POST /api/v1/auth/verify-customer-code` and a `customer_code` field. On success, send that code with `password` and either `user_name` or `email` to `POST /api/v1/auth/sign-in`. The JWT pair carries the resolved vendor code in `organization_code`, and refresh uses that signed claim. The browser verifies the code before showing the vendor credentials form at `/<customer_code>/sign-in`.

The Super Admin signs in at `/platform` in the browser or posts `password` and either `user_name` or `email` to `/api/v1/platform/auth/sign-in`. This endpoint rejects customer and organization codes and issues a platform JWT without a vendor claim. Use the token with `GET /api/v1/platform/auth/me`. Sign in again after it expires.

[post-install.json](./post-install.json) defines the starter plan, shared setup defaults, and the vendors to provision or migrate. Edit its `vendors` array to choose the targets. Each entry has a business name, optional description, and Owner email and phone. Override the shared regional defaults with an entry's `organization_details`, or supply its existing `organization_code` when an earlier installation used a different database name. The installer validates the complete JSON before changing any database, then runs the parent and trading Drizzle SQL migrations for the listed targets. Existing vendors outside the list are skipped.

Roastery Coffee House, Chutneys, and MSR Supermarket each get an invited Vendor Owner and Vendor Staff account in their own database. Staff start with no optional permissions, a zero discount limit, and revenue visibility off. `bizly.public.user` holds the single Super Admin account. Vendor accounts use the PRD roles in their own databases. The installer prints each organization code, database name, and runtime role. The operator needs `CREATEDB` and permission to create missing login roles. Rerunning preserves existing passwords and permissions.

The registry's `vendor_name` is the PostgreSQL database name. New names use lowercase words separated by underscores, such as `roastery_coffee_house`. Provisioning generates a separate unique eight-character `organization_code` with lowercase letters, digits, and at least one underscore. The migration preserves existing database names and codes. The parent stores Owner contacts in `vendor_owner` and the encrypted database password in `vendor_database_credential`. Listing and provisioning commands print no passwords.

`bizly.public.vendor_site` holds the site directory linked to the vendor's Owner record. It stores the tenant location UUID, site code, name, and status. Detailed location and user records stay in the vendor database. Provisioning and upgrades refresh the parent site directory from the vendor's normalized locations.

Run `npm run db:vendor:list` from `backend/` to see each vendor's database name, organization code, database status, and runtime role. Apply pending Drizzle migrations to one ready vendor with `npm run db:vendor:migrate -- --database <database_name>`. This command verifies the registry and vendor database identity and leaves its account, plan and profile data in place. Provisioning copies the parent code to `public.business.organization_code` in the vendor database and enforces the match. Re-run provisioning with `--upgrade` to backfill an existing managed vendor. Use `--code` to look up a vendor whose existing database name differs from the current naming convention. Standalone trading databases can leave the field empty.

The parent keeps the vendor name, routing, plan, lifecycle, and a compact `organization_details` field for provisioning defaults. The detailed operating profile stays in the vendor's `public.business` table. The parent migration moves existing country, time zone, and currency fields into `organization_details` before removing the old columns.

The post-install file includes a description for each demo vendor. For an individual vendor, pass `--business-description` to seed `public.business.business_description` from the parent defaults. Use `--upgrade` for an existing vendor. The business settings API can edit the vendor's description, and provisioning preserves any description already present.

### Vendor images

Set `SUPABASE_URL` in the backend environment for both the API and the platform worker. For REST-only storage, set `SUPABASE_STORAGE_SECRET_KEY` to a Supabase secret key or legacy service-role key. The browser uses Bizly's API and its existing session. Apply the parent migration and upgrade existing vendor databases before using the new profile and image routes.

To enable S3 for uploads, signed previews, and purge, enable the S3 protocol under Storage → Configuration in Supabase and set `SUPABASE_S3_ACCESS_KEY_ID` and `SUPABASE_S3_SECRET_ACCESS_KEY` from an S3 access key pair. The endpoint and region are set in [the environment example](../.env.example). With S3 configured, the REST secret is optional. When both S3 credentials are blank, Bizly uses the Storage REST API. [Supabase S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication)

The parent `images` table records each upload's bucket, object path, stable URL, image type, and associated entity UUID. Profile and product records keep the selected image's URL. The application verifies the vendor before issuing a short-lived signed preview URL.

All new uploads use the private `bizly` bucket. Post-installation and `npm run storage:setup` create it if needed and reject an existing public bucket. Uploads also verify that the bucket is private before writing a file. Bizly accepts JPEG, PNG, and WebP files up to 5 MiB. A Storage REST key lets the setup commands enforce those restrictions at the bucket level and preserve stricter existing limits. With S3 credentials alone, Bizly enforces the limits in its upload API. [Supabase bucket limits](https://supabase.com/docs/guides/storage/uploads/file-limits)

| Image | Path inside `bizly` |
| --- | --- |
| Logo, owner photo, background | `parent/<vendor_name>/profile_images/<logo\|owner\|background>/<file>` |
| Staff photo | `child/<vendor_name>/profile_images/staff/<staff_uuid>/<file>` |
| Product image | `child/<vendor_name>/menu_items/<category_uuid>/<product_uuid>/<file>` |

The vendor folder uses the stable database name. Uncategorized products use `uncategorized` as the category folder. Existing images keep their recorded bucket and path for previews and purge.

Run the parent setup and register an explicit plan from `backend/`. Optional `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` bootstrap the platform account.

Parent setup and vendor provisioning apply [the physical column layout](./reorder-columns.sql) after the Drizzle migrations. Tables already in order are skipped. Reordering an existing layout copies rows while holding exclusive locks. Run it with trading clients disconnected. Unexpected external dependencies stop the reorder and roll back that database's table changes. Each database is handled separately.

```sh
npm run db:parent:setup
npm run db:parent:plan -- --code starter --name Starter --staff-limit 5 --location-limit 1
```

Provision each vendor with its organization code. The command creates its dedicated login with a generated password if missing, which requires permission to create roles. To adopt an existing login, pass `--upgrade --password-stdin` and pipe its current password from your secret store. Provisioning verifies the password before storing it. For a legacy login that has no password, set one through your PostgreSQL admin connection before running the upgrade. Keep the encryption key available when restoring the parent database.

```sh
npm run db:vendor:provision -- --name "Coffee Shop" --plan starter \
  --owner-email owner@example.com --owner-name "Business Owner" --owner-phone "+919876543210" \
  --country IN --timezone Asia/Kolkata --currency INR --currency-exponent 2
```

The command reserves the vendor and unique Owner email in `bizly`, creates a database from `template0`, applies the trading migrations, and seeds the business profile, default location, Cash label, and invited Owner. It grants access to that vendor's database login and records database readiness. Repeat the same command to retry a failed step. Provisioning leaves the vendor Pending and the owner Invited. The database service can issue and redeem a hashed activation token. Delivery and portal routing still need application integration. Pass `--upgrade` with the same vendor registration to apply reviewed trading migrations and refresh grants for a ready database. An existing database without this provisioner's ownership marker requires operator review before adoption.

On hosted Supabase, connect to these databases through PostgreSQL or Supavisor by database name. Supabase Dashboard, Auth and Data API integration stays tied to the default `postgres` database. The commands depend on the cluster role's ability to create databases. [Supavisor FAQ](https://supabase.com/kb/troubleshooting/supavisor-faq-YyP5tI) · [Supabase dashboard visibility](https://supabase.com/kb/troubleshooting/manually-created-databases-are-not-visible-in-the-supabase-dashboard-4415aa).

## Existing single-database setup

Bizly uses Drizzle and Postgres.js for all backend persistence. The runtime client uses the Supabase transaction pooler with prepared statements disabled. Keep connection strings in the ignored `backend/.env`.

In the Supabase Connect panel, copy the IPv4 **Transaction pooler** URI to `DATABASE_URL` and the **Direct connection** or **Session pooler** URI to `DATABASE_MIGRATION_URL`. Replace the database password placeholders with the URL-encoded password. Set `JWT_SECRET` for API sign-in. Vendor provisioning creates invited Owners, and parent setup bootstraps Super Admins in `bizly`.

Run these commands from `backend/`.

```sh
npm ci
npm run db:setup
npm run db:postgres:check
npm start
```

`db:setup` applies migrations and seeds the singleton business and its default location. Rerunning it keeps existing business settings and accounts. Use `npm run db:postgres:generate` after editing [schema.ts](./schema.ts) or [workflow-schema.ts](./workflow-schema.ts), then review the generated SQL before applying it.

## Super Admin workspace and worker

In registry mode, the platform sign-in is at `/platform`. Apply the parent migration with `npm run db:parent:setup` before starting the revised API. Sign in again after upgrading so the API can issue a revocable platform session.

Run `npm run platform:worker` from `backend/` as a separate process. Use an operator cluster connection in `PLATFORM_WORKER_DATABASE_URL` for provisioning and purge, and the same `VENDOR_DB_ENCRYPTION_KEY` as the API. Set `PLATFORM_FRONTEND_ORIGIN` to the frontend origin and configure `PLATFORM_SMTP_URL` and `PLATFORM_SMTP_FROM`. If vendor files are stored locally, point `PLATFORM_VENDOR_FILES_ROOT` to the root whose immediate subdirectories are vendor UUIDs. Overview shows the worker heartbeat, job outcomes, and aggregate activity.

## Local verification

From `backend/`, run `npm run test:platform` against a disposable loopback PostgreSQL cluster with captured SMTP. Set `PG_BIN` for PostgreSQL outside `pg_config`'s search path. Set `BIZLY_PLATFORM_BROWSER=1` to also run Playwright, and optionally set `BIZLY_CHROME_EXECUTABLE` to use an installed Chrome executable.

From `backend/`, run `npm run test:db:workflows` with local PostgreSQL binaries installed. Set `PG_BIN` to their directory if `pg_config --bindir` does not find them. Set `BIZLY_TEST_PORT` if 41092 is occupied. The command initializes a fresh loopback cluster, provisions two vendors, checks isolation and exercises the PRD database workflows. It stops the cluster and prints its temporary directory for inspection. It uses the scratch connection for migrations and fixture writes.

The database entry points resolve the vendor from the parent registry and validate the actual database and login. Device receipt intake and business application are separate durable operations. See the [E2E guide](../../docs/E2E_REVIEW.md) for coverage of connected checkout, device sync and the remaining browser acceptance checks.

The [schema reference](../../SCHEMA.md) lists the application tables. In registry mode, each vendor session resolves its own trading database. Parent migrations are generated with `npm run db:parent:generate` and are separate from the trading migrations. Legacy data requires a separate import and reconciliation before switching a live deployment.

## Drop or clear Bizly databases

Run these commands from `backend/`. They use `DATABASE_URL` with the same session-mode selection as provisioning. The connected role must own the targets. Stop the application and disconnect clients before confirming. For a preview, omit `--confirm`. The preview prints the server address and target database names.

```sh
# Replace this example with the exact target name.
database=roastery_coffee_house

# Clear all application data in one database and reset its ID sequences.
npm run db:clear -- --database "$database" --confirm "$database"

# Drop one database.
npm run db:drop -- --database "$database" --confirm "$database"

# Drop all Bizly data, including verified legacy tables, and reload PostgREST.
npm run db:drop:all -- --confirm all
```

Use `npm run db:vendor:list` to find the current organization code and database name. A drop preview lists the registered business, organization code, and database name together. To target one organization without looking up its database name yourself, pass its organization code:

```sh
organization=ab2_cd34
npm run db:drop -- --organization "$organization"
npm run db:drop -- --organization "$organization" --confirm "$organization"
```

`db:clear` accepts the same `--organization` option. When targeting by organization, confirmation uses the organization code shown in the preview.

If active clients block a confirmed drop, disconnect them or run `npm run db:drop:all -- --confirm all --force`. PostgreSQL attempts to terminate sessions on the listed Bizly databases, which rolls back their open transactions. A connection the operator cannot terminate can still block the drop.

Find the exact vendor database name in the vendor provisioning output or in `bizly.public.vendor.vendor_name`. Drop commands require the Bizly provisioner's ownership marker and exclude PostgreSQL's default and template databases. The parent `bizly` database can be dropped or cleared individually after all managed vendor databases are removed.

If Bizly was installed in the default `postgres` database, run `npm run db:clear -- --database postgres` to preview the application tables. Append `--confirm postgres` to clear their rows and reset IDs. The command checks for the Bizly trading schema and preserves the database, unrelated tables, and Supabase-managed schemas.

`db:drop:all` also drops verified legacy Bizly tables in `postgres` and sends PostgREST a schema cache reload. It keeps the `postgres` database, unrelated tables, Supabase-managed schemas, and the legacy Drizzle migration history. A dependency outside the Bizly table list blocks the legacy drop. A legacy rebuild requires reconciling its migration history separately.

Clearing keeps tables, grants and Drizzle migration history. It removes application rows, including accounts and trading history in a vendor, or Super Admins and plans in the parent. A vendor reset marks the parent registry entry as failed so the backend stops routing new requests there. Keep the registry and database paired when restoring service. Database drops leave cluster login roles and backups in place. A fresh install can adopt an existing role using its password through `--password-stdin`. Each drop commits separately, so if a drop-all stops partway, preview the remaining targets before retrying.

[Supabase Drizzle setup](https://supabase.com/docs/guides/database/drizzle) · [Supabase connection modes](https://supabase.com/docs/guides/database/connecting-to-postgres)
