#!/usr/bin/env bash
# Repeatable local proof for the disposable core-journey database.
#
# Runs both scenarios sequentially against the same guarded disposable
# database target:
#
#   1. clean-empty: apply the committed Prisma migration chain to a genuinely
#      empty schema, verify zero drift, seed, and exercise the real Express
#      spot/social routes against real Prisma persistence;
#   2. pre-social compat: establish the exact 475dbf5 pre-social schema, seed a
#      pre-existing User/PhotoSpot, apply the byte-identical social migration
#      through an isolated temporary migrations directory, verify zero drift,
#      and exercise the real Express spot/social routes.
#
# Requires the explicit disposable opt-in, a loopback DATABASE_URL whose
# database is exactly `aspot_journey`, explicit ASPOT_CORE_JOURNEY_OWNER_ID and
# full 64-hex ASPOT_CORE_JOURNEY_CONTAINER_ID values, a positive read-only
# docker inspect disposable-container attestation, and backend dependencies. It
# never creates containers or databases. Run from backend/:
#   ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
#     DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/aspot_journey \
#     ASPOT_CORE_JOURNEY_OWNER_ID=owner \
#     ASPOT_CORE_JOURNEY_CONTAINER_ID=<64-hex-id> \
#     ./prisma/core-journey-db-proof.sh
# Validate the target and container attestation only (no connection):
#   ASPOT_CORE_JOURNEY_DISPOSABLE=1 DATABASE_URL=... ./prisma/core-journey-db-proof.sh --check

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

export JWT_SECRET="${JWT_SECRET:-local-core-journey-proof-secret}"

echo '=== scenario: clean-empty ==='
bash "$script_dir/core-journey-db.sh"
pnpm exec ts-node prisma/verify-social-journey.ts --mode clean-empty

echo '=== scenario: pre-social-compat ==='
bash "$script_dir/core-journey-db-compat.sh"
pnpm exec ts-node prisma/verify-social-journey.ts --mode pre-social-compat
