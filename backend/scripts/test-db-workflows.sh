#!/bin/bash
set -euo pipefail
# All mutations run against this newly initialized local PostgreSQL cluster.
pg=${PG_BIN:-$(pg_config --bindir)}
scratch=$(mktemp -d "${TMPDIR:-/tmp}/bizly-db-test.XXXXXX")
port=${BIZLY_TEST_PORT:-41092}
case "$port" in
  ''|*[!0-9]*) echo 'BIZLY_TEST_PORT must be a number.' >&2; exit 1 ;;
esac
"$pg/initdb" -D "$scratch/data" --username=bizly_operator --auth=trust --no-locale > "$scratch/init.log" 2>&1
"$pg/pg_ctl" -D "$scratch/data" -l "$scratch/postgres.log" -o "-h 127.0.0.1 -k /tmp -p $port" -w start
trap '"$pg/pg_ctl" -D "$scratch/data" -m fast -w stop; echo "Disposable cluster files: $scratch"' EXIT
export DATABASE_URL="postgresql://bizly_operator@127.0.0.1:$port/postgres"
export DOTENV_CONFIG_PATH=/dev/null DB_NAME=bizly BIZLY_DATABASE_MODE=registry
export SUPABASE_URL= SUPABASE_STORAGE_SECRET_KEY= SUPABASE_S3_ENDPOINT= SUPABASE_S3_ACCESS_KEY_ID= SUPABASE_S3_SECRET_ACCESS_KEY=
export SUPER_ADMIN_EMAIL=admin@example.test SUPER_ADMIN_PASSWORD='LocalParentAdmin!2026' BCRYPT_SALT_ROUNDS=5
export POST_INSTALL_USER_PASSWORD=
export VENDOR_DB_ENCRYPTION_KEY="$(openssl rand -hex 32)"
node --import tsx --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { retryPoolerAuthentication } from './src/db/vendor-credentials.ts';

