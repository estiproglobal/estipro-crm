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
| 5 | Netlify: sign up with the company GitHub account, connect the `estipro-crm` repo. | Hosting for the app. |
| 6 | Hostinger: create the `crm@estiproglobal.com` mailbox for sign-in emails, and later add the `crm` DNS record. | Sign-in links and the address `crm.estiproglobal.com`. |
| 7 | The backup key: keep the private key on a USB stick and on paper (see `docs/BACKUP-RESTORE.md`). | Only you can open a backup. |
| 8 | Which BDE pilots it for the first week. | One person first, next to the sheet. |
| 9 | Go-live approval: production project, real import, invites. | Nothing goes live without your OK (CLAUDE.md rule 9). |
