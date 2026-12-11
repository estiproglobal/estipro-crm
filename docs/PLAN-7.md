# Plan: Stage 7 (Release 2, the admin portal)

**Status: order approved by Ali on 11 Dec 2026 (decisions 91 to 95).** Part 7A is done on Ali's PC (mockups approved, decision 96; admin test in section 2a) and waits for its upload. Each part needs Ali's OK before the next starts. The specs win if anything here differs.

## 0. What Release 2 is

Release 1 put the BDEs on the CRM. Release 2 gives Ali the other side: one place to see every BDE's pipeline, comment on records, and run the CRM without a developer (add people, change wording, set targets).

There are two portals (decision 92): the **BDE portal** and the **admin portal**. There is no separate manager portal. When a manager joins, Ali gives them admin access.

## 1. Where we start from (11 Dec)

- The admin home is three numbers and a list of open jobs.
- Settings holds only the calling name and sign out. Adding a BDE needs database commands.
- The database already has redlines (`comments`), `targets`, `commission_rules`, the close score (`deal_scores`) and `audit_log`. Stage 7 is mostly screens and the queries behind them.
- The admin paths (check a payment, reassign, move a job back, reopen) were never tested on the live site (decision 56).
- No mockups of admin screens exist in the clean look.
- The team has about one week of real data.

## 2. The four parts

### 7A. Mockups and the admin test

- Static mockups in `design/reference-v3/`: admin home (`command.html`), Settings (`settings.html`), a redline on a company page (`record-redline.html`). Screenshots in `design/qa/design-v3/`.
- A test pass of the admin paths on the local demo (fictional data, never the live database): check a payment, reject a payment, reassign a company, move a job back, reopen a won and a lost job, reopen a Not a fit company, a payment above the balance. Fix what fails.
- Hide the commission line and the commission estimate from the BDE's "Your month" block on Today (decision 94). This is the only BDE screen change in Stage 7.
- Done when: Ali approves the mockups and the admin test is clean.

## 2a. What the 7A admin test found (11 Dec)

Tested against the test database with fictional data (`tests/unit/admin-paths.test.ts`, 11 checks) and by reading the screens.

| Path | In the database | On screen |
|---|---|---|
| Check a payment | Works for an admin; a BDE is refused | **No button anywhere.** A recorded payment waits for ever, the job never shows Paid and its payment chase stays paused |
| Remove a payment typed in by mistake | **Not possible for anyone** | None |
| Reassign a company | Works; jobs and open follow-ups move with it; a BDE is refused | Works (Companies, tick rows, Reassign) |
| Move a job back from Price sent | Works for an admin; a BDE is refused | **No button** |
| Reopen a lost job | **Fails:** nothing sets the job's next step, so the follow-up rule refuses it | No button |
| Reopen a won job | Refused while it has any payment, and a payment cannot be removed | No button |
| Reopen a Not a fit or Do not contact company | **Fails** for the same follow-up reason | No button |
| Payment above the balance | Works for an admin with the tick box | Works |

On the live CRM (read only, 11 Dec): one payment waits for a check, $400 on EP-0129 "New test 07", the test account's own test job. No real payment is stuck. No job is lost and no company is closed yet.

**So 7B starts with these, before the home screen:** (1) Check and Reject on a payment, from Needs attention, the Inbox notice and the job card; rejecting removes the payment, writes it to the audit log and restarts the payment chase; (2) Reopen a job (lost, or won with no payment left) and Move back, each asking for the next step; (3) Reopen a closed company, asking for the next step. Each is one database function with tests, so the follow-up rule holds.

**Built 11 Dec on Ali's PC (decision 97), not uploaded:** migration 30 (`admin_action`, `payments_waiting`, payments on each job in `company_stage_detail`). Screens: a "Payments to check" list on the Command center, payments with Check and Remove on the job card, "Move back to Plans received" and "Reopen job" on the job card, "Reopen company" on a closed company. 18 database tests (`tests/unit/admin-paths.test.ts`) and 3 browser tests (`tests/browser/admin.spec.ts`); screenshots in `design/qa/stage-7b/`. 

**Admin home built 11 Dec on Ali's PC (decision 98), not uploaded:** migration 31 (`admin_home`), `src/components/AdminHome.tsx`, 6 database tests (`tests/unit/admin-home.test.ts`), screenshot `design/qa/stage-7b/admin-home-1440.png`. Not done: numbers do not yet open the list behind them (only Needs attention and Closest to close lines open the record), the custom period, and clicking a BDE name to open their queue. 

**Redlines built 11 Dec on Ali's PC (decision 99), not uploaded:** migration 32 (`redline_action`, and `record_work` now says who resolved a redline), the redline box and "Mark resolved" on the record, 5 database tests (`tests/unit/redlines.test.ts`) and 1 browser test. 

