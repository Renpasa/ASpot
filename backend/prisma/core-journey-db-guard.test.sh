#!/usr/bin/env bash
# No-database regression test for the disposable core-journey database guard.
#
# Proves backend/prisma/core-journey-db.sh, core-journey-db-compat.sh, and
# core-journey-db-proof.sh refuse a missing opt-in, malformed/non-loopback URLs,
# and a wrong database name *before* they create a temporary directory or invoke
# pnpm/Prisma, and that --check accepts every
# allowed loopback target without opening a database connection.
#
# pnpm is shadowed by a recording stub, so an unexpected invocation fails the
# test instead of touching a real database. TMPDIR points at a missing
# directory, so any attempt to create the temporary schema fails before the
# guard's expected refusal message can appear. No Docker, network, or backend
# service is used.
#
# Run from anywhere:
#   bash backend/prisma/core-journey-db-guard.test.sh

set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
secret='guard-test-secret-do-not-print'

work_dir="$(mktemp -d "${TMPDIR:-/tmp}/aspot-db-guard-test.XXXXXX")"
trap 'rm -rf "$work_dir"' EXIT

stub_dir="$work_dir/bin"
pnpm_log="$work_dir/pnpm.log"
mkdir -p "$stub_dir"
: > "$pnpm_log"

cat > "$stub_dir/pnpm" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "${ASPOT_TEST_PNPM_LOG:?}"
exit 42
STUB

chmod +x "$stub_dir/pnpm"

export PATH="$stub_dir:$PATH"
export ASPOT_TEST_PNPM_LOG="$pnpm_log"
export TMPDIR="$work_dir/no-such-tmpdir"
unset DATABASE_URL ASPOT_CORE_JOURNEY_DISPOSABLE

checks=0
failures=0

pass() {
  checks=$((checks + 1))
  printf 'ok - %s\n' "$1"
}

fail() {
  checks=$((checks + 1))
  failures=$((failures + 1))
  printf 'not ok - %s\n' "$1" >&2
}

# Run the real helper with the given environment assignments/args, expecting a
# refusal containing $expected, with no pnpm or mktemp invocation and no
# credential leak.
assert_blocked() {
  local desc="$1"
  local expected="$2"
  local output status
  shift 2

  : > "$pnpm_log"

  if output=$(env -u DATABASE_URL -u ASPOT_CORE_JOURNEY_DISPOSABLE "$@" 2>&1); then
    status=0
  else
    status=$?
  fi

  if ((status == 0)); then
    fail "$desc: expected refusal but command succeeded"
    return
  fi
  if [[ -n "$expected" && "$output" != *"$expected"* ]]; then
    fail "$desc: expected error containing '$expected', got: $output"
    return
  fi
  if [[ "$output" == *"$secret"* ]]; then
    fail "$desc: error output leaked the URL password"
    return
  fi
  if [[ -s "$pnpm_log" ]]; then
    fail "$desc: pnpm/Prisma was invoked before validation"
    return
  fi
  if [[ "$output" == *"aspot-core-journey-baseline"* ]]; then
    fail "$desc: a temporary schema was attempted before validation"
    return
  fi
  pass "$desc"
}

# Run --check with a valid target: validation must pass without any side effect.
assert_check_ok() {
  local desc="$1"
  local url="$2"
  local output status

  : > "$pnpm_log"

  if output=$(env -u DATABASE_URL -u ASPOT_CORE_JOURNEY_DISPOSABLE \
    DATABASE_URL="$url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    bash "$db_script" --check 2>&1); then
    status=0
  else
    status=$?
  fi

  if ((status != 0)); then
    fail "$desc: --check rejected a valid target (status $status): $output"
    return
  fi
  if [[ "$output" != *"validated"* ]]; then
    fail "$desc: --check did not report target validation: $output"
    return
  fi
  if [[ "$output" == *"$secret"* ]]; then
    fail "$desc: --check leaked the URL password"
    return
  fi
  if [[ -s "$pnpm_log" ]]; then
    fail "$desc: --check invoked pnpm/Prisma"
    return
  fi
  if [[ "$output" == *"aspot-core-journey-baseline"* ]]; then
    fail "$desc: --check attempted to create a temporary schema"
    return
  fi
  pass "$desc"
}

assert_guard_suite() {
  local db_script="$1"
  local label="$2"
  local loopback_url="postgresql://journey:$secret@127.0.0.1:5432/aspot_journey"

  # --- Refusals: each must happen before temp-file creation or Prisma ---
  assert_blocked "$label: missing opt-in is refused" 'ASPOT_CORE_JOURNEY_DISPOSABLE=1' \
    DATABASE_URL="$loopback_url" bash "$db_script"

  assert_blocked "$label: opt-in other than 1 is refused" 'ASPOT_CORE_JOURNEY_DISPOSABLE=1' \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=true bash "$db_script"

  assert_blocked "$label: missing DATABASE_URL is refused" 'DATABASE_URL' \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: malformed URL is refused" 'PostgreSQL URL' \
    DATABASE_URL='not-a-postgres-url' ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: non-PostgreSQL scheme is refused" 'PostgreSQL URL' \
    DATABASE_URL="mysql://journey:$secret@127.0.0.1:3306/aspot_journey" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: non-loopback host is refused" 'loopback' \
    DATABASE_URL="postgresql://journey:$secret@db.invalid:5432/aspot_journey" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: wrong database name is refused" 'aspot_journey' \
    DATABASE_URL="postgresql://journey:$secret@127.0.0.1:5432/aesthetic_spot" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: database name with suffix is refused" 'aspot_journey' \
    DATABASE_URL="postgresql://journey:$secret@127.0.0.1:5432/aspot_journey_shadow" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: query parameter host override is refused" 'query' \
    DATABASE_URL="postgresql://journey:$secret@127.0.0.1:5432/aspot_journey?host=db.invalid" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  # --- Valid loopback targets: --check validates without connecting ---
  assert_check_ok "$label: 127.0.0.1 target validates in check mode" "$loopback_url"
  assert_check_ok "$label: localhost target validates in check mode" \
    "postgresql://journey:$secret@localhost:5432/aspot_journey"
  assert_check_ok "$label: IPv6 loopback target validates in check mode" \
    "postgres://journey:$secret@[::1]:5432/aspot_journey"
  assert_check_ok "$label: allowed Prisma query parameters validate in check mode" \
    "postgresql://journey:$secret@127.0.0.1:5432/aspot_journey?schema=public&connection_limit=1"
}

assert_guard_suite "$script_dir/core-journey-db.sh" 'core-journey-db.sh'
assert_guard_suite "$script_dir/core-journey-db-compat.sh" 'core-journey-db-compat.sh'
assert_guard_suite "$script_dir/core-journey-db-proof.sh" 'core-journey-db-proof.sh'

printf '\n%d checks, %d failure(s)\n' "$checks" "$failures"
if ((failures > 0)); then
  exit 1
fi
printf 'all disposable database guard checks passed\n'
