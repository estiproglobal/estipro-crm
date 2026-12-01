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
| 7 | The backup key: keep the private key on a USB stick and on paper (see `docs/BACKUP-RESTORE.md`). | Only you can open a backup. |
| 8 | Which BDE pilots it for the first week. | One person first, next to the sheet. |
| 9 | Go-live approval: production project, real import, invites. | Nothing goes live without your OK (CLAUDE.md rule 9). |

## Where we stopped (1 Dec 2026)

- **Live site:** https://crm.estiproglobal.com (decision 51), connected to the Supabase test project `estipro-crm-test` (US East). Builds from `main` on every upload. The old address https://crm-estipro.netlify.app still works too (it does not forward).
- **DNS at Hostinger (estiproglobal.com):** CNAME `crm` to `crm-estipro.netlify.app`, and TXT `subdomain-owner-verification` (Netlify's proof of ownership; leave it in place). HTTPS is Netlify's free Let's Encrypt certificate, renewed by Netlify.
- **People:** Ali (admin) and the four BDEs have accounts (decision 47). On 1 Dec Ali sent each BDE a one-time sign-in link by WhatsApp (decision 48). The links file `import/invite-links.txt` stays on Ali's PC only; delete it once all four have signed in.
- **Data:** the real follow-up sheet is in the test project (decision 49): 118 companies, 30/30/29/29 per BDE, each with one next step from Tue 1 Dec to Mon 14 Dec.
- **All four BDEs got access at once**, on the test project, so step 8 (one pilot BDE) is now a choice of who reports back first rather than who gets access.
- **1 Dec evening:** none of the four had signed in. Their links were made at 3:31 AM and last one hour, so they had run out by the shift. Fix (decision 50): a link is now used once, to choose a password, and after that everyone signs in with email and password. New links must be opened within the hour. Ali's test account `adrianm@` (BDE) added.

### Open items, in order

1. **Rotate two secrets (urgent).** The Supabase secret key and the database password were pasted into the chat on 1 Dec and still work. In Supabase: new secret key then delete the old one; reset the database password; update `.env.local`. Claude then checks both connect.
2. **Hear back from the BDEs:** who signed in, anything slow or confusing. Claude can see sign-ins from its side.
3. **`crm@estiproglobal.com` mailbox** (step 6), then Claude connects it to Supabase so the CRM emails its own sign-in links. Until then, every new sign-in needs a link from Claude.
4. **Backup key** (step 7) and the first backup run, then the restore test (`docs/BACKUP-RESTORE.md`).
5. **Two hand fixes after the import:** My Roofing Crew (proposal sent: add the job at Price sent if still open) and Industrial Facilities Solutions (closed: add the won job and payment); four phone numbers that are not 10-digit US numbers; Seve or Steve at FCF Drywall.
6. **Go-live approval** (step 9): production Supabase project or keep the current one, the real import, invites, retire the sheet. The address `crm.estiproglobal.com` is already done.

### How Claude works with the test project

- Settings live in `.env.local` on Ali's PC (never uploaded). The database password has special characters, so tools must percent-encode it before use.
- Database changes: `npx supabase db push --db-url <address>`; one-off checks: `npx supabase db query --remote=<address>` (one statement per call). Security check: `npx supabase db advisors --remote=<address> --type security` (clean on 1 Dec).
- New sign-in link for someone: generate a magic link with the secret key and send them `https://crm.estiproglobal.com/auth/confirm?token_hash=...&type=magiclink` (the confirm page keeps previews from using it up). It lasts one hour, so make it when the person is ready to open it. It leads to "Choose your password".
- The service key cannot read or write `public.users` (by design). Add a CRM profile with SQL through the database address instead.
