#!/usr/bin/env bash
# Safety guard for prisma/core-journey-db.sh.
#
# Sourced by core-journey-db.sh before it creates a temporary schema or runs
# any Prisma/destructive SQL. The journey reset drops the public schema, so it
# must only ever target a database the caller has explicitly declared
# disposable, on loopback, with the exact journey database name.
#
# This function only inspects environment variables: it opens no connection
# and never prints DATABASE_URL (which may embed credentials).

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

  return 0
}
