#!/bin/sh
# Rebuilds the legacy schema in a throwaway database, to inspect it and to test the importer against the real
# table definitions. Never point this at a live server: it drops the database it is given.
#
#   rebuild.sh <psql-connection-user> <database> <path-to-supabase-folder>
#
# The legacy files have no order, so every pass applies whatever can be applied until nothing more can.
set -eu
user=$1 db=$2 src=$3
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
case $db in legacy_*) ;; *) echo "database name must start with legacy_" >&2; exit 1 ;; esac
psql -qU "$user" -d postgres -c "drop database if exists $db" -c "create database $db"
psql -qU "$user" -d "$db" -v ON_ERROR_STOP=1 -f "$here/supabase-stubs.sql" >/dev/null
find "$src" -name '*.sql' | sort > "$work/todo"
while :; do
  applied=0; : > "$work/next"; : > "$work/errors"
  while read -r file; do
    sed -E '/^ *(begin|commit) *; *$/d; s/create extension[^;]*(pg_cron|pg_net|supabase_vault)[^;]*;//Ig' "$file" > "$work/one.sql"
    if psql -qU "$user" -d "$db" -v ON_ERROR_STOP=1 -1 -f "$work/one.sql" > "$work/out" 2>&1; then
      applied=$((applied + 1))
    else
      echo "$file" >> "$work/next"
      echo "$(basename "$file"): $(grep -m1 ERROR "$work/out" | sed 's/.*ERROR: *//')" >> "$work/errors"
    fi
  done < "$work/todo"
  mv "$work/next" "$work/todo"
  [ "$applied" -eq 0 ] && break
done
echo "not applied: $(wc -l < "$work/errors") of $(find "$src" -name '*.sql' | wc -l)"
cat "$work/errors"
rm -rf "$work"
