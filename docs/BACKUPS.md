# Backups, restore drill and staging

Three layers, cheapest first. Nothing here touches the live site until you add the secrets.

| Layer | What | Kept | Cost | Status |
| --- | --- | --- | --- | --- |
| Supabase daily backups | Whole database, restored from the dashboard | 7 days | Included in Pro ($25/mo) | Needs the Pro plan |
| Weekly off-site copy | Encrypted pg_dump of public, auth and storage tables, made by GitHub Actions | 90 days | Free | Needs 2 secrets (below) |
| Point-in-time recovery | Restore to any second | 7+ days | Pro add-on, about $100/mo | Later, once money moves through the site |

## Weekly off-site copy (.github/workflows/backup.yml)

Runs Sundays at 3:00 AM Phoenix and on demand (Actions > Weekly database backup > Run workflow).
It dumps the database, checks the dump holds every table the migrations create (`scripts/check-backup.mjs`),
encrypts it with [age](https://age-encryption.org), deletes the plain copy, and keeps only the encrypted file.
The repository is public, so the encryption is what keeps the copy private: without the private key the file is noise.

### One-time setup (about 10 minutes)
1. Make a key pair on your own computer: install age (`winget install FiloSottile.age` on Windows,
   `brew install age` on a Mac), then run `age-keygen -o woi-backup.agekey`.
   - The file holds the **private key**. Keep it off GitHub and off the server: a password manager entry
     plus one offline copy (USB stick). Losing it means the backups can't be opened.
   - The line `# public key: age1...` is the **public key**.
2. In GitHub: repository Settings > Secrets and variables > Actions > New repository secret:
   - `BACKUP_AGE_PUBLIC_KEY` = the `age1...` public key
   - `SUPABASE_DB_URL` = Supabase > Connect > Session pooler connection string, with the database password filled in
3. Run the workflow once by hand and check the summary says every table is there.

## Monthly restore drill (about 20 minutes)

A backup nobody has restored is a hope, not a backup.
1. Make a **fresh** free Supabase project named `woi-staging` (or reset the existing staging one).
2. Download the newest `woi-db-YYYY-MM-DD` artifact from the workflow run and unzip it.
3. With age and the Postgres 17 tools installed, run:
   `STAGING_DB_URL='<staging session pooler string>' ./scripts/restore-drill.sh woi-YYYY-MM-DD.dump.age ~/path/woi-backup.agekey`
   The script refuses to run against the live project.
4. Write the date and row counts below.

### Drill log
| Date | Backup file | Profiles | Ideas | Result |
| --- | --- | --- | --- | --- |
| 2026-12-20 | Rehearsal on a local Postgres 16 copy (demo data), not the live database | 4 | 62 | Restored with no errors; the script and checker work. First real drill after the secrets are added. |

## Staging (a safe copy to try changes on)

- One more Supabase project, `woi-staging`, on the free plan. Run the migrations there first
  (same SQL editor steps as live) and the seeds for demo content.
- In Vercel > Project > Settings > Environment Variables, set `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY` for the **Preview** environment to the staging project's values,
  and keep the live values on **Production** only. Every pull request preview then talks to staging,
  so trying a branch can never change live data.
- Add the staging address to staging's own Auth redirect list (`https://world-of-ideas-*.vercel.app/**`).
- Order for any database change: staging SQL editor > check the preview > live SQL editor > merge.

## If something goes wrong
- Bad data from the last few days: Supabase dashboard > Database > Backups > restore (Pro).
- Older, or Supabase itself unavailable: restore the newest weekly copy into a new project with the drill
  script (point it at the new project), then switch `VITE_SUPABASE_URL` / key in Vercel Production.
