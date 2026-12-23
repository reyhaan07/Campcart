#!/usr/bin/env bash
# Encrypted database backup. Used by .github/workflows/backup.yml; runnable by hand too.
#   SUPABASE_DB_URL   Supabase "Session pooler" connection string (Connect → Session pooler)
#   BACKUP_PASSPHRASE long random passphrase; without it the backup can't be opened
#   PG_DUMP           pg_dump binary (default: pg_dump on PATH); must be >= the server's Postgres version
#   OUT               output file (default: campcart-<UTC time>.dump.gpg)
# The plain dump only ever exists in a private temp folder and is deleted; only the encrypted file is kept,
# because the repository is public and its workflow artifacts can be downloaded by others.
set -euo pipefail
: "${SUPABASE_DB_URL:?set SUPABASE_DB_URL}" "${BACKUP_PASSPHRASE:?set BACKUP_PASSPHRASE}"
PG_DUMP="${PG_DUMP:-pg_dump}"
OUT="${OUT:-campcart-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg}"
tmp="$(mktemp -d)"; chmod 700 "$tmp"; trap 'rm -rf "$tmp"' EXIT

# App data (public), RLS helpers (private) and sign-in accounts (auth). Files in Storage are not included.
"$PG_DUMP" "$SUPABASE_DB_URL" --format=custom --no-owner --no-privileges \
  --schema=public --schema=private --schema=auth --file="$tmp/db.dump"
[ -s "$tmp/db.dump" ] || { echo "pg_dump produced an empty file" >&2; exit 1; }

gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
  --symmetric --cipher-algo AES256 --output "$OUT" "$tmp/db.dump" 3<<<"$BACKUP_PASSPHRASE"
echo "wrote $OUT ($(du -h "$OUT" | cut -f1))"
