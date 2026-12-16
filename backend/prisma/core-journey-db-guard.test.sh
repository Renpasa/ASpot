#!/usr/bin/env bash
# No-database regression test for the disposable core-journey database guard.
#
# Proves backend/prisma/core-journey-db.sh, core-journey-db-compat.sh, and
# core-journey-db-proof.sh refuse missing opt-in/URL/owner/container evidence,
# malformed/forged/foreign Docker inspect metadata, and unavailable Docker
# *before* they create a temporary directory or invoke pnpm/Prisma, and that
# --check accepts a fully attested loopback target without opening a database
# connection.
#
# `docker` and `pnpm` are shadowed by recording stubs, so an unexpected
# invocation fails the test instead of contacting Docker or a real database.
# TMPDIR points at a missing directory, so any attempt to create a temporary
# schema fails before the guard's expected refusal message can appear. No real
# Docker, network, or backend service is used.
#
# Run from anywhere:
#   bash backend/prisma/core-journey-db-guard.test.sh

set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fixture_builder="$script_dir/fixtures/disposable-container-fixtures.js"
secret='guard-test-secret-do-not-print'
fixture_secret='fixture-db-secret-do-not-print'
safe_owner_id='operator-1'
safe_container_id='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
safe_db_url="postgresql://journey:$secret@127.0.0.1:55432/aspot_journey?schema=public"

work_dir="$(mktemp -d "${TMPDIR:-/tmp}/aspot-db-guard-test.XXXXXX")"
trap 'rm -rf "$work_dir"' EXIT

stub_dir="$work_dir/bin"
fixture_dir="$work_dir/fixtures"
docker_log="$work_dir/docker.log"
pnpm_log="$work_dir/pnpm.log"
no_docker_path="$work_dir/no-docker-bin"
mkdir -p "$stub_dir" "$fixture_dir" "$no_docker_path"
: > "$docker_log"
: > "$pnpm_log"

cat > "$stub_dir/pnpm" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "${ASPOT_TEST_PNPM_LOG:?}"
exit 42
STUB

cat > "$stub_dir/docker" <<'STUB'
#!/bin/sh
printf '%s\n' "$*" >> "${ASPOT_TEST_DOCKER_LOG:?}"
if [ "${ASPOT_TEST_DOCKER_EXIT:-0}" -ne 0 ]; then
  printf '%s\n' 'fake docker inspect failure fixture-db-secret-do-not-print' >&2
  exit "${ASPOT_TEST_DOCKER_EXIT}"
fi
/bin/cat "${ASPOT_TEST_DOCKER_FIXTURE:?}"
STUB

chmod +x "$stub_dir/pnpm" "$stub_dir/docker"

for tool_name in bash node dirname; do
  tool_path="$(command -v "$tool_name")"
  ln -s "$tool_path" "$no_docker_path/$tool_name"
done
ln -s "$stub_dir/pnpm" "$no_docker_path/pnpm"

export PATH="$stub_dir:$PATH"
export ASPOT_TEST_PNPM_LOG="$pnpm_log"
export ASPOT_TEST_DOCKER_LOG="$docker_log"
export TMPDIR="$work_dir/no-such-tmpdir"
unset DATABASE_URL ASPOT_CORE_JOURNEY_DISPOSABLE \
  ASPOT_CORE_JOURNEY_OWNER_ID ASPOT_CORE_JOURNEY_CONTAINER_ID \
  ASPOT_TEST_DOCKER_FIXTURE ASPOT_TEST_DOCKER_EXIT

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

fixture_file() {
  local scenario="$1"
  local file="$fixture_dir/$scenario.json"
  if [[ ! -f "$file" ]]; then
    node "$fixture_builder" "$scenario" > "$file"
  fi
  printf '%s' "$file"
}

env_unset=(
  -u DATABASE_URL
  -u ASPOT_CORE_JOURNEY_DISPOSABLE
  -u ASPOT_CORE_JOURNEY_OWNER_ID
  -u ASPOT_CORE_JOURNEY_CONTAINER_ID
  -u ASPOT_TEST_DOCKER_FIXTURE
  -u ASPOT_TEST_DOCKER_EXIT
)

assert_common_output_safe() {
  local desc="$1" output="$2"
  if [[ "$output" == *"$secret"* || "$output" == *"$fixture_secret"* ]]; then
    fail "$desc: error output leaked credentials"
    return 1
  fi
  if [[ "$output" == *"aspot-core-journey-baseline"* ]]; then
    fail "$desc: a temporary schema was attempted before validation"
    return 1
  fi
  return 0
}

