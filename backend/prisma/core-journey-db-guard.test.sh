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
context_fixture_secret='context-fixture-secret-do-not-print'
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
if [ -n "${DOCKER_HOST:-}" ] || [ -n "${DOCKER_CONTEXT:-}" ]; then
  printf '%s\n' 'docker stub received inherited Docker selection environment' >&2
  exit 99
fi
case "$*" in
  'context inspect'*)
    if [ "${ASPOT_TEST_DOCKER_CONTEXT_EXIT:-0}" -ne 0 ]; then
      printf '%s\n' 'fake docker context failure fixture-db-secret-do-not-print' >&2
      exit "${ASPOT_TEST_DOCKER_CONTEXT_EXIT}"
    fi
    if [ -n "${ASPOT_TEST_DOCKER_CONTEXT_FIXTURE:-}" ]; then
      /bin/cat "${ASPOT_TEST_DOCKER_CONTEXT_FIXTURE:?}"
    else
      printf '%s' '[{"Name":"default","Endpoints":{"docker":{"Host":"unix:///var/run/docker.sock"}}}]'
    fi
    exit 0
    ;;
esac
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
  DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH DOCKER_CONFIG \
  ASPOT_TEST_DOCKER_FIXTURE ASPOT_TEST_DOCKER_EXIT \
  ASPOT_TEST_DOCKER_CONTEXT_FIXTURE ASPOT_TEST_DOCKER_CONTEXT_EXIT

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

context_fixture_file() {
  local scenario="$1"
  local name="${2:-default}"
  local file="$fixture_dir/context-$scenario-$name.json"
  if [[ ! -f "$file" ]]; then
    node "$fixture_builder" context "$scenario" "$name" > "$file"
  fi
  printf '%s' "$file"
}

env_unset=(
  -u DATABASE_URL
  -u ASPOT_CORE_JOURNEY_DISPOSABLE
  -u ASPOT_CORE_JOURNEY_OWNER_ID
  -u ASPOT_CORE_JOURNEY_CONTAINER_ID
  -u DOCKER_HOST
  -u DOCKER_CONTEXT
  -u DOCKER_TLS_VERIFY
  -u DOCKER_CERT_PATH
  -u DOCKER_CONFIG
  -u ASPOT_TEST_DOCKER_FIXTURE
  -u ASPOT_TEST_DOCKER_EXIT
  -u ASPOT_TEST_DOCKER_CONTEXT_FIXTURE
  -u ASPOT_TEST_DOCKER_CONTEXT_EXIT
)

assert_common_output_safe() {
  local desc="$1" output="$2"
  if [[ "$output" == *"$secret"* || "$output" == *"$fixture_secret"* || "$output" == *"$context_fixture_secret"* ]]; then
    fail "$desc: error output leaked credentials"
    return 1
  fi
  if [[ "$output" == *"aspot-core-journey-baseline"* ]]; then
    fail "$desc: a temporary schema was attempted before validation"
    return 1
  fi
  return 0
}

assert_docker_log_exact() {
  local desc="$1"
  shift
  local actual expected
  actual="$(cat "$docker_log")"
  expected="$(printf '%s\n' "$@")"
  if [[ "$actual" != "$expected" ]]; then
    fail "$desc: unexpected docker invocations: $(tr '\n' ' ' < "$docker_log")"
    return 1
  fi
  return 0
}

# Run the real entrypoint with the given environment assignments/args, expecting
# a refusal containing $expected. docker_mode is "none" (inspect must not be
# invoked), "called" (default local context attestation then container inspect),
# or "context" (context inspection ran, but container inspect must not run).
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
    fail "$desc: docker was invoked before static or selection validation"
    return
  fi
  if [[ "$docker_mode" == called ]]; then
    assert_docker_log_exact "$desc" \
      'context inspect' \
      "--context default inspect --type=container $safe_container_id" || return
  fi
  if [[ "$docker_mode" == context ]]; then
    if [[ ! -s "$docker_log" ]]; then
      fail "$desc: expected docker context inspection attestation"
      return
    fi
    if grep -Fq 'inspect --type=container' "$docker_log"; then
      fail "$desc: container inspect ran before context validation: $(tr '\n' ' ' < "$docker_log")"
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
  assert_docker_log_exact "$desc" \
    'context inspect' \
    "--context default inspect --type=container $safe_container_id" || return
  pass "$desc"
}

