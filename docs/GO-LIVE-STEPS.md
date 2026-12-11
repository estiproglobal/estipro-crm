# Stage 6C: what Ali does

Claude builds everything else. These are the steps only Ali can do (accounts, passwords, approvals). Do them one at a time, when Claude asks. Never paste a password or key into the chat: put it in the file Claude names.

## Step 1: the test database (done 1 Dec 2026)

Done: project `estipro-crm-test` in East US, all migrations applied, Supabase security check clean, Ali signed in as admin (`alizc@estiproglobal.com`) with a one-time link. To run the app against it: double-click `Start CRM (test database).cmd`. The demo with fictional data: `Open CRM in browser.cmd`.

The plan runs everything on a **test** project first. The real (production) project comes at go-live. Supabase's free plan allows two projects, so this costs nothing.

1. Go to **supabase.com** and click **Start your project**. Sign in with **GitHub**, using the company account (`estiproglobal`), so the CRM's code and database sit under the company.
2. If asked for an organization, name it **Estipro Global**, type **Company**, plan **Free**.
3. Click **New project**:
   - Name: `estipro-crm-test`
   - Database password: click **Generate a password**, then copy it into your password manager under "Supabase estipro-crm-test". You will need it once in step 6.
   - Region: **East US (North Virginia)** (decision 45)
   - Click **Create new project** and wait about two minutes until the dashboard loads.
