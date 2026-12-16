#!/usr/bin/env bash
# Safety guard for prisma/core-journey-db.sh.
#
# Sourced by core-journey-db.sh before it creates a temporary schema or runs
# any Prisma/destructive SQL. The journey reset drops the public schema, so it
# must only ever target a database the caller has explicitly declared
# disposable, on loopback, with the exact journey database name, an explicit
# owner ID, and a positively attested disposable container ID.
#
# This function validates environment variables and then invokes the shared
# dependency-free node helper for read-only `docker inspect --type=container`
# attestation. It opens no database connection and never prints DATABASE_URL
# (which may embed credentials) or raw inspect output.

core_journey_db_validate() {
  local opt_in="${ASPOT_CORE_JOURNEY_DISPOSABLE:-}"
  local url="${DATABASE_URL:-}"
  local pattern

  if [[ "$opt_in" != "1" ]]; then
    printf '%s\n' 'error: refusing to reset the database: set ASPOT_CORE_JOURNEY_DISPOSABLE=1 to confirm a disposable target' >&2
    return 1
  fi

  if [[ -z "$url" ]]; then
    printf '%s\n' 'error: refusing to reset the database: DATABASE_URL is not set' >&2
    return 1
  fi

  pattern='^postgres(ql)?://([^@/]*@)?(\[[^]]+\]|[^:/?#@]+)(:[0-9]+)?/([^/?#]+)(\?[^#]*)?$'
  if [[ "$url" == *[[:space:][:cntrl:]]* || ! "$url" =~ $pattern ]]; then
    printf '%s\n' 'error: refusing to reset the database: DATABASE_URL is not a valid PostgreSQL URL' >&2
    return 1
  fi

  local host="${BASH_REMATCH[3]}"
  local database="${BASH_REMATCH[5]}"
  local query="${BASH_REMATCH[6]#\?}"

  case "$host" in
    127.0.0.1 | localhost | '[::1]') ;;
    *)
      printf '%s\n' 'error: refusing to reset the database: DATABASE_URL host must be loopback (127.0.0.1, localhost, or [::1])' >&2
      return 1
      ;;
  esac

  if [[ "$database" != "aspot_journey" ]]; then
    printf '%s\n' 'error: refusing to reset the database: DATABASE_URL database must be exactly "aspot_journey"' >&2
    return 1
  fi

  if [[ -n "$query" ]]; then
    local -a pairs=()
    local pair name
    local IFS='&'
    read -r -a pairs <<< "$query"
    for pair in "${pairs[@]}"; do
      name="${pair%%=*}"
      case "$name" in
        schema | connection_limit | connect_timeout | pool_timeout | \
          socket_timeout | sslmode | pgbouncer | statement_cache_size) ;;
        *)
          printf '%s\n' 'error: refusing to reset the database: DATABASE_URL query parameters may not change the connection target' >&2
          return 1
          ;;
      esac
    done
  fi

  local guard_source="${BASH_SOURCE[0]}"
  local guard_dir='.'
  if [[ "$guard_source" == */* ]]; then
    guard_dir="${guard_source%/*}"
  fi
  if ! node "$guard_dir/core-journey-container-guard.js"; then
    return 1
  fi

  return 0
}
