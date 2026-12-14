#!/usr/bin/env bash
# Rebuild a disposable database for the deterministic core-journey harness.
#
# The repository has no baseline migration for the pre-social schema (User and
# PhotoSpot predate `20261213120000_add_spot_social`). `prisma migrate deploy`
# therefore cannot build the schema from an empty database without fabricated
# `_prisma_migrations` history. This script keeps that honest:
#
#   1. pushes the pre-social baseline (User/PhotoSpot) from a temporary schema
#      copy, matching the preserved base schema;
#   2. applies the committed social migration SQL verbatim;
#   3. proves the resulting database matches prisma/schema.prisma;
#   4. seeds the deterministic journey fixtures.
#
# The disposable public schema is dropped first so repeated runs start clean.
# Requires DATABASE_URL and the backend dependencies. Run from backend/:
#   DATABASE_URL=postgresql://... ./prisma/core-journey-db.sh

set -euo pipefail

cd "$(dirname "$0")/.."

: "${DATABASE_URL:?DATABASE_URL must point at the disposable journey database}"

tmp_schema="$(mktemp "${TMPDIR:-/tmp}/aspot-core-journey-baseline.XXXXXX.prisma")"
trap 'rm -f "$tmp_schema"' EXIT

echo '== reset disposable public schema =='
pnpm exec prisma db execute --schema prisma/schema.prisma --stdin <<'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
SQL

cat > "$tmp_schema" <<'PRISMA'
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

model User {
  id            Int         @id @default(autoincrement())
  username      String      @unique
  email         String      @unique
  password_hash String
  photoSpots    PhotoSpot[]
}

model PhotoSpot {
  id               Int    @id @default(autoincrement())
  user_id          Int
  place_id         String?
  lat              Float
  lng              Float
  title            String
  photo_url        String
  best_time        String?
  composition_tips String? @db.Text
  user             User   @relation(fields: [user_id], references: [id])
}
PRISMA

echo '== baseline: pre-social schema via db push =='
pnpm exec prisma db push --schema "$tmp_schema" --skip-generate

echo '== apply committed social migration SQL =='
pnpm exec prisma db execute --schema prisma/schema.prisma \
  --file prisma/migrations/20261213120000_add_spot_social/migration.sql

echo '== verify database matches prisma/schema.prisma =='
pnpm exec prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --exit-code

echo '== seed synthetic journey fixtures =='
pnpm exec ts-node prisma/seed-core-journey.ts
