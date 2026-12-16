#!/usr/bin/env bash
# Rebuild a disposable database for the deterministic core-journey harness.
#
# The committed migrations form a clean-install chain:
# `20261213000000_init_pre_social` creates the pre-social User/PhotoSpot schema
# derived from commit 475dbf5, then `20261213120000_add_spot_social` adds the
# social tables and foreign keys. This script:
#
#   1. resets the disposable public schema so repeated runs start clean;
#   2. applies the committed migration chain with `prisma migrate deploy`;
#   3. proves the resulting database matches prisma/schema.prisma;
#   4. seeds the deterministic journey fixtures.
#
# Historical pre-social databases are handled separately by
# `prisma/core-journey-db-compat.sh`, which never applies the clean-install
# baseline over pre-existing tables.
# Requires an explicit disposable opt-in, a loopback DATABASE_URL whose
# database is exactly `aspot_journey`, explicit ASPOT_CORE_JOURNEY_OWNER_ID and
# full 64-hex ASPOT_CORE_JOURNEY_CONTAINER_ID values, a positive read-only
# docker inspect disposable-container attestation, and the backend dependencies.
# Refuses anything else before creating files or invoking Prisma. Run from backend/:
#   ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
#     DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/aspot_journey \
#     ASPOT_CORE_JOURNEY_OWNER_ID=owner \
#     ASPOT_CORE_JOURNEY_CONTAINER_ID=<64-hex-id> \
#     ./prisma/core-journey-db.sh
#
# Validate the target and container attestation only (no temp files, no
# connection):
#   ASPOT_CORE_JOURNEY_DISPOSABLE=1 DATABASE_URL=... ./prisma/core-journey-db.sh --check

set -euo pipefail

script_dir="$(cd "$(dirname "$0")" && pwd)"
cd "$script_dir/.."

# shellcheck source=prisma/core-journey-db-guard.sh
. "$script_dir/core-journey-db-guard.sh"

check_only=0
if (( $# > 1 )); then
  echo "usage: $0 [--check]" >&2
  exit 2
fi
case "${1:-}" in
  '') ;;
  --check) check_only=1 ;;
  *)
    echo "usage: $0 [--check]" >&2
    exit 2
    ;;
esac

if ! core_journey_db_validate; then
  exit 1
fi

if (( check_only )); then
  echo '== disposable database target validated (--check: no connection opened) =='
  exit 0
fi

echo '== reset disposable public schema =='
pnpm exec prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
SQL

echo '== apply committed migration chain with prisma migrate deploy =='
pnpm exec prisma migrate deploy --schema prisma/schema.prisma

echo '== verify database matches prisma/schema.prisma =='
pnpm exec prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --exit-code

echo '== migration status =='
pnpm exec prisma migrate status --schema prisma/schema.prisma

echo '== seed synthetic journey fixtures =='
pnpm exec ts-node prisma/seed-core-journey.ts