# Run the real entrypoint with the given environment assignments/args, expecting
# a refusal containing $expected. docker_mode is "none" (inspect must not be
# invoked) or "called" (inspect must be invoked exactly once for the full ID).
assert_blocked() {
  local desc="$1"
  local expected="$2"
  local docker_mode="$3"
  local output status
  shift 3

  : > "$pnpm_log"
  : > "$docker_log"

  if output=$(env "${env_unset[@]}" "$@" 2>&1); then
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
  assert_common_output_safe "$desc" "$output" || return
  if [[ -s "$pnpm_log" ]]; then
    fail "$desc: pnpm/Prisma was invoked before validation"
    return
  fi
  if [[ "$docker_mode" == none && -s "$docker_log" ]]; then
    fail "$desc: docker inspect was invoked before static validation"
    return
  fi
  if [[ "$docker_mode" == called ]]; then
    if [[ ! -s "$docker_log" ]]; then
      fail "$desc: expected read-only docker inspect attestation"
      return
    fi
    if ! grep -Fxq "inspect --type=container $safe_container_id" "$docker_log"; then
      fail "$desc: unexpected docker inspect invocation: $(tr '\n' ' ' < "$docker_log")"
      return
    fi
  fi
  pass "$desc"
}

assert_fully_attested_target() {
  local desc="$1"
  local db_script="$2"
  local url="$3"
  local scenario="$4"
  local fixture output status

  fixture="$(fixture_file "$scenario")"
  : > "$pnpm_log"
  : > "$docker_log"

  if output=$(env "${env_unset[@]}" \
    DATABASE_URL="$url" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    ASPOT_TEST_DOCKER_FIXTURE="$fixture" \
    bash "$db_script" --check 2>&1); then
    status=0
  else
    status=$?
  fi

  if ((status != 0)); then
    fail "$desc: --check rejected a fully attested target (status $status): $output"
    return
  fi
  if [[ "$output" != *"validated"* ]]; then
    fail "$desc: --check did not report target validation: $output"
    return
  fi
  assert_common_output_safe "$desc" "$output" || return
  if [[ -s "$pnpm_log" ]]; then
    fail "$desc: --check invoked pnpm/Prisma"
    return
  fi
  if [[ ! -s "$docker_log" ]]; then
    fail "$desc: --check did not run docker inspect attestation"
    return
  fi
  if ! grep -Fxq "inspect --type=container $safe_container_id" "$docker_log"; then
    fail "$desc: unexpected docker inspect invocation: $(tr '\n' ' ' < "$docker_log")"
    return
  fi
  pass "$desc"
}

assert_inspect_refused() {
  local label="$1"
  local db_script="$2"
  local desc="$3"
  local expected="$4"
  local scenario="$5"
  local fixture

  fixture="$(fixture_file "$scenario")"
  assert_blocked "$label: $desc" "$expected" called \
    DATABASE_URL="$safe_db_url" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    ASPOT_TEST_DOCKER_FIXTURE="$fixture" \
    bash "$db_script"
}