const host = 'fixture.pooler.supabase.com';
const authenticationFailure = Object.assign(new Error('fixture authentication failure'), { code: '28P01' });
const connectionFailure = Object.assign(new Error('fixture connection failure'), { code: 'ECONNREFUSED' });
const waits = [];
let attempts = 0;
const wait = async (ms) => { waits.push(ms); };
assert.equal(await retryPoolerAuthentication(host, async () => {
  if (++attempts === 1) throw authenticationFailure;
  return 'connected';
}, wait), 'connected');
assert.equal(attempts, 2);
assert.deepEqual(waits.splice(0), [16_000]);
await assert.rejects(retryPoolerAuthentication(host, async () => { throw authenticationFailure; }, wait), authenticationFailure);
assert.deepEqual(waits.splice(0), [16_000]);
await assert.rejects(retryPoolerAuthentication(host, async () => { throw connectionFailure; }, wait), connectionFailure);
await assert.rejects(retryPoolerAuthentication('127.0.0.1', async () => { throw authenticationFailure; }, wait), authenticationFailure);
assert.deepEqual(waits, []);
console.log('Verified bounded retry for Supavisor authentication failures.');
JS
query() { "$pg/psql" "$1" -XAt -v ON_ERROR_STOP=1 -c "$2"; }
parent="postgresql://bizly_operator@127.0.0.1:$port/bizly"
parent_setup() { node --import tsx src/db/tenant-setup.ts parent; }
parent_setup
parent_setup
test "$(query "$DATABASE_URL" "select datname from pg_database where not datistemplate order by datname")" = $'bizly\npostgres'
test "$(query "$DATABASE_URL" "select to_regclass('public.business') is null")" = t
test "$(query "$parent" "select count(*) from vendor")" = 0
node --import tsx src/db/tenant-setup.ts plan --code starter --name Starter --staff-limit 5 --location-limit 1
node --import tsx src/db/tenant-setup.ts plan --code starter --name Starter --staff-limit 5 --location-limit 1
test "$(query "$parent" "select count(*) from \"user\" where role_code = 'SUPER_ADMIN'")" = 1
test "$(query "$parent" "select u.role_id, u.role_name, s.code, length(u.password) from \"user\" u join site s on s.id=u.site_id")" = '1|Super Admin|platform|60'
test "$(query "$parent" "select count(*) from plan")" = 1
test "$(query "$parent" "select to_regclass('public.\"order\"') is null")" = t
vendor() {
  npm run db:child:add -- --name "$1" --plan starter --owner-email "$2" \
    --owner-name 'Sample Owner' --owner-phone '+919876543210' --country IN --timezone Asia/Kolkata --currency INR "${@:3}"
}
query "$DATABASE_URL" "create role bizly_app_alpha_coffee nologin"
if vendor 'Alpha Coffee' alpha@example.test; then echo "Expected unusable runtime role failure"; exit 1; fi
test "$(query "$parent" "select database_status from vendor where vendor_name='alpha_coffee'")" = failed
query "$DATABASE_URL" "alter role bizly_app_alpha_coffee login password 'LocalAlphaFixture!2026'"
if vendor 'Alpha Coffee' alpha@example.test; then echo "Expected existing login to require a password"; exit 1; fi
printf '%s\n' 'LocalAlphaFixture!2026' | vendor 'Alpha Coffee' alpha@example.test --password-stdin
vendor 'Alpha Coffee' alpha@example.test
vendor 'Alpha Coffee' alpha@example.test --upgrade
vendor 'Bravo Coffee' bravo@example.test
test "$(query "$parent" "select count(*) from vendor where database_status='ready' and status='pending'")" = 2
test "$(query "$parent" "select count(*) from vendor where organization_details = '{\"country\":\"IN\",\"timezone\":\"Asia/Kolkata\",\"currency_code\":\"INR\",\"currency_exponent\":2}'::jsonb")" = 2
alpha_db=$(query "$parent" "select vendor_name from vendor where vendor_name='alpha_coffee'")
bravo_db=$(query "$parent" "select vendor_name from vendor where vendor_name='bravo_coffee'")
test "$alpha_db" = alpha_coffee
test "$bravo_db" = bravo_coffee
alpha="postgresql://bizly_app_alpha_coffee@127.0.0.1:$port/$alpha_db"
bravo="postgresql://bizly_app_bravo_coffee@127.0.0.1:$port/$bravo_db"
test "$(query "$parent" "select count(*) from vendor_database_credential where password_encrypted <> 'LocalAlphaFixture!2026'")" = 2
test "$(query "$parent" "select connection_url from vendor_database_credential join vendor on vendor.id = vendor_id where vendor_name = 'alpha_coffee'")" = "$alpha"
test "$(query "$parent" "select connection_url from vendor_database_credential join vendor on vendor.id = vendor_id where vendor_name = 'bravo_coffee'")" = "$bravo"
query "$parent" "update vendor_database_credential set connection_url = null where vendor_id = (select id from vendor where vendor_name = 'alpha_coffee')"
parent_setup
test "$(query "$parent" "select connection_url from vendor_database_credential join vendor on vendor.id = vendor_id where vendor_name = 'alpha_coffee'")" = "$alpha"
test "$alpha_db" != "$bravo_db"
test "$(query "$parent" "select count(distinct organization_code) from vendor where organization_code ~ '^[a-z][a-z0-9_]{7}$' and organization_code ~ '[0-9]' and position('_' in organization_code) > 0")" = 2
test "$(query "$alpha" "select name from business")" = 'Alpha Coffee'
test "$(query "$bravo" "select name from business")" = 'Bravo Coffee'
test "$(query "$bravo" "select to_regclass('public.platform_admins') is null and to_regclass('public.vendor') is null")" = t
test "$(query "$alpha" "select organization_code from business")" = "$(query "$parent" "select organization_code from vendor where vendor_name='alpha_coffee'")"
alpha_code=$(query "$parent" "select organization_code from vendor where vendor_name='alpha_coffee'")
bravo_code=$(query "$parent" "select organization_code from vendor where vendor_name='bravo_coffee'")
test "$(query "$bravo" "select organization_code from business")" = "$bravo_code"
test "$(query "$parent" "select count(*) from vendor_site join vendor_owner using (vendor_id) where is_default and is_active")" = 2
test "$(query "$parent" "select location_uuid from vendor_site join vendor on vendor.id=vendor_site.vendor_id where vendor_name='alpha_coffee'")" = "$(query "$alpha" "select uuid from location where is_default")"
if query "$alpha" "update business set organization_code='$bravo_code'" > "$scratch/denied" 2>&1; then exit 1; fi
grep -q 'bizly_vendor_organization_code' "$scratch/denied"
test "$(query "$alpha" "select uuid from \"user\" where email='alpha@example.test' and status='invited' and password is null")" = "$(query "$parent" "select uuid from vendor_owner where email='alpha@example.test'")"
test "$(query "$parent" "select string_agg(id::text || ':' || role_code, ',' order by id) from role")" = '1:SUPER_ADMIN'
for trading in "$alpha" "$bravo"; do
  test "$(query "$trading" "select string_agg(id::text || ':' || role_code, ',' order by id) from role")" = '2:VENDOR_OWNER,3:VENDOR_STAFF'
  if query "$trading" "update role set role_name = 'Changed' where id = 2" > "$scratch/denied" 2>&1; then exit 1; fi
  grep -q 'permission denied for table role' "$scratch/denied"
