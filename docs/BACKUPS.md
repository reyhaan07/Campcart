# Database backups

The free Supabase plan has no downloadable backups, so `.github/workflows/backup.yml` makes one every night at 02:00 IST.
It keeps the last 14 as **encrypted** workflow artifacts. They are encrypted because the repository is public, and
artifacts of a public repository can be downloaded by others. Without the passphrase a backup is unreadable.

What's inside: the `public` (app data), `private` (security helpers) and `auth` (sign-in accounts) schemas.
**Not** inside: files in Supabase Storage (product photos, college IDs, payment screenshots).

## Turn it on (once)

In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, add two secrets:

| Name | Value |
|---|---|
| `SUPABASE_DB_URL` | Supabase dashboard → **Connect** → **Session pooler** → copy the URI and put the database password in it. Use the *Session pooler*, not *Direct connection*, because GitHub's runners can't reach the direct address. |
| `BACKUP_PASSPHRASE` | A long random passphrase (for example 5–6 random words). **Also keep a copy somewhere safe outside GitHub.** If it's lost, the backups can't be opened. |

Then **Actions → Nightly database backup (encrypted) → Run workflow** to make the first one now. Until both secrets
exist, the job finishes with a warning and does nothing.

## Restore

1. Actions → pick a run of *Nightly database backup* → download the `campcart-db-…` artifact and unzip it.
2. Decrypt (asks for the passphrase):
   ```bash
   gpg --output campcart.dump --decrypt campcart-backup.dump.gpg
   ```
3. Restore into a **new, empty** Supabase project (never over the live one), with a Postgres 17 `pg_restore`:
   ```bash
   pg_restore --no-owner --no-privileges --dbname "<new project's session pooler URI>" campcart.dump
   ```
   To look at the data without restoring: `pg_restore --list campcart.dump`, or restore into a local Postgres.

The script that makes the backup is `scripts/backup-db.sh`. You can run it by hand with the same two values as
environment variables (and `PG_DUMP` pointing to a Postgres 17 `pg_dump`).
