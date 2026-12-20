#!/usr/bin/env bash
# Restore an encrypted backup into the STAGING database and print row counts.
# Never points at production: it refuses the live project's address.
#
#   STAGING_DB_URL='postgresql://...staging...' ./scripts/restore-drill.sh woi-2027-01-03.dump.age ~/keys/woi-backup.agekey
#
# Needs: age, pg_restore 17, psql 17. See docs/BACKUPS.md.
set -euo pipefail

LIVE_REF="ntugltfyugwnnelihsgo"   # the live Supabase project: never restore over it
dump="${1:?usage: restore-drill.sh <file.dump.age> <age identity file>}"
identity="${2:?usage: restore-drill.sh <file.dump.age> <age identity file>}"
: "${STAGING_DB_URL:?set STAGING_DB_URL to the staging connection string}"

if [[ "$STAGING_DB_URL" == *"$LIVE_REF"* ]]; then
  echo "Refusing: STAGING_DB_URL points at the live project ($LIVE_REF)." >&2
  exit 2
fi

work=$(mktemp -d)
trap 'shred -u "$work"/* 2>/dev/null || true; rmdir "$work"' EXIT
umask 077

echo "Decrypting $dump ..."
age --decrypt --identity "$identity" --output "$work/woi.dump" "$dump"

echo "Checking the dump has every table ..."
pg_restore --list "$work/woi.dump" | node "$(dirname "$0")/check-backup.mjs"

# Use a FRESH staging project: sign-ins first (profiles point at them), then
# everything in public, which also brings back the sign-up trigger on auth.users.
# Extensions live outside the public schema, so the dump doesn't carry them.
trgm_schema=$(pg_restore -f - --schema=public "$work/woi.dump" | grep -o '[a-z_]*\.gin_trgm_ops' | head -1 | cut -d. -f1 || true)
echo "Turning on pg_trgm in schema ${trgm_schema:-extensions} ..."
psql "$STAGING_DB_URL" -q -c "create schema if not exists ${trgm_schema:-extensions}; create extension if not exists pg_trgm with schema ${trgm_schema:-extensions};"

echo "Restoring sign-ins (auth.users) into staging ..."
pg_restore --data-only --no-owner --schema=auth --table=users --dbname="$STAGING_DB_URL" "$work/woi.dump"

echo "Restoring public tables, functions and data into staging ..."
pg_restore --clean --if-exists --no-owner --no-privileges --schema=public --dbname="$STAGING_DB_URL" "$work/woi.dump" || {
  echo "pg_restore reported errors above. Extension-owned objects often warn and are safe to ignore; anything else, stop and look." >&2
}

echo "Row counts on staging:"
psql "$STAGING_DB_URL" -At -c "
  select 'profiles', count(*) from public.profiles
  union all select 'ideas', count(*) from public.ideas
  union all select 'idea_comments', count(*) from public.idea_comments
  union all select 'groups', count(*) from public.groups
  union all select 'missions', count(*) from public.missions
  order by 1;"
echo "Done. Write the date and these counts in docs/BACKUPS.md under 'Drill log'."