done
test "$(query "$alpha" "select role_id, role_name from \"user\" where role_code='VENDOR_OWNER'")" = '2|Vendor Owner'
if query "postgresql://bizly_app_alpha_coffee@127.0.0.1:$port/$bravo_db" "select 1" > "$scratch/denied" 2>&1; then exit 1; fi
grep -q 'permission denied for database' "$scratch/denied"
if query "postgresql://bizly_app_alpha_coffee@127.0.0.1:$port/bizly" "select 1" > "$scratch/denied" 2>&1; then exit 1; fi
grep -q 'permission denied for database' "$scratch/denied"
if query "$alpha" "insert into \"user\" (role_code) values ('SUPER_ADMIN')" > "$scratch/denied" 2>&1; then exit 1; fi
grep -q 'bizly_vendor_user_role' "$scratch/denied"
test "$(query "$alpha" "insert into category (name) values ('Coffee') returning name" | head -1)" = Coffee
test "$(query "$bravo" "select count(*) from category")" = 0
if vendor 'Duplicate Owner' alpha@example.test; then exit 1; fi
test "$(query "$parent" "select count(*) from vendor where vendor_name='duplicate_owner'")" = 0
echo 'Verified parent/tenant schema split, retry, global Owner uniqueness, database isolation and tenant role constraints.'

BIZLY_TEST_CLUSTER_URL="$DATABASE_URL" node --import tsx src/db/workflow.integration.ts
if node --import tsx src/db/reset-demo-user-passwords.ts; then exit 1; fi
if node --import tsx src/db/reset-demo-user-passwords.ts --organization "$bravo_code" --confirm "$bravo_code"; then exit 1; fi
parent_before=$(query "$parent" 'select md5(string_agg(coalesce(password, chr(1)), chr(2) order by id)) from public."user"')
bravo_before=$(query "$bravo" 'select md5(string_agg(coalesce(password, chr(1)), chr(2) order by id)) from public."user"')
query "$parent" "alter database \"$alpha_db\" set bizly.local_demo to 'on'"
query "$parent" "update vendor set status = 'active' where organization_code = '$alpha_code'"
reset_output=$(node --import tsx src/db/reset-demo-user-passwords.ts --organization "$alpha_code" --confirm "$alpha_code")
printf '%s\n' "$reset_output" | grep -Eq "$alpha_code: reset [1-9][0-9]* active demo accounts and revoked their sessions"
test "$(query "$alpha" 'select count(*) from user_auth_token where not is_revoked')" = 0
test "$(query "$parent" 'select md5(string_agg(coalesce(password, chr(1)), chr(2) order by id)) from public."user"')" = "$parent_before"
test "$(query "$bravo" 'select md5(string_agg(coalesce(password, chr(1)), chr(2) order by id)) from public."user"')" = "$bravo_before"
connections=$(npm run db:connections:check)
printf '%s\n' "$connections" | grep -q $'\talpha_coffee\tok\tready'
printf '%s\n' "$connections" | grep -q $'\tbravo_coffee\tok\tready'
connection=$(npm run db:connections:check -- --organization "$alpha_code")
printf '%s\n' "$connection" | grep -q $'\talpha_coffee\tok\tready'
if printf '%s\n' "$connection" | grep -q 'bravo_coffee'; then exit 1; fi

DATABASE_MIGRATION_URL="$DATABASE_URL" npm exec -- drizzle-kit migrate
node --import tsx src/db/setup-standalone.ts
test "$(query "$DATABASE_URL" "select count(*) from location where is_default and is_active")" = 1
test "$(query "$DATABASE_URL" "select organization_code is null from business")" = t
test "$(query "$DATABASE_URL" "select count(*) from \"user\" where role_code='SUPER_ADMIN'")" = 0
BIZLY_TEST_CLUSTER_URL="$DATABASE_URL" JWT_SECRET="disposable-db-workflow-fixture" npm run verify:auth

