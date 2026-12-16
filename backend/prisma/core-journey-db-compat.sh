#!/usr/bin/env bash
# Rebuild a disposable database in the historical pre-social compatibility state.
#
# This separate compatibility proof models a database that already contains the
# pre-social User/PhotoSpot schema from commit 475dbf5. It deliberately does not
# use the committed clean-install baseline migration over pre-existing tables:
#
#   1. resets the disposable public schema;
#   2. builds the exact pre-social schema through an isolated temporary
#      migrations directory (the temporary pre-social migration is generated
#      from the 475dbf5 fixture and actually executed by `prisma migrate
#      deploy`, so no migration-history row is fabricated);
#   3. seeds a synthetic pre-existing User and PhotoSpot through Prisma;
#   4. copies the committed social migration byte-for-byte into the isolated
#      directory, verifies its SHA-256 digest, and applies it through
#      `prisma migrate deploy`;
#   5. proves zero drift against the current prisma/schema.prisma.
#
# Requires the explicit disposable opt-in, a loopback DATABASE_URL whose
# database is exactly `aspot_journey`, explicit ASPOT_CORE_JOURNEY_OWNER_ID and
# full 64-hex ASPOT_CORE_JOURNEY_CONTAINER_ID values, a positive read-only
# docker inspect disposable-container attestation, and backend dependencies.
# Refuses anything else before creating files or invoking Prisma. Run from backend/:
#   ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
#     DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/aspot_journey \
#     ASPOT_CORE_JOURNEY_OWNER_ID=owner \
#     ASPOT_CORE_JOURNEY_CONTAINER_ID=<64-hex-id> \
#     ./prisma/core-journey-db-compat.sh
#
# Validate the target and container attestation only (no temp files, no
# connection):
#   ASPOT_CORE_JOURNEY_DISPOSABLE=1 DATABASE_URL=... ./prisma/core-journey-db-compat.sh --check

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

social_rel="prisma/migrations/20261213120000_add_spot_social/migration.sql"
social_sha_expected='91bfa9d8c27a196b177c56345528d996535977a7a3466fd5996c918fbd3cd677'
presocial_schema='prisma/fixtures/pre-social-475dbf5.prisma'

if [[ ! -f "$presocial_schema" ]]; then
  echo "error: missing pre-social fixture schema: $presocial_schema" >&2
  exit 1
fi
if [[ ! -f "$social_rel" ]]; then
  echo "error: missing committed social migration: $social_rel" >&2
  exit 1
fi

tmp_dir="$(mktemp -d "${TMPDIR:-/tmp}/aspot-pre-social-compat.XXXXXX")"
trap 'rm -rf "$tmp_dir"' EXIT

# The temporary migrations directory is isolated from prisma/migrations. Its
# pre-social fixture migration is named distinctly so no committed clean-install
# baseline history row is claimed or fabricated for this pre-existing schema.
tmp_migration_name='20261213000000_presocial_compat_fixture'
mkdir -p "$tmp_dir/migrations/$tmp_migration_name"
cp prisma/schema.prisma "$tmp_dir/schema.prisma"
cp prisma/migrations/migration_lock.toml "$tmp_dir/migrations/migration_lock.toml"

echo '== reset disposable public schema =='
pnpm exec prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
SQL

echo '== generate exact pre-social schema migration from 475dbf5 fixture =='
pnpm exec prisma migrate diff \
  --from-empty \
  --to-schema-datamodel "$presocial_schema" \
  --script > "$tmp_dir/migrations/$tmp_migration_name/migration.sql"

echo '== establish historical pre-social schema via isolated temporary migration =='
pnpm exec prisma migrate deploy --schema "$tmp_dir/schema.prisma"

echo '== verify pre-social schema matches 475dbf5 fixture =='
pnpm exec prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel "$presocial_schema" \
  --exit-code

echo '== seed synthetic pre-existing User and PhotoSpot through Prisma =='
pnpm exec ts-node prisma/seed-presocial-compat.ts

echo '== copy original social migration byte-for-byte into isolated directory =='
mkdir -p "$tmp_dir/migrations/20261213120000_add_spot_social"
cp "$social_rel" "$tmp_dir/migrations/20261213120000_add_spot_social/migration.sql"
social_sha_original="$(sha256sum "$social_rel" | awk '{print $1}')"
social_sha_copy="$(sha256sum "$tmp_dir/migrations/20261213120000_add_spot_social/migration.sql" | awk '{print $1}')"
if [[ "$social_sha_original" != "$social_sha_expected" ]]; then
  echo "error: committed social migration digest changed: $social_sha_original" >&2
  exit 1
fi
if [[ "$social_sha_copy" != "$social_sha_original" ]]; then
  echo "error: isolated social migration copy digest mismatch" >&2
  exit 1
fi
echo "social migration sha256 verified: $social_sha_copy"

echo '== apply original social migration through Prisma migrate deploy =='
pnpm exec prisma migrate deploy --schema "$tmp_dir/schema.prisma"

echo '== verify database matches prisma/schema.prisma =='
pnpm exec prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --exit-code

echo '== isolated migration history =='
pnpm exec prisma migrate status --schema "$tmp_dir/schema.prisma"