assert_fully_attested_with_selection() {
  local desc="$1"
  local db_script="$2"
  local url="$3"
  local scenario="$4"
  local context_line="$5"
  local container_line="$6"
  shift 6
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
    "$@" \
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
  if [[ "$context_line" == '-' ]]; then
    assert_docker_log_exact "$desc" "$container_line" || return
  else
    assert_docker_log_exact "$desc" "$context_line" "$container_line" || return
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

  # --- Docker daemon selection refusals: remote/ambiguous before container inspect ---
  assert_blocked "$label: remote tcp DOCKER_HOST is refused before docker inspect" 'local Unix' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    DOCKER_HOST='tcp://10.0.0.2:2375' bash "$db_script"

  assert_blocked "$label: remote ssh DOCKER_HOST is refused before docker inspect" 'local Unix' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    DOCKER_HOST='ssh://docker@remote.example' bash "$db_script"

  assert_blocked "$label: loopback tcp DOCKER_HOST is refused before docker inspect" 'local Unix' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    DOCKER_HOST='tcp://127.0.0.1:2375' bash "$db_script"

  assert_blocked "$label: ambiguous DOCKER_HOST and DOCKER_CONTEXT are refused before docker inspect" 'ambiguous' none \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    DOCKER_HOST='unix:///var/run/docker.sock' DOCKER_CONTEXT='default' bash "$db_script"

  assert_blocked "$label: remote DOCKER_CONTEXT is refused before container inspect" 'local Unix' context \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    DOCKER_CONTEXT='remote-ctx' \
    ASPOT_TEST_DOCKER_CONTEXT_FIXTURE="$(context_fixture_file remote-tcp remote-ctx)" \
    bash "$db_script"

  assert_blocked "$label: current non-local Docker context is refused before container inspect" 'local Unix' context \
    DATABASE_URL="$loopback_url" ASPOT_CORE_JOURNEY_DISPOSABLE=1 \
    ASPOT_CORE_JOURNEY_OWNER_ID="$safe_owner_id" \
    ASPOT_CORE_JOURNEY_CONTAINER_ID="$safe_container_id" \
    ASPOT_TEST_DOCKER_CONTEXT_FIXTURE="$(context_fixture_file remote-ssh corp-remote)" \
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

  assert_blocked "$label: missing Docker is refused" 'docker context inspect' none \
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

  local local_context_fixture
  local_context_fixture="$(context_fixture_file local-unix local-ctx)"
  assert_fully_attested_with_selection "$label: local Unix DOCKER_CONTEXT validates with safe attestation" \
    "$db_script" "$loopback_url" safe \
    'context inspect local-ctx' \
    "--context local-ctx inspect --type=container $safe_container_id" \
    DOCKER_CONTEXT=local-ctx \
    "ASPOT_TEST_DOCKER_CONTEXT_FIXTURE=$local_context_fixture"

  assert_fully_attested_with_selection "$label: local Unix DOCKER_HOST validates with safe attestation" \
    "$db_script" "$loopback_url" safe \
    '-' \
    "--host unix:///var/run/docker.sock inspect --type=container $safe_container_id" \
    DOCKER_HOST=unix:///var/run/docker.sock
}

assert_guard_suite "$script_dir/core-journey-db.sh" 'core-journey-db.sh' full
assert_guard_suite "$script_dir/core-journey-db-compat.sh" 'core-journey-db-compat.sh' sample
assert_guard_suite "$script_dir/core-journey-db-proof.sh" 'core-journey-db-proof.sh' sample

printf '\n%d checks, %d failure(s)\n' "$checks" "$failures"
if ((failures > 0)); then
  exit 1
fi
printf 'all disposable database guard checks passed\n'