maintenance() {
  printf '%s\n' "${3:-}" | npm run "$1" -- "$2"
}
unmanaged=bizly_vendor_ffffffffffffffffffffffffffffffff
query "$DATABASE_URL" "create database $unmanaged"
query "$DATABASE_URL" "create database unrelated_business"
all_preview=$(maintenance db:drop all)
printf '%s\n' "$all_preview" | grep -q 'Database name'
printf '%s\n' "$all_preview" | grep -q 'Alpha Coffee'
test "$(query "$parent" "select count(*) from vendor")" = 2
if maintenance db:drop "$unmanaged" "drop $unmanaged"; then exit 1; fi
if maintenance db:drop unrelated_business "drop unrelated_business"; then exit 1; fi
if maintenance db:drop "$alpha_db" "drop $bravo_db"; then exit 1; fi
organization_preview=$(maintenance db:clear "$alpha_code")
printf '%s\n' "$organization_preview" | grep -q "$alpha_code"
printf '%s\n' "$organization_preview" | grep -q "$alpha_db"
if maintenance db:drop "$alpha_code" "drop $alpha_db"; then exit 1; fi
if npm run db:drop -- "$alpha_code" "$alpha_db" </dev/null; then exit 1; fi
test "$(query "$alpha" "select count(*) from \"order\"")" -gt 0
alpha_operator="${DATABASE_URL%/*}/$alpha_db"
migrations=$(query "$alpha_operator" "select count(*) from drizzle.__drizzle_migrations")
query "$alpha_operator" "create table unrelated (id integer); insert into unrelated values (42)"
query "$alpha" "insert into category (name) values ('Keep this category')"
query "$bravo" "insert into counter (counter_key, seq) values ('clear_fixture', 1)"
query "$DATABASE_URL" "insert into counter (counter_key, seq) values ('clear_fixture', 1)"
query "$parent" "insert into platform_audit_event (vendor_uuid, action) select uuid, 'clear_fixture' from vendor;
  insert into platform_audit_event (action) values ('clear_fixture');
  insert into vendor_lifecycle_event (vendor_id, from_status, to_status, reason) select id, status, status, 'clear fixture' from vendor;
  insert into vendor_deletion_request (vendor_id, reason, resolved_at) select id, 'resolved fixture', now() from vendor;
  insert into vendor_deletion_request (vendor_id, reason) select id, 'open fixture' from vendor;
  insert into subscription_payment (vendor_id, plan_id, reference, amount_minor, recorded_at, expires_at)
    select id, plan_id, 'clear-fixture-' || id, 100, now(), now() from vendor"
maintenance db:clear "$alpha_code" "clear $alpha_code"
test "$(query "$alpha" "select count(*) from \"order\"")" = 0
test "$(query "$alpha" "select count(*) from category where name='Keep this category'")" = 1
test "$(query "$alpha" "select count(*) from business where organization_code='$alpha_code'")" = 1
test "$(query "$bravo" "select count(*) from counter where counter_key='clear_fixture'")" = 1
test "$(query "$parent" "select count(*) from platform_audit_event where action='clear_fixture'")" = 2
test "$(query "$parent" "select count(*) from platform_audit_event a join vendor v on v.uuid=a.vendor_uuid where v.organization_code='$alpha_code'")" = 0
test "$(query "$parent" "select count(*) from vendor_lifecycle_event where reason='clear fixture'")" = 1
test "$(query "$parent" "select count(*) from vendor_deletion_request where resolved_at is not null")" = 1
test "$(query "$alpha_operator" "select count(*) from drizzle.__drizzle_migrations")" = "$migrations"
test "$(query "$alpha_operator" "select id from unrelated")" = 42
test "$(query "$parent" "select database_status from vendor where vendor_name='alpha_coffee'")" = ready

