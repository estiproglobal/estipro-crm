# Backups and restore

Decision 46. Every night at 06:30 PKT, GitHub makes a copy of the whole CRM database, locks it with a key only Ali holds, and keeps it for 30 days. The job is `.github/workflows/backup.yml`.

**Status (10 Dec 2026):** set up and working (decision 84). Make the key with `age-keygen -pq=false`: age 1.4 makes a post-quantum key by default, and the older `age` the GitHub job installs cannot use it.

## What is set up once (Stage 6C, with Ali)

1. **The key pair.** Claude makes a lock and key on Ali's PC with the `age` tool:
   - the **public key** (the lock) goes in `ops/backup-public-key.txt` and is committed. Anyone can lock a backup with it; nobody can open one.
   - the **private key** (the key) is saved to a USB stick and a printed copy. Ali also keeps it on his PC in `D:\Business\CRM backups\` (decision 84). Without it no backup can be opened, so Ali keeps two copies in different places.
2. **The database address.** In Supabase: Project, Connect, **Session pooler**, copy the connection string with the database password filled in. In GitHub: the repo, Settings, Secrets and variables, Actions, New repository secret, name `SUPABASE_DB_URL`, paste it. (The session pooler is used because GitHub's machines cannot reach Supabase's direct address.)
3. **First run.** GitHub, Actions, Nightly backup, Run workflow. A green tick and a file named `estipro-crm-YYYY-MM-DD.dump.age` under the run mean it worked.

Until both 1 and 2 exist, the nightly job runs, says "Backups are not set up yet", and does nothing.

## How to restore (tested once before go-live)

Restore into a **new, empty** Supabase project first, never over the live one, then check it and switch only if Ali agrees.

1. Download the backup: GitHub, Actions, Nightly backup, pick the night, download `estipro-crm-backup`, unzip.
2. Unlock it with the private key:
   `age -d -i path/to/private-key.txt -o crm.dump estipro-crm-YYYY-MM-DD.dump.age`
3. Create the scratch Supabase project (same region, US East) and copy its Session pooler connection string.
4. Put the data back:
   `pg_restore --no-owner --no-privileges --clean --if-exists -d "SCRATCH_CONNECTION_STRING" crm.dump`
   Supabase's own system schemas may print warnings for objects that already exist; those are expected. Errors in `public` or `crm_private` are not.
5. Check it: sign in to a local copy of the app pointed at the scratch project and confirm the company count, today's follow-ups and the newest timeline entries match the live CRM for that night.
6. Write down the date, the backup used, the counts compared and how long it took in the table below. Delete `crm.dump` and the scratch project afterwards.

## Restore tests

| Date | Backup used | Checked | Time taken | By |
|---|---|---|---|---|
| 10 Dec 2026, 11:25 PM PKT | Run #10, `estipro-crm-2026-12-10.dump.age` (608 KB, taken 11:21 PM PKT) | Unlocked with Ali's key; `pg_restore --list` read 753 entries; row counts of all 59 tables (public, crm_private, auth) equal to the live database, for example 123 companies, 127 follow-ups, 143 activities, 8 sign-in accounts. Not loaded into a running database: Ali's PC has the PostgreSQL tools but no server. | About 5 minutes | Claude |

## If Supabase pauses or the database grows

Supabase's free plan pauses a project after a week with no use and has no backups of its own. Daily use prevents the pause. If the database passes about 400 MB, or a pause ever happens, move to Supabase Pro (about $25 a month, with daily backups included) and keep this job as a second copy.
