#!/usr/bin/env bash
# Applies new db/migrations/*.sql files in name order and records each one
# They run as the API's role, because tables made as postgres can't be written by the API
#
#   DATABASE_URL=... db/migrate.sh status     # what's applied and what's pending
#   DATABASE_URL=... db/migrate.sh apply      # apply what's pending (asks first)
#   DATABASE_URL=... db/migrate.sh baseline   # mark every file as applied without
#                                             # running it (once, on a database that
#                                             # already has them all)
#
# MIGRATE_ROLE changes the role (default rhythm), and MIGRATE_YES=1 skips the prompt
#
# Each file runs in one psql session and stops at its first error
# A file without BEGIN/COMMIT that fails partway is left half applied and not recorded
set -euo pipefail

cmd="${1:-status}"
dir="$(cd "$(dirname "$0")" && pwd)/migrations"
role="${MIGRATE_ROLE:-rhythm}"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "DATABASE_URL is not set" >&2
  exit 2
fi

q() { psql "$DATABASE_URL" -X -q -A -t -v ON_ERROR_STOP=1 "$@"; }

db="$(q -c 'select current_database()')"

# Created as the role, so the role can write to it
ensure_ledger() {
  q -c "SET client_min_messages TO warning" -c "SET ROLE \"$role\"" -c "
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      checksum   TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )" >/dev/null
}

checksum() { shasum -a 256 "$1" | cut -d' ' -f1; }

applied() { q -c "select filename from schema_migrations order by filename"; }

pending() {
  local done
  done="$(applied)"
  for f in "$dir"/*.sql; do
    [[ -e "$f" ]] || continue
    local name
    name="$(basename "$f")"
    if ! grep -qxF "$name" <<<"$done"; then echo "$name"; fi
  done
}

confirm() {
  [[ "${MIGRATE_YES:-}" == "1" ]] && return 0
  read -r -p "$1 on database '$db'? [y/N] " answer
  [[ "$answer" == "y" || "$answer" == "Y" ]]
}

ensure_ledger

case "$cmd" in
  status)
    echo "database: $db"
    echo "applied:"; applied | sed 's/^/  /'
    echo "pending:"; pending | sed 's/^/  /'
    # A recorded file that was edited after it ran
    while IFS='|' read -r name sum; do
      [[ -z "$name" ]] && continue
      if [[ -f "$dir/$name" && "$(checksum "$dir/$name")" != "$sum" ]]; then
        echo "changed since applied: $name"
      fi
    done < <(q -F '|' -c "select filename, checksum from schema_migrations")
    ;;
  apply)
    todo="$(pending)"
    if [[ -z "$todo" ]]; then echo "nothing to apply on $db"; exit 0; fi
    echo "pending on $db:"; sed 's/^/  /' <<<"$todo"
    confirm "Apply these as role '$role'" || { echo "not applied"; exit 1; }
    while read -r name; do
      echo "applying $name"
      if ! q -c "SET ROLE \"$role\"" -f "$dir/$name"; then
        echo "FAILED: $name (not recorded; check whether it applied partway)" >&2
        exit 1
      fi
      q -c "SET ROLE \"$role\"" \
        -c "INSERT INTO schema_migrations (filename, checksum) VALUES ('$name', '$(checksum "$dir/$name")')" >/dev/null
    done <<<"$todo"
    echo "done"
    ;;
  baseline)
    todo="$(pending)"
    if [[ -z "$todo" ]]; then echo "nothing to record on $db"; exit 0; fi
    echo "will record as applied (without running) on $db:"; sed 's/^/  /' <<<"$todo"
    confirm "Record these" || { echo "not recorded"; exit 1; }
    while read -r name; do
      q -c "SET ROLE \"$role\"" \
        -c "INSERT INTO schema_migrations (filename, checksum) VALUES ('$name', '$(checksum "$dir/$name")')" >/dev/null
    done <<<"$todo"
    echo "recorded $(wc -l <<<"$todo" | tr -d ' ') files"
    ;;
  *)
    echo "usage: db/migrate.sh status|apply|baseline" >&2
    exit 2
    ;;
esac
