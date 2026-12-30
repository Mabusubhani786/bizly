#!/bin/bash
set -euo pipefail
pg=${PG_BIN:-$(pg_config --bindir)}
scratch=$(mktemp -d "${TMPDIR:-/tmp}/bizly-platform-test.XXXXXX")
port=${BIZLY_PLATFORM_TEST_PG_PORT:-41096}
case "$port" in ''|*[!0-9]*) exit 2 ;; esac
if ! "$pg/initdb" -D "$scratch/data" --username=bizly_operator --auth=trust --no-locale --encoding=UTF8 > "$scratch/init.log" 2>&1; then
  cat "$scratch/init.log" >&2
  exit 1
fi
"$pg/pg_ctl" -D "$scratch/data" -l "$scratch/postgres.log" -o "-h 127.0.0.1 -k $scratch -p $port" -w start
trap '"$pg/pg_ctl" -D "$scratch/data" -m fast -w stop' EXIT
export DATABASE_URL="postgresql://bizly_operator@127.0.0.1:$port/postgres"
export BIZLY_TEST_CLUSTER_URL="$DATABASE_URL" DB_NAME=bizly BIZLY_DATABASE_MODE=registry
export JWT_SECRET=disposable-platform-jwt-secret BCRYPT_SALT_ROUNDS=5
export SUPER_ADMIN_EMAIL=admin@example.test SUPER_ADMIN_PASSWORD='FixtureAdmin!2026'
export VENDOR_DB_ENCRYPTION_KEY="$(openssl rand -hex 32)"
export PLATFORM_VENDOR_FILES_ROOT="$scratch/vendor-files"
node --import tsx src/db/tenant-setup.ts parent
node --import tsx src/db/platform.integration.ts