maintenance db:clear all "clear all"
test "$(query "$bravo" "select count(*) from counter")" = 0
test "$(query "$DATABASE_URL" "select count(*) from counter where counter_key='clear_fixture'")" = 1
test "$(query "$parent" "select count(*) from platform_audit_event")" = 0
test "$(query "$parent" "select count(*) from vendor_lifecycle_event")" = 0
test "$(query "$parent" "select count(*) from vendor_deletion_request where resolved_at is null")" = 2
test "$(query "$parent" "select count(*) from subscription_payment")" = 2
test "$(query "$parent" "select count(*) from vendor join plan on plan.id=vendor.plan_id where database_status='ready'")" = 2
test "$(query "$parent" "select count(*) from vendor_database_credential")" = 2
maintenance db:drop "$alpha_code" "drop $alpha_code"
test "$(query "$DATABASE_URL" "select count(*) from pg_database where datname='$alpha_db'")" = 0
test "$(query "$bravo" "select count(*) from business")" = 1
if maintenance db:drop postgres "drop postgres"; then exit 1; fi
maintenance db:clear postgres
test "$(query "$DATABASE_URL" "select count(*) from business")" = 1
query "$DATABASE_URL" "create table unrelated (id integer); insert into unrelated values (42)"
query "$DATABASE_URL" "create schema auth; create table auth.fixture (id integer); insert into auth.fixture values (42)"
default_migrations=$(query "$DATABASE_URL" "select count(*) from drizzle.__drizzle_migrations")
maintenance db:clear postgres "clear postgres"
test "$(query "$DATABASE_URL" "select count(*) from counter")" = 0
test "$(query "$DATABASE_URL" "select count(*) from business")" = 1
test "$(query "$DATABASE_URL" "select count(*) from location")" = 1
test "$(query "$DATABASE_URL" "select id from public.unrelated")" = 42
test "$(query "$DATABASE_URL" "select id from auth.fixture")" = 42
test "$(query "$DATABASE_URL" "select count(*) from drizzle.__drizzle_migrations")" = "$default_migrations"
query "$DATABASE_URL" "create view unrelated_business_view as select name from public.business"
if maintenance db:drop all "drop all"; then exit 1; fi
test "$(query "$parent" "select count(*) from vendor")" = 2
test "$(query "$bravo" "select count(*) from business")" = 1
query "$DATABASE_URL" "drop view unrelated_business_view"
BIZLY_TEST_PARENT_URL="$parent" BIZLY_TEST_VENDOR_URL="$bravo" node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import postgres from 'postgres';

const listener = postgres(process.env.DATABASE_URL, { max: 1 });
const parentSession = postgres(process.env.BIZLY_TEST_PARENT_URL, { max: 1 });
const vendorSession = postgres(process.env.BIZLY_TEST_VENDOR_URL, { max: 1 });
try {
  let received;
  const notification = new Promise((resolve) => { received = resolve; });
  await listener.listen('pgrst', received);
  await Promise.all([parentSession`select 1`, vendorSession`select 1`]);
  const transaction = await vendorSession.reserve();
  await transaction`begin`;
  assert.throws(() => execFileSync('npm', ['run', 'db:clear', '--', 'bravo_coffee'], {
    input: 'clear bravo_coffee\n', stdio: 'pipe',
  }), error => error.status === 1 && /Disconnect clients from: bravo_coffee/.test(String(error.stderr)));
  await transaction`rollback`;
  transaction.release();
  execFileSync('npm', ['run', 'db:drop'], { input: 'all\ndrop all\n', stdio: ['pipe', 'inherit', 'inherit'] });
  let timeout;
  try {
    assert.equal(await Promise.race([notification, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('PostgREST schema reload notification was not received.')), 5000);
    })]), 'reload schema');
  } finally {
    clearTimeout(timeout);
  }
} finally {
  await Promise.all([listener, parentSession, vendorSession].map((client) => client.end({ timeout: 5 })));
}
JS
test "$(query "$DATABASE_URL" "select count(*) from pg_database where datname in ('bizly', '$bravo_db')")" = 0
test "$(query "$DATABASE_URL" "select count(*) from pg_database where datname in ('postgres', 'template0', 'template1', '$unmanaged', 'unrelated_business')")" = 5
test "$(query "$DATABASE_URL" "select to_regclass('public.business') is null and to_regclass('public.location') is null and to_regclass('public.\"user\"') is null")" = t
test "$(query "$DATABASE_URL" "select id from public.unrelated")" = 42
test "$(query "$DATABASE_URL" "select id from auth.fixture")" = 42
test "$(query "$DATABASE_URL" "select count(*) from drizzle.__drizzle_migrations")" = "$default_migrations"
parent_setup
maintenance db:clear bizly "clear bizly"
test "$(query "$parent" "select count(*) from \"user\"")" = 1
echo 'Verified maintenance preview, confirmation, isolation, data clearing and database removal.'