**7B finished 11 Dec on Ali's PC (decision 100), not uploaded:** migration 33 (`admin_list`, the "Payment to check" notice), clickable numbers and BDE names, custom dates. **Approved by Ali 11 Dec (decision 101).** It waits for its upload (migrations 30 to 33).

### 7B. Admin home and redlines

Filters: campaign, BDE, period (this month, last month, this quarter, custom).

1. **Number strip:** paid this period against the target (with a pace mark), won not paid, weighted pipeline and open jobs, plans received, plans to won, follow-ups on time with the overdue count.
2. **This shift by BDE:** follow-ups done of due, overdue, calls, connected, samples, dialer captures, last activity. A plain table that refreshes with the page. It is not the real-time Live floor, which stays deferred (decision 37).
3. **Pipeline by BDE by stage:** counts for the four lead stages and the job stages, with the open value.
4. **Needs attention:** price sent and not chased in 3 days; bid due within 5 days with no price; won and unpaid 7 days; jobs with no activity 14 days; records with no next step; follow-ups snoozed 3 times; Awaiting project 10 working days past its date; payments waiting for a check.
5. **Closest to close:** open jobs ranked by close score.
6. **Funnel by BDE:** samples sent, plans received, samples to plans, price sent, won, plans to won, paid, commission estimate, on time, overdue; team total row.

Every number opens the list of records behind it.

**Redlines:** an admin comment on a company or job, pinned at the top of its day on the timeline with an orange left rule. The owner gets a notice and can mark it resolved. No @mentions for now (decision 95).

Speed: the home loads with one database call, in the same way as Today (decision 64).

### 7C. Settings and admin

- **Users:** invite, role, campaigns, calling name, deactivate. Deactivating opens the hand-over wizard: move the person's companies, open jobs and open follow-ups to one user or split them evenly. The follow-up rule must hold after every hand-over.
- **Templates editor,** including the call script for each stage (decision 89). The script lookup also reads the lead stage, so Samples sent, Project asked and Awaiting project can have scripts.
- **Targets:** daily (follow-ups, calls, samples) and monthly (revenue, per campaign and per BDE). Placeholders stay until Ali changes them (decision 93).
- **Commission rule** with an effective date; the estimate shows on the admin home only (decision 94).
- **Picklists, sample sets, stage percentages, default job value.**
- **Cadences:** edit the day offset and the channel of each existing step. No adding or removing steps (decision 95).
- **Export** (CSV, written to the audit log), **audit log page,** **last backup line.**
- The old-style dropdowns left over from decision 42 (company filters, company and contact forms, discovery form, Today's dialogs).

Not built: the "required fields per stage" editor (decision 95), MightyCall mapping, integrations and mailbox settings (Release 3), AI settings (Release 4), wallboard token and pool rules (deferred).

**Status 11 Dec:** the first part is built on Ali's PC (decision 102, migration 34): users and hand-over, targets, commission, stage percentages, lists, sample sets, audit log. Still to build: invite a person, templates and call scripts, cadence timings, export, backup line, a target for one BDE, leftover dropdowns.

**Status 11 Dec:** the second part is built on Ali's PC (decision 104, migration 35): templates and call scripts, follow-up timings, a target for one BDE, invite a person, export, last backup line, the last old dropdowns. 7C is complete and approved by Ali on 11 Dec (decision 105). Nothing from Stage 7 is uploaded until all of it is built; the work is on the GitHub branch `stage-7`, not `main`.

### 7D. Reports v1

Funnel by BDE, time in stage, loss reasons, follow-up discipline. Built last because time in stage and loss reasons need finished jobs, and the team has one week of data (decision 95). Review the list with Ali when 7C is approved: by then the data will show which reports are worth having.

**Status 11 Dec:** built on Ali's PC (decision 106, migration 36): funnel, activity, follow-up discipline, money, time in stage and loss reasons, each with export. Approved by Ali on 11 Dec (decision 107). Left for later, when there is more data: cohort view, splits by source, trade, state and sample set, calling hours by US zone, repeat client share, lifetime value list, print layout.

## 3. How each part is proved

- Built and tested on Ali's PC with the fictional demo data first.
- Unit and database tests for every new rule: admin-only access to each new screen and function, a BDE cannot read commission, targets or the audit log, the hand-over wizard keeps the follow-up rule, every admin home number matches the list behind it.
- Browser tests for the admin paths. `npm run design:lint` clean.
- A short hands-on script for Ali (decision 38).
- Uploads go out outside the BDE shift (5 PM to 2 AM PKT), one at a time with Ali's OK. A manual backup before every database change.

## 4. Open questions

None blocking 7A. Before 7C: the monthly revenue target (until it is set, the paid meter reads "No target set").
