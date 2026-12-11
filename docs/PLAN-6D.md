# Stage 6D plan: Dialer mode and the QA fixes

**Status: done. Approved by Ali 11 Dec 2026 at the go-live sign-off (decision 90).** Everything is live: R8 (decision 85, migration 29) on 11 Dec at 12:58 AM PKT, and the 11 Dec fixes (R6, R3 to R5, R7, R9, decisions 86 and 87; the hidden empty call script line, decision 89) at 12:59 AM PKT (commits `4f3caf5`, `b6825da`), with Ali's OK and a backup first. History: planned 2 Dec 2026, approved in outline by Ali (decisions 52 to 56). **Built and tested on Ali's PC on 2 Dec (decisions 57 to 66); not uploaded yet.** See "Where 6D stands" below.

## Where 6D stands (2 Dec 2026)

Done on Ali's PC, nothing on the live site or the live database yet:
- Section 0: decisions D1 to D6 answered (all as recommended, decisions 57 to 62). Mockup approved (decision 63). PostgreSQL 17 command-line tools installed for manual backups. QA clean-up approved and scripted (`scripts/qa-cleanup.sql`, tested on a local copy).
- Section 1: Dialer mode built (migration 26, `src/components/DialerMode.tsx`), Focus mode removed from the app, the keyboard overlay and the palette. Today rail block, sidebar count, palette search, demo captures (`design/qa/stage-6d/dialer-demo.sql`). Acceptance 1.7 checked in tests: phone-only capture 0.09 s on screen, full capture under 1.3 s by keyboard, RLS, matches, convert, drop, undo, shift-day ageing across midnight, 480 px and 1440 px.
- Section 2: all four batches built (migrations 22 to 25). Every QA item has a fix except 39 (Ali's Netlify setting) and 51 (call script wording, content for Templates). Status per item: `docs/QA-REPORT-2026-12-01.md`, top.
- Tests: 186 unit and database tests, 26 of 27 browser tests (the 27th needs the screen-recording tool, as in 6B), the sign-in integration test, design lint, lint, typecheck. Screenshots: `design/qa/stage-6d/`.

Still to do, in order:
1. ~~Ali rotates the Supabase secret key and database password~~ **Done 3 Dec.**
2. ~~Backup, QA clean-up, migrations, security advisor~~ **Done 3 Dec** (GO-LIVE-STEPS "Stage 6D upload"; migrations 22 to 27, advisor clean).
3. **Done 3 Dec, 3:29 AM PKT:** commit `04f50d3` pushed with Ali's OK; live on Netlify about a minute later (security header, sign-in page without the Email link tab, style guide 404, `/crm` sends signed-out visitors to sign-in). Upload the code outside the shift with Ali's OK. The batches were built together and tested together, so Claude recommends **one upload** with all five migrations rather than five (each part depends on the database changes of the ones before; splitting now would ship combinations that were never tested). Netlify can still roll back the code in one click.
4. ~~Ali's hands-on script (section 3) on the live site.~~ **Dropped 11 Dec (Ali):** the 3 Dec re-check ran every step and the BDEs use the CRM daily; Ali approves 6C and 6D at the go-live sign-off instead. **QA re-check on the live site done 3 Dec, 4:00 to 4:40 AM PKT** (marked in `docs/QA-REPORT-2026-12-01.md`): every fixed item passes except 27 and 42 (partly); new findings R1 to R9, the main one R1 (the log box freezes after a note on a company page; closed 10 Dec, decision 82). The three fake companies (EP-0123 to EP-0125) were deleted on 10 Dec with `scripts/test-records-cleanup.sql` (decision 72); the old `scripts/recheck-cleanup.sql` was never run and is deleted (decision 82).
5. ~~Training manual~~ **Done 3 Dec:** version 2, 57 slides. Two new Dialer mode slides, Follow-up mode (key U) in place of Focus mode, sign-in without the Email link tab, every screenshot retaken, checked slide by slide in PowerPoint (`training/README.md`).
6. Closed 11 Dec (decision 88): the "Powered by Netlify" badge stays; hiding it needs a paid Netlify plan. Was: Ali: turn off the "Powered by Netlify" badge (QA item 39). Checked 3 Dec: the new security policy does not block it, it still shows on the live sign-in page.
7. ~~Change 6D-1: Follow-up mode~~ **Built 3 Dec** (below); goes out in the same upload.

## Change 6D-1: Follow-up mode (Ali, 2 Dec, decision 67). Built 3 Dec (decision 68)

Focus mode comes back, unchanged inside, under a new name: **Follow-up mode**. Dialer mode stays as built. Planned 2 Dec, built 3 Dec on Ali's word: key `U`, the old code restored and renamed, its keyboard test passing under the new name (log and next one in 0.20 s), 186 unit and database tests and 27 of 28 browser tests green (the 28th needs the video tool). Screenshot: `design/qa/stage-6d/follow-up-mode-1440.png`.

- **Name:** "Follow-up mode" everywhere: sidebar, page title, keyboard overlay, palette ("Start follow-up mode"), the button on Today, the training manual.
- **Place:** the left sidebar, third item: Today, Dialer mode, **Follow-up mode**, then Pipeline, Companies, Deals, Inbox.
- **Inside:** exactly the old Focus mode: a session over Today's queue, one follow-up at a time with the log box open, "x of y completed", the timer, skipping anyone whose office is closed, Ctrl Enter saves and loads the next one, Esc goes back to Today, and "session complete" at the end. The one-at-a-time view from Today (J then L) stays as well.
- **Where the code is:** removed in 6D, still in git at commit `f30c987`: `FocusSession` in `src/components/ShiftWork.tsx`, `focusable()` in `src/lib/shift.ts`, the `focus` prop and the "Start focus mode" button in `src/components/Today.tsx`, the page wiring in `src/components/Shell.tsx`, `src/lib/workspace.ts` and `src/components/Command.tsx`, and the old tests (`tests/browser/shift.spec.ts` "Focus saves the next step and advances from the keyboard", `tests/unit/shift.test.ts`). Restore them and rename; no database change.
- **Key:** F opens Dialer mode, so Follow-up mode uses `U` (decision 68; Ali can change it).
- **Specs to update when it is built:** PRODUCT-SPEC sections 2 and 3 (sidebar order, keys, Today's button), DESIGN-SYSTEM nothing, CLAUDE.md stage table.
- **Done when:** Follow-up mode is third in the sidebar, runs a session to "complete" by keyboard, the old Focus mode test passes under the new name, and the words "Focus mode" appear nowhere in the app.

**Scope, in Ali's order:**
1. Replace Focus mode with **Dialer mode**, a quick-capture screen for BDEs working the predictive dialer.
2. Fix the bugs in `docs/QA-REPORT-2026-12-01.md` (52 items).

Read first: CLAUDE.md, then this file, then the QA report. The specs (PRODUCT-SPEC section 4, DATA-MODEL `dialer_leads`, SALES-PROCESS section 5) already describe Dialer mode; this file says how to get there.

---

## 0. Before writing any code

1. **Secrets.** Check open item 1 in `docs/GO-LIVE-STEPS.md`: were the Supabase secret key and database password rotated? If not, ask Ali to do it first. Read `.env.local` yourself; never ask Ali to paste secrets in chat.
2. **Backups.** Dialer mode adds a table, and several fixes change database rules. Before **every** migration on the live project, take a manual `pg_dump` of the test project (it holds the real sheet). Keep it on Ali's PC, outside the repo. The nightly encrypted backup (open item 4) is still waiting for Ali's key, so a manual dump is the only safety net.
3. **Upload window.** The live site rebuilds from `main` on every push. Push only outside the BDE shift (5 PM to 2 AM PKT), one upload at a time, each with Ali's OK (his standing rule). Netlify can roll the code back in one click. A database migration can't be rolled back that way, so migrations go out only after the backup in step 2.
4. **Test data.** Delete the three fake companies from the QA run, with Ali's OK (admin, or SQL through the database address): EP-0120 ZZ Test Drywall (with job D-0001 and a fake $99,999 pending payment), EP-0121 ZZ Test Concrete (job D-0002), EP-0122 ZZ Test Glass, the contact "Dupe", and the saved view "QA all columns". All are owned by `adrianm@`. EP-0119 "Test" is Ali's and stays.
5. **Decisions to get from Ali at the start** (each has a recommended answer; record answers in DECISIONS.md):
   - **D1 (QA item 5):** Notes don't complete the follow-up and don't move the cadence; the Note tab saves without a next step. A no-answer, voicemail or gatekeeper retry on the same shift day keeps the cadence step where it is. *Recommended: yes to both.*
   - **D2 (QA item 6):** "Follow-ups today" = follow-ups due today (or overdue going into today) that were done, out of all that were due. Early completions count on their own due day. Closing a company never removes work already done. *Recommended: yes.*
   - **D3 (QA item 12), replaced by decision 109 on 12 Dec (a BDE no longer sees other BDEs' companies at all):** What a BDE sees about another BDE's next step. *Recommended:* the date only (no purpose), shown through a read-only view, so lists stop saying "No next step" and the overdue counts are honest.
   - **D4 (QA item 43):** Who can change a calling name. *Recommended:* admin only, because it's the name clients see.
   - **D5 (QA item 45):** After "Callback requested", suggest Tomorrow with a time box opened, not the cadence date. *Recommended: yes.*
   - **D6 (QA item 36):** The Won dialog gets a "Payment already received" option (amount, date, method). *Recommended: yes.*
   - **Ali's action (QA item 39):** turn off the "Powered by Netlify" badge in Netlify site settings, if his plan allows it.

## 1. Dialer mode (replaces Focus mode)

### 1.1 Why

Ali's finding (2 Dec): Focus mode isn't useful. BDEs spend much of the shift on the predictive dialer (VICIdial or Dialer360). When a call goes somewhere (a name, a number, an email, maybe a yes to samples later), there's nowhere quick to put it. The New prospect form is too long for the middle of a dialer call, and it wants a decision maker, samples and a next step, which they don't have yet. Today the details go on paper and get lost.

Dialer mode is a scratchpad that lives in the CRM. It takes the details in seconds, keeps them in one list, and later turns each one into a company with one click when the person agrees to samples or emails.

Nothing is lost by removing Focus mode: Today already opens the same one-at-a-time log view with `J` then `L` (or Enter), and logging returns to the queue.

### 1.2 What the BDE sees

**Sidebar:** "Dialer mode" replaces "Focus mode", in the same place, with the same key `F`. A small count shows captures waiting to be sorted (see 1.5).

**Top of the page: the capture bar.** One row, always ready, cursor in the first field:

| Field | Rule |
|---|---|
| Name | The person's name, typed as heard. One box (split into first and last name later). Optional. |
| Company | Optional. |
| Phone | Any format, paste works. Stored as typed, plus digits for matching. |
| Email | Lower-cased. |
| Note | One line, optional, up to 200 characters ("wants drywall samples", "call back after 3"). |
| Date and time | Filled in automatically when saved. Shown as "Tue 1 Dec, 11:05 PM PKT". Not typed. |

- **Rule:** phone **or** email is required (decision 53). Everything else is optional at capture.
- **Keys:** `Tab` moves along, `Enter` saves from any field, and the bar clears with the cursor back in Name. `Esc` clears the bar.
- **Saving is instant:** the row appears at the top of the list straight away and confirms in the background. A one-line toast says "Saved. Undo" for 8 seconds.
- **Match warning while typing (never blocks a capture):** if the phone digits, email, company domain or company name already exist in the CRM, a line under the bar says so, with the owner: "Already in the CRM: Hale Roofing, owned by Mohammad Hassaan". It also warns when another open capture has the same phone or email: "Already captured by Mouzam today". This saves calling someone a colleague already has.

**Below: the list, "Your dialer leads".**
- **Views:** To sort (default: open captures), Converted, Dropped, All. Newest first, grouped by shift day ("Tue 1 Dec").
- **Each row:**
  - captured time (PKT)
  - name, then company under it
  - phone (click to call, copy button)
  - email (copy button)
  - note
  - their local time and zone, worked out from the phone area code
  - age ("2 days", red at 2 shift days or more)
  - actions: **Create prospect**, **Edit**, **Drop**
- **Keys:** `J` and `K` move, `Enter` = Create prospect, `E` = Edit, `Shift D` = Drop.
- **Create prospect** opens the existing New prospect side panel, already filled in:
  - company name
  - first and last name (split at the first space; the BDE can fix it)
  - phone, email
  - time zone from the area code
  - source "Cold call, predictive dialer"
  - "Samples sent now?" ticked
  - the note copied into the first timeline note

  The normal duplicate guard and New prospect rules apply here (company name, decision maker name, email or phone, next step). On save:
  - the capture becomes **Converted**, linked to the new company ("Converted: EP-0123")
  - the company timeline starts with "Captured in Dialer mode, Tue 1 Dec 11:05 PM PKT" plus the note
  - `first_contacted_at` = the capture time
- **Drop** asks for one reason: Not interested, Wrong number, Already in the CRM (links to the matching company), Other. Dropped captures stay searchable and can be reopened.
- **The palette (`Ctrl K`)** finds captures by name, company, phone digits and email, marked "Dialer lead".

**Narrow window:** the page must work at **480 px wide**, so a BDE can snap the CRM beside the dialer on one screen. At that width the capture bar stacks into two rows and the list shows name, phone, age and actions.

### 1.3 Today and the "forgotten list" risk

Captures are not companies, so the follow-up rule doesn't cover them. Without a nudge they would become the old paper sheet again. So (decision 54):
- **Today's right rail** gets a block "Dialer leads to sort" with the count and the oldest age.
- When any capture is **2 shift days old** (setting `dialer_reminder_days`, default 2) and still open, the block moves to the top of the rail in amber, like "Needs a next step". The Dialer mode sidebar count shows the same number.
- In Release 2, the manager home gets the same count per BDE (captures per shift, converted share).

### 1.4 Data

New table `dialer_leads` and enum `dialer_lead_status` (open, converted, dropped). Full columns, rules and RLS are in DATA-MODEL section 3 (supporting tables) and section 10. Summary:
- owner is the BDE who captured it
- `check (phone or email present)`
- `phone_digits` stored for matching
- `captured_at` defaults to now
- `company_id` set on convert
- the reason is required when dropped
- **RLS:** a BDE inserts, reads and updates only their own; managers and admin read and update all; only admin deletes
- matching against other BDEs' captures goes through a `security definer` function that returns only "captured by [calling name], [when]", never the details

Migration number 22. No change to existing tables except the `settings` key `dialer_reminder_days`.

### 1.5 What gets removed or moved

- **Code:**
  - `src/components/ShiftWork.tsx`: remove the Focus session wrapper (toolbar, "x of y completed", timer, session complete). **Keep** the single follow-up work view it uses, because Today's `L` and Enter open it.
  - `src/components/Today.tsx`: remove the "Start focus mode" button, add the "Dialer leads to sort" block.
  - `src/components/Shell.tsx`: "Focus mode" nav becomes "Dialer mode", `F` opens Dialer mode, and the keyboard overlay is updated.
  - `src/components/Command.tsx` and `src/lib/workspace.ts`: page list and palette actions.
  - `src/lib/shift.ts`: `focusable()` is no longer needed by a session. Keep it only if Today's follow-up view uses it.
- **Tests:** `tests/browser/workspace.spec.ts` (Focus mode run, replaced with a Dialer mode capture and convert run) and `tests/unit/shift.test.ts`.
- **AI Call prep (Release 4):** moves from Focus mode to the Today follow-up view (PRODUCT-SPEC 12.3, already updated).
- **Training manual** (`training/source/build.js`, 5 places mention Focus mode): replace the Focus mode slides with Dialer mode slides (capture, sort, convert). Retake screenshots from the demo. Rebuild per `training/README.md`.
- **The demo** (`Open CRM in browser.cmd`, fictional data): add a few fictional dialer leads so the demo and the training screenshots show the feature.
- **Design references** (`design/reference-v3/`): add `dialer.html` (the mockup, step 1.6). Old mentions of Focus mode in the reference pages stay as history.

### 1.6 Steps and approval gates

1. **Mockup first (decision 38):** `design/reference-v3/dialer.html` at 1440 px and 480 px, plus the Today rail block. Show Ali screenshots and wait for his OK before building.
2. Migration 22 (after the manual backup), RLS and database tests.
3. Dialer mode screen, convert flow, Today block, sidebar count, palette search.
4. Remove Focus mode as in 1.5.
5. Tests (1.7), then `npm run design:lint`, unit, database and browser tests.
6. Hands-on script for Ali (section 3), then upload outside the shift with his OK.

### 1.7 Acceptance

- A capture with only a phone number takes under 5 seconds by keyboard (type the number, Enter). A full capture (5 fields) takes under 20 seconds.
- The saved row appears at once and survives a refresh. Undo works for 8 seconds.
- The phone-or-email rule is enforced in the screen and in the database.
- Match warnings appear within 1 second and name the owner. They never block the capture.
- Create prospect pre-fills every field. After saving, the capture shows Converted with a link, and the company timeline starts with the capture time and note. The source is "Cold call, predictive dialer".
- A BDE sees only their own captures. A manager sees all (checked by an RLS test).
- A capture 2 shift days old shows on Today and in the sidebar count. The count clears on convert or drop. Shift-day ageing is tested across midnight PKT.
- Works at 480 px and at 1440 px.
- "Focus mode" no longer appears in the app, the keyboard overlay, the palette, the specs or the training manual.

## 2. The QA fixes

Item numbers are from `docs/QA-REPORT-2026-12-01.md`, which has the full description and steps to reproduce for each. Do them in four batches, each its own upload. Re-run the report's steps for every fixed item and mark it fixed in the report.

### Batch A: speed (no database rule changes; can start while Ali reviews the Dialer mode mockup)

| Items | Fix |
|---|---|
| 1, 2 | Stop page data waiting in line: reads (company record, Today, lists, search) move from server actions to route handlers or parallel calls. Open a company by fetching that one company, not the whole list first. Log and schedule updates the screen at once and confirms in the background, rolling back on error (spec 15). Target: Today interactive under 1 s, the record under 2 s after a refresh, logging under 100 ms on screen. |
| 3, 52 | Replace the 15 s and 30 s polling with the Supabase realtime channel that is already open (`LiveShift.tsx`), with one slow safety poll (every 5 minutes) and a refresh on focus. Measure server calls per idle minute before and after (target: under 1). |
| 31 | Search: one debounced call, cancel stale ones, return contacts with their company name, companies first. Target under 500 ms. Pick a contact to open its company. Label "New prospect" as an action. |
| 22 | After Create prospect, open the new record from the data just saved (no "Company record is unavailable"). |

### Batch B: follow-up and cadence logic (needs D1, D2, D5 first; database and server changes; backup before migrating)

| Items | Fix |
|---|---|
| 4 | Lead stage moves (Project asked, Awaiting project, and back) replace the open company follow-up with the new cadence's first step, inside the same transaction. Awaiting project times it from the expected date (decision 35). Add tests for "follow-up after every move" (the 6B rule). |
| 5 | Per D1. |
| 6 | Per D2. Today's counters read from due dates, not completion dates. Closing a company (not a fit, do not contact) cancels only **open** follow-ups. Done ones keep their status and still count. |
| 14 | Snooze defaults to Tomorrow. Snooze never moves a follow-up earlier than its current due date. |
| 15 | The stage row on a New lead offers "Samples sent" (opens the sample chips), not "Stay at Samples sent". |
| 21 | The Cadence panel shows the real open follow-up as "Due". The Delivery check step reads "Delivery day, call". |
| 25 | Unticking "Samples sent now?" applies the New lead cadence date (+1 working day). |
| 47 | Show "late" (amber, "15m late") for timed follow-ups 15 to 60 minutes past, using `dueState()`. |
| 45 | Per D5. |
| 13 | Warn (don't block) when the chosen day is a weekend for the client, or the time is outside their calling window or outside the shift. |
| 11 | Typed dates: a day and month already past this year means next year **only if** the BDE confirms ("1 Nov 2027?"). Show the year whenever it isn't this year, in every field and button. Cap +365 days. Understand "next week" and US "12/9". |

### Batch C: data checks and security (server-side validation plus database checks; backup before migrating)

| Items | Fix |
|---|---|
| 7 | Payments: amount over 0 and not more than the open balance (warn above, manager can override). Received date not in the future. Show "$99,999.00" with commas. |
| 8 | Delivered date: today or earlier. |
| 9 | Record plans for Design asks the seven qualifiers plus project city and state (DATA-MODEL section 4, decision 21), and hides Bid due / No bid date. |
| 10 | While a payment awaits checking, keep the call log. Only pause the payment-chase follow-up (decision 18). |
| 19 | Prices accept "$" and commas. Every refused save says what's wrong ("Price must be more than $0", "This email belongs to Jay King at Blue Springs Winwater, owned by Zainab Ali"). An unreadable date shows "Type a day like thu, +3 or 9 dec". The success line clears on the next edit and never sits beside an error. |
| 23 | "Samples sent now?" needs at least one sample set. |
| 46 | `/set-password` works only right after a sign-in link (a short-lived flag set in `/auth/callback`), otherwise it asks for the current password. Add a test. |
| 24, 48 | Hide the Email link tab until the `crm@` mailbox is connected. Treat any Supabase error from `signInWithOtp` as a failure. One message everywhere: "Ask your admin for a new sign-in link." |
| 12 | Per D3. |
| 41 | Add a Content-Security-Policy header (Supabase and Netlify origins only). Check the site still works. |
| 40 | Remove `/dev/styleguide` from production builds, or sign-in-gate it. |

### Batch D: screen fixes and polish

| Items | Fix |
|---|---|
| 16, 17 | After Not a fit, Do not contact or Nurture, refresh the record. Write a timeline entry for each with its reason. Add the missing "Delivered" timeline entry. |
| 18 | Job templates (price, job name) are disabled with a hint when the company has no job. Never insert a raw `{field}`. |
| 20 | The More menu closes on Escape, an outside click and after picking an item. Hide "Do not contact" when the company already is. Hide Record plans on closed companies. |
| 26 | Never show "Unrecorded". Hide the empty fact or show a quiet "Add". |
| 27, 28 | Stage ladder: the next-step button doesn't cover labels at 1024 to 1440 px, and it wraps or scrolls on a phone. Today's top band stacks on a phone. Zone times keep their gap at about 1140 px. |
| 29, 30 | Copy and dates:<br>• save lines read "Price sent.", "Job won.", "Moved to Nurture."<br>• "Samples sent" is sentence case<br>• stage names are capitalised in the palette<br>• no ISO dates anywhere<br>• year shown when it isn't this year<br>• one phone format: (602) 555-0147<br>• timed next steps show their time |
| 32 | The keyboard overlay lists record, composer and list keys, depending on where you are. |
| 33, 34 | Deals list: Owner and Payment status columns. "Recently added" is newest first. Saved views can be renamed and deleted. Refs don't wrap. |
| 35, 36, 37, 38 | Record plans:<br>• "www." links get https:// added<br>• the job name is prefilled from the Awaiting project job<br>• warn when the next step is after the bid date<br><br>Won dialog: "Payment already received" (D6).<br><br>Not a fit with "Other" asks for a note.<br><br>Edit company duplicate message links to the existing record. |
| 42 | Label every form input for screen readers. |
| 44 | Ladder dates for imported companies: New lead uses the first contact date, not the import date. |
| 49, 50, 51 | `/sign-in` sends a signed-in user to the CRM. The callback banner clears when the follow-up is done. Call scripts for each stage are content for Templates; ask Ali for the wording or leave it for the Release 2 templates editor. |
| 43 | Per D4. |

## 3. Hands-on script for Ali (end of 6D, about 10 minutes, on the live site, test account)

1. Press `F`. Dialer mode opens with the cursor in Name. Type only a phone number and press Enter: it saves at once.
2. Add one full capture with a note. Type the phone number of a company already in the CRM and see the "Already in the CRM" line.
3. Press `J`, then Enter, on a capture. New prospect opens filled in. Save it, and see "Converted" with a link and the note at the top of the new company's timeline.
4. Drop a capture with "Wrong number".
5. On Today, check the "Dialer leads to sort" block.
6. Open a company. It should load in about 2 seconds. Log a call: it should show at once.
7. Move a lead to Awaiting project with an expected date: Next follow-up moves to the day after it.
8. Add a note: the next step doesn't change.
9. Try a $99,999 payment on a $1,250 job: it's refused or warned.

## 4. Done when

- Dialer mode passes 1.7, and Focus mode is gone everywhere (app, specs, training manual).
- Every QA item is fixed and re-checked on the live site, or has a recorded decision to leave it.
- Tests are green (unit, database, browser), `npm run design:lint` is clean, and the security advisor is clean after migrations.
- CLAUDE.md stage table, DECISIONS.md and GO-LIVE-STEPS "Where we stopped" are updated.
- Every upload went out outside the shift, with Ali's OK.