4. Open the file `.env.local` in the `EPG CRM` folder with Notepad (Claude created it; it is never uploaded to GitHub).
5. In Supabase, click **Connect** at the top of the project:
   - Copy the **Project URL** into the line `NEXT_PUBLIC_SUPABASE_URL=`.
   - Go to **Project Settings, API Keys**. Copy the **Publishable key** into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=` and the **Secret key** (click Reveal) into `SUPABASE_SECRET_KEY=`.
6. Back in **Connect**, choose **Session pooler**, copy the connection string, replace `[YOUR-PASSWORD]` with the password from step 3, and paste it into the line `SUPABASE_DB_URL=`.
7. Save the file and tell Claude "Supabase test is ready".

Claude then loads the CRM's tables and rules into the test project, runs the tests against it, and shows you sign-in working with a test account.

## Later steps (Claude asks when each is needed)

| Step | What | Why |
|---|---|---|
| 2 (done, decision 47) | The team list: full name, calling name, company email, role (BDE, manager, admin), campaigns. And who the manager is. | To invite people. Only company addresses can sign in. |
| 3 (done, decision 49) | Who owns the 118 imported companies (one BDE each, split evenly, or by trade). | The import gives every company an owner. |
| 4 (done, decision 49) | Answers on the import preview: the 9 merges, and the 8 rows that need a person. | Before real data goes into the test project. |
| 5 (done: crm-estipro.netlify.app, test database) | Netlify: sign up with the company GitHub account, connect the `estipro-crm` repo. | Hosting for the app. |
| 6 (address done 1 Dec, decision 51) | Hostinger: create the `crm@estiproglobal.com` mailbox for sign-in emails. The `crm` DNS record is in. | Sign-in links. |
| 7 (done 10 Dec, decision 84) | The backup key: keep the private key on a USB stick and on paper (see `docs/BACKUP-RESTORE.md`). | Only you can open a backup. |
| 8 (done 11 Dec: Zainab is the de facto pilot) | Which BDE pilots it for the first week. | One person first, next to the sheet. |
| 9 (done 11 Dec, decision 90) | Go-live approval: production project, real import, invites. | Nothing goes live without your OK (CLAUDE.md rule 9). |

## Where we stopped (1 Dec 2026)

- **Live site:** https://crm.estiproglobal.com (decision 51), connected to the Supabase test project `estipro-crm-test` (US East). Builds from `main` on every upload. The old address https://crm-estipro.netlify.app still works too (it does not forward).
- **DNS at Hostinger (estiproglobal.com):** CNAME `crm` to `crm-estipro.netlify.app`, and TXT `subdomain-owner-verification` (Netlify's proof of ownership; leave it in place). HTTPS is Netlify's free Let's Encrypt certificate, renewed by Netlify.
- **People:** Ali (admin) and the four BDEs have accounts (decision 47). On 1 Dec Ali sent each BDE a one-time sign-in link by WhatsApp (decision 48). The links file `import/invite-links.txt` stays on Ali's PC only; delete it once all four have signed in.
- **Data:** the real follow-up sheet is in the test project (decision 49): 118 companies, 30/30/29/29 per BDE, each with one next step from Tue 1 Dec to Mon 14 Dec.
- **All four BDEs got access at once**, on the test project, so step 8 (one pilot BDE) is now a choice of who reports back first rather than who gets access.
- **1 Dec evening:** none of the four had signed in. Their links were made at 3:31 AM and last one hour, so they had run out by the shift. Fix (decision 50): a link is now used once, to choose a password, and after that everyone signs in with email and password. New links must be opened within the hour. Ali's test account `adrianm@` (BDE) added.

### Open items, in order

1. ~~Rotate two secrets~~ **Done 3 Dec, 2:40 AM PKT.** New secret key `crm-server-3-dec`, the old one deleted; new database password; both in `.env.local` and checked by Claude. The live site never used the secret key.
2. **Done 11 Dec (Ali takes it over):** Ali gathers the BDEs' feedback himself, including whether anyone has seen "Could not reach the CRM" (QA R2), and brings any problems back to be recorded and fixed. On 11 Dec the live database showed Zainab (52 logs in 7 days), Muqeet and Hassaan working in the CRM; Mouzam signed in with no logs; Mursaleen and Bakht not yet signed in (they can use Email link on the sign-in page). Was: **Hear back from the BDEs:** who signed in, anything slow or confusing. Claude can see sign-ins from its side. **4 Dec, 2:17 AM PKT: none of the four had ever signed in** (the 1 Dec links ran out). A fifth BDE, Jalen (Bakht Hussain, `jalen@`), was added (decision 69). Fresh links for all five are made with `scripts/sign-in-links.mjs` when they are ready to open them (decision 70).
3. **`crm@estiproglobal.com` mailbox** (step 6). **Connected 10 Dec (decision 83):** mailbox made by Ali; SMTP login and a test send checked by Claude; Supabase custom SMTP on (`smtp.hostinger.com`, 465, sender "Estipro CRM"); the Magic link template sends `https://crm.estiproglobal.com/auth/confirm?token_hash=...&type=magiclink` (text in `docs/email-templates/magic-link.html`). First test link sent to `alizc@` at 11:01 PM PKT; Ali confirmed it arrived and led to "Choose your password". **Switched on 10 Dec, 11:08 PM PKT** with Ali's OK: on Netlify `MAIL_LINKS=on` added and `APP_URL` changed from the old `crm-estipro.netlify.app` to `https://crm.estiproglobal.com`, then redeployed (27 s). Checked on the live site, signed out: the Email link tab shows and a link request for `adrianm@` is accepted. **Item done.**
4. **Backup key** (step 7) and the first backup run, then the restore test (`docs/BACKUP-RESTORE.md`). **Done 10 Dec (decision 84):** key pair made, lock committed (`5acde99`), `SUPABASE_DB_URL` secret added by Ali, first run #10 green (608 KB), backup unlocked on Ali's PC and all 59 tables matched the live row counts.
5. ~~**Two hand fixes after the import:**~~ **Dropped 10 Dec (decision 82):** the preloaded companies are archived (decision 71), so there is nothing to fix. Was: My Roofing Crew (proposal sent: add the job at Price sent if still open) and Industrial Facilities Solutions (closed: add the won job and payment); four phone numbers that are not 10-digit US numbers; Seve or Steve at FCF Drywall.
6. **Done 11 Dec (decision 90):** the current project `estipro-crm-test` is the real CRM database; import and invites are settled; the Google sheet is retired (view only) on Mon 14 Dec, which Ali does himself. 6C and 6D are approved. Was: **Go-live approval** (step 9): production Supabase project or keep the current one, the real import, invites, retire the sheet. The address `crm.estiproglobal.com` is already done.

### Next step (2 Dec 2026): Stage 6D

The live site was tested as the BDE test account on 1 and 2 Dec: `docs/QA-REPORT-2026-12-01.md` (52 items). Ali then chose to replace Focus mode with Dialer mode (decisions 52 to 56). Both are planned in **`docs/PLAN-6D.md`**, and were built on Ali's PC on 2 Dec (see "Stage 6D upload" below). Items 1 (secrets) and 4 (backups) above matter for it: PLAN-6D section 0 checks the secrets first and takes a manual `pg_dump` before every migration. The QA run left three fake companies on `adrianm@` (EP-0120, EP-0121, EP-0122) to delete first; EP-0120 carries a fake $99,999 pending payment.

### Stage 6D upload (built 2 Dec, waiting)