assert_guard_suite() {
  local db_script="$1"
  local label="$2"
  local scenario_mode="$3"
  local loopback_url="$safe_db_url"

  # --- Static refusals: before node/docker, temp-file creation, or Prisma ---
  assert_blocked "$label: missing opt-in is refused" 'ASPOT_CORE_JOURNEY_DISPOSABLE=1' none \
    DATABASE_URL="$loopback_url" bash "$db_script"

  assert_blocked "$label: opt-in other than 1 is refused" 'ASPOT_CORE_JOURNEY_DISPOSABLE=1' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=true bash "$db_script"

  assert_blocked "$label: missing DATABASE_URL is refused" 'DATABASE_URL' none \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: malformed URL is refused" 'PostgreSQL URL' none \
    DATABASE_URL='not-a-postgres-url' ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: non-PostgreSQL scheme is refused" 'PostgreSQL URL' none \
    DATABASE_URL="mysql://journey:$secret@127.0.0.1:3306/aspot_journey" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: non-loopback host is refused" 'loopback' none \
    DATABASE_URL="postgresql://journey:$secret@db.invalid:5432/aspot_journey" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: wrong database name is refused" 'aspot_journey' none \
    DATABASE_URL="postgresql://journey:$secret@127.0.0.1:5432/aesthetic_spot" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: database name with suffix is refused" 'aspot_journey' none \
    DATABASE_URL="postgresql://journey:$secret@127.0.0.1:5432/aspot_journey_shadow" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  assert_blocked "$label: query parameter host override is refused" 'query' none \
    DATABASE_URL="postgresql://journey:$secret@127.0.0.1:5432/aspot_journey?host=db.invalid" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 bash "$db_script"

  # --- Container ownership environment refusals ---
  assert_blocked "$label: missing owner ID is refused" 'ASPOT_CORE_JOURNEY_OWNER_ID' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" bash "$db_script"

  assert_blocked "$label: empty owner ID is refused" 'ASPOT_CORE_JOURNEY_OWNER_ID' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID='' \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" bash "$db_script"

  assert_blocked "$label: whitespace owner ID is refused" 'ASPOT_CORE_JOURNEY_OWNER_ID' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID='   ' \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" bash "$db_script"

  assert_blocked "$label: missing container ID is refused" 'ASPOT_CORE_JOURNEY_CONTAINER_ID' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" bash "$db_script"

  assert_blocked "$label: short container ID is refused" 'ASPOT_CORE_JOURNEY_CONTAINER_ID' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' \
    bash "$db_script"

  assert_blocked "$label: non-hex container ID is refused" 'ASPOT_CORE_JOURNEY_CONTAINER_ID' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID='gggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggg' \
    bash "$db_script"

  # --- Docker inspect attestation refusals ---
  local inspect_scenarios=(
    'wrong-id|container ID'
    'not-running|not running'
    'paused|not running'
    'foreign-image|postgres'
    'wrong-image|postgres'
    'missing-labels|labels'
    'label-test-only-false|test-only'
    'label-test-only-missing|test-only'
    'label-owner-mismatch|owner'
    'label-database-mismatch|database'
    'missing-postgres-db|POSTGRES_DB'
    'wrong-postgres-db|POSTGRES_DB'
    'duplicate-postgres-db|POSTGRES_DB'
    'wrong-port|port'
    'missing-port-binding|publish'
    'port-ambiguous|exactly one'
    'wildcard-host-ip|127.0.0.1'
    'ipv6-host-ip|127.0.0.1'
    'malformed-host-port|port'
    'extra-published-port|additional ports'
    'missing-tmpfs|tmpfs'
    'tmpfs-wrong-path|tmpfs'
    'tmpfs-unbounded|tmpfs'
    'tmpfs-zero-size|tmpfs'
    'tmpfs-oversized|tmpfs'
    'bind-mount|bind'
    'volumes-from|volumesFrom'
    'hostconfig-volume-mount|mount'
    'top-level-volume-mount|persistent'
    'top-level-bind-mount|persistent'
    'restart-always|restart policy'
    'restart-on-failure|restart policy'
    'missing-restart-policy|restart policy'
    'missing-hostconfig|host configuration'
    'malformed-json|malformed'
    'empty-output|metadata'
    'not-array|exactly one'
    'empty-array|exactly one'
    'two-containers|exactly one'
    'non-object-entry|malformed'
  )
  local sample_scenarios=(
    'wrong-id|container ID'
    'not-running|not running'
    'foreign-image|postgres'
    'label-owner-mismatch|owner'
    'wrong-postgres-db|POSTGRES_DB'
    'wrong-port|port'
    'wildcard-host-ip|127.0.0.1'
    'bind-mount|bind'
    'missing-tmpfs|tmpfs'
    'tmpfs-unbounded|tmpfs'
    'restart-always|restart policy'
    'malformed-json|malformed'
  )

  local scenario_entry scenario_name scenario_expected
  if [[ "$scenario_mode" == full ]]; then
    for scenario_entry in "${inspect_scenarios[@]}"; do
      scenario_name="${scenario_entry%%|*}"
      scenario_expected="${scenario_entry#*|}"
      assert_inspect_refused "$label" "$db_script" \
        "fixture $scenario_name is refused" "$scenario_expected" "$scenario_name"
    done
  else
    for scenario_entry in "${sample_scenarios[@]}"; do
      scenario_name="${scenario_entry%%|*}"
      scenario_expected="${scenario_entry#*|}"
      assert_inspect_refused "$label" "$db_script" \
        "fixture $scenario_name is refused" "$scenario_expected" "$scenario_name"
    done
  fi

  assert_blocked "$label: nonzero docker inspect is refused" 'docker inspect' called \
    DATABASE_URL="$loopback_url" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    ASPOT_TEST_DOCKER_FIXTURE="$(fixture_file safe)" \
    ASPOT_TEST_DOCKER_EXIT=1 \
    bash "$db_script"

  assert_blocked "$label: missing Docker is refused" 'docker inspect' none \
    PATH="$no_docker_path" \
    DATABASE_URL="$loopback_url" \
    ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    ASPOT_TEST_DOCKER_FIXTURE="$(fixture_file safe)" \
    bash "$db_script"

  # --- Valid fully attested loopback targets: --check validates without actions ---
  assert_fully_attested_target "$label: 127.0.0.1 target validates with safe attestation" \
    "$db_script" "$loopback_url" safe
  assert_fully_attested_target "$label: localhost target validates with safe attestation" \
    "$db_script" "postgresql://journey:$secret@localhost:55432/aspot_journey" safe
  assert_fully_attested_target "$label: IPv6 loopback target validates with safe attestation" \
    "$db_script" "postgres://journey:$secret@[::1]:55432/aspot_journey" safe
  assert_fully_attested_target "$label: default 5432 port validates with safe attestation" \
    "$db_script" "postgresql://journey:$secret@127.0.0.1/aspot_journey" safe-default-port
}

assert_guard_suite "$script_dir/core-journey-db.sh" 'core-journey-db.sh' full
assert_guard_suite "$script_dir/core-journey-db-compat.sh" 'core-journey-db-compat.sh' sample
assert_guard_suite "$script_dir/core-journey-db-proof.sh" 'core-journey-db-proof.sh' sample

printf '\n%d checks, %d failure(s)\n' "$checks" "$failures"
if ((failures > 0)); then
  exit 1
fi
printf 'all disposable database guard checks passed\n'