query "$DATABASE_URL" "create role bizly_app_chutneys login password 'OrphanVendorFixture!2026'; grant connect on database unrelated_business to bizly_app_chutneys"
if npm run db:setup > "$scratch/shared-role.log" 2>&1; then exit 1; fi
grep -q 'outside its own database' "$scratch/shared-role.log"
query "$DATABASE_URL" "revoke connect on database unrelated_business from bizly_app_chutneys"
{
  printf '%s\n' 'host chutneys bizly_app_chutneys 127.0.0.1/32 scram-sha-256'
  cat "$scratch/data/pg_hba.conf"
} > "$scratch/pg_hba-next.conf"
mv "$scratch/pg_hba-next.conf" "$scratch/data/pg_hba.conf"
"$pg/pg_ctl" -D "$scratch/data" reload
npm run db:setup
test "$(query "$parent" "select count(*) from vendor where status='pending' and database_status='ready'")" = 3
test "$(query "$parent" "select string_agg(code || ':' || staff_limit || ':' || location_limit, ',' order by code) from plan where code in ('starter','growth','business')")" = 'business:100:20,growth:25:5,starter:5:1'
test "$(query "$parent" "select count(*) from vendor join plan on plan.id=vendor.plan_id where plan.code='starter'")" = 3
chutneys="${DATABASE_URL%/*}/chutneys"
chutneys_login="postgresql://bizly_app_chutneys@127.0.0.1:$port/chutneys"
if PGPASSWORD='OrphanVendorFixture!2026' query "$chutneys_login" 'select 1' > "$scratch/old-password.log" 2>&1; then exit 1; fi
grep -q 'password authentication failed' "$scratch/old-password.log"
query "$parent" "update plan set staff_limit=30 where code='growth'; update vendor set plan_id=(select id from plan where code='growth') where vendor_name='chutneys'"
POST_INSTALL_USER_PASSWORD='InitialFixture!2026' npm run db:setup
test "$(query "$parent" "select count(*) from vendor where status='active' and database_status='ready'")" = 3
test "$(query "$parent" "select plan.code || ':' || plan.staff_limit from vendor join plan on plan.id=vendor.plan_id where vendor_name='chutneys'")" = 'growth:30'
for child in chutneys msr_supermarket roastery_coffee_house; do
  trading="${DATABASE_URL%/*}/$child"
  query "$trading" "select password from \"user\" where status='active' and must_change_password" | node --input-type=module -e '
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";
    import bcrypt from "bcryptjs";
    const hashes = readFileSync(0, "utf8").trim().split("\n");
    assert.equal(hashes.length, 2);
    assert.notEqual(hashes[0], hashes[1]);
    for (const hash of hashes) assert(await bcrypt.compare("InitialFixture!2026", hash));
  '
done
staff_hash=$(query "$chutneys" "select password from \"user\" where role_code='VENDOR_STAFF'")
POST_INSTALL_USER_PASSWORD='DifferentFixture!2026' npm run db:setup
test "$(query "$chutneys" "select password from \"user\" where role_code='VENDOR_STAFF'")" = "$staff_hash"
preserved=$(query "$parent" "select password_encrypted from vendor_database_credential c join vendor v on v.id=c.vendor_id where v.vendor_name='msr_supermarket'")
identity=$(query "$chutneys" 'select uuid from business')
query "$parent" "delete from vendor_database_credential where vendor_id=(select id from vendor where vendor_name='chutneys')"
npm run db:setup -- --local-demo
test "$(query "$parent" "select count(*) from vendor where status='active' and database_status='ready'")" = 3
test "$(query "$chutneys" 'select uuid from business')" = "$identity"
test "$(query "$parent" "select password_encrypted from vendor_database_credential c join vendor v on v.id=c.vendor_id where v.vendor_name='msr_supermarket'")" = "$preserved"
for child in chutneys msr_supermarket roastery_coffee_house; do
  trading="${DATABASE_URL%/*}/$child"
  test "$(query "$trading" "select to_regclass('public.vendor') is null and to_regclass('public.product') is not null")" = t
  test "$(query "$trading" "select count(*) from \"user\" where status='active' and role_code in ('VENDOR_OWNER','VENDOR_STAFF')")" = 2
done
npm run db:migrate
npm run db:migrate -- chutneys
echo 'Verified combined setup, vendor password recovery, local demo activation and registry migrations.'