Stage 6D is built and tested on Ali's PC (`docs/PLAN-6D.md`, "Where 6D stands"). The order, each step only with Ali's OK:
1. Ali rotates the secret key and the database password (open item 1 above) and Claude checks both connect from `.env.local`.
2. Backup, kept on Ali's PC outside the project: `"C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" --format=custom --no-owner --file "D:\Business\CRM backups\estipro-crm-test-<date>.dump" "<database address from .env.local>"`. Check the file is not empty.
3. Remove the QA run's fake records: `psql ... -f scripts/qa-cleanup.sql` (it refuses to change anything unless it finds exactly EP-0120 to EP-0122 on `adrianm@`).
4. Migrations 22 to 26: `npx supabase db push --db-url <address>`, then the security advisor (must stay clean).

**Done on 3 Dec, 2:40 to 3:00 AM PKT:** steps 1 to 4. Backup `D:\Business\CRM backups\estipro-crm-test-2026-12-03-before-6d.dump` (934 KB, every table, checked with `pg_restore --list`). QA clean-up removed EP-0120 to EP-0122, 2 jobs, the $99,999 payment, 4 contacts and the saved view (119 companies left). Migrations 22 to 27 applied (27 pins one function's search path, which the advisor asked for); security advisor: no issues. A rolled-back check as `adrianm@` ran Today, the overview, Companies, Pipeline, search, a company page and a Dialer capture on the real data. The old live code works with the new database until the upload.
5. Upload the code outside the shift (5 PM to 2 AM PKT). Do **not** set `MAIL_LINKS` on Netlify until the `crm@` mailbox sends sign-in links; until then the sign-in page shows only the Password tab.
6. Ali's hands-on script, PLAN-6D section 3.

Since 6D the browser talks to the Supabase project directly (decision 64), so the Supabase address must stay in the page's security policy; it is read from `NEXT_PUBLIC_SUPABASE_URL` on every request.

### How Claude works with the test project

- Settings live in `.env.local` on Ali's PC (never uploaded). The database password has special characters, so tools must percent-encode it before use.
- Database changes: `npx supabase db push --db-url <address>`; one-off checks: `npx supabase db query --remote=<address>` (one statement per call). Security check: `npx supabase db advisors --remote=<address> --type security` (clean on 1 Dec).
- New sign-in link for someone: `node scripts/sign-in-links.mjs` (the five BDEs) or `node scripts/sign-in-links.mjs <email> ...`. It writes `https://crm.estiproglobal.com/auth/confirm?token_hash=...&type=magiclink` links with a short message into `import/invite-links.txt` (the confirm page keeps previews from using them up). Each lasts one hour, so make them when the people are ready to open them. They lead to "Choose your password" (checked end to end on 4 Dec with the test account).
- New team member: create the sign-in account with the secret key (`auth.admin.createUser`, email confirmed, no password), then add the CRM profile row in `public.users` with SQL through the database address (role, campaigns, calling name, manager).
- The service key cannot read or write `public.users` (by design). Add a CRM profile with SQL through the database address instead.

## Stage 7 upload, on hold until 30 Dec 2026 (decisions 103 and 108)

All of Stage 7 (7A to 7D) is built and approved on Ali's PC and saved on the GitHub branch `stage-7`. It is not live. The live site and database are as they were on 11 Dec (commit `b6825da`, migrations up to 29).

Netlify's free credits ran out on 11 Dec (decision 108): production builds are paused until the cycle resets on 30 Dec. Nothing can go live before then, not even a one-line fix. Check the Netlify "Usage & billing" page shows credits again before starting.

When Ali approves the upload, outside the shift and in this order:

1. Take a fresh manual backup. The file `estipro-crm-test-2026-12-11-before-7b.dump` in `D:\Business\CRM backups` is empty (0 bytes, from a stopped upload) and is not a backup.
2. Apply migrations 30 onward to the live database (30 to 38 as of 11 Dec; 37 hides other BDEs' companies from a BDE, decision 109; 38 is the QA fixes, decision 110).
3. Run the security check.
4. Put `stage-7` onto `main` and push. This rebuilds the live site and costs about 15 Netlify credits; do it once, not fix by fix.
5. Check the live Command center and Settings as an admin, and Today as a BDE.

For inviting people from Settings (decision 104): the hosting site needs the server key `SUPABASE_SECRET_KEY`. Check it is set on Netlify before the upload; Ali pastes it there himself if it is missing. The backup job starts writing the "Last backup" time the night after migration 35 is applied and `main` has the new job file.
