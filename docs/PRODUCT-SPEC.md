# Product spec: Estipro CRM

Everything here is in scope for this build. It ships as one product, built in the stages listed in BUILD-PLAN.md.

## 0. Goals and the bar

**What it replaces:** the Google Sheets follow-up sheet and pipeline sheet. On 24 Nov 2026 the follow-up sheet had 119 prospects; only 11 had a next follow-up date, 30 had any notes, none had a deal value, and the pipeline sheet was empty.

**What it must do:**
1. Make sure no prospect who took samples is ever forgotten, and every price is chased until it is won or lost. (The follow-up rule, DATA-MODEL section 5.)
2. Make a BDE faster than the sheet. **North star: log a call and set the next follow-up in under 10 seconds, keyboard only.**
3. Give managers and the founder a live, honest view of every pipeline: where things are, what is closest to closing, what is slipping, where the month is heading.

**Success after 30 days of use:** sheets retired; 100% of open companies and deals have a next step; on-time follow-up rate above 85%; every BDE logs inside the CRM, not on paper.

## 1. Users and access

- Roles: BDE, Manager, Admin (permissions in DATA-MODEL section 10).
- Sign in at `crm.estiproglobal.com` with a company email. Email magic link and password both supported. No public sign up. Admin invites users.
- Company email runs on Hostinger (not Google Workspace), so there is no "Sign in with Google".
- Deactivating a user signs them out everywhere at once and opens the reassignment flow (section 11.3).
- BDEs default to the Night Shift theme; managers and admin default to Paper. Anyone can switch (sidebar toggle, saved per user).

## 2. App shell

- **Sidebar (228 px):** logo (primary logo on Paper, reverse logo on Night Shift) with a small "CRM" tag; navigation; shift line; user block; theme toggle.
  - BDE: Today (with count of due and overdue), Dialer mode (count of dialer leads waiting to be sorted, decision 52), Follow-up mode (decision 67), Pipeline, Companies, Deals, Inbox (unread count), then Templates, Settings (personal only).
  - Manager and admin: Command center, Live floor, Reports, Pipeline, Companies, Deals, Inbox, then "My work" (Today, if they also carry records), then Templates, Settings.
- **Top bar (56 px):** page title or breadcrumb; search field ("Search or jump to", `Ctrl K`); primary page action; notifications bell.
- **Command palette (`Ctrl K` / `Cmd K`):** search companies, contacts, deals and dialer leads (by name, ref, phone digits, email); jump to pages; run actions (new prospect, log call on the open record, open Dialer mode, start Follow-up mode, switch theme). Results show owner and stage.
- **Keyboard shortcuts** (a `?` overlay lists them all):
  - Global: `Ctrl K` palette, `N` new prospect, `/` search, `F` Dialer mode, `U` Follow-up mode, `G T` Today, `G P` Pipeline, `G C` Companies, `G D` Deals, `G I` Inbox.
  - On a record: `L` log call, `E` email, `X` text, `S` schedule next, `C` comment, `D` new deal, `M` move deal stage.
  - In the composer: `1` to `7` call outcome, `Ctrl Enter` log and schedule, `Esc` cancel.
  - In lists: `J` / `K` next and previous, `Enter` open, `Shift S` snooze, `X` select.
  - In Dialer mode: `Enter` saves the capture; in the list `J` / `K` move, `Enter` creates the prospect, `E` edits, `Shift D` drops, `C` back to the capture bar.
  - In Follow-up mode: `1` to `7` call outcome, `Ctrl Enter` saves and loads the next one, `Shift S` snooze, `Esc` back to Today.
- Toasts appear bottom left, one line, with Undo for 8 seconds where the action can be undone.

## 3. Today (BDE home)

Reference: `design/reference/today.html` and screenshots.

1. **Top band** (one compact title-block row, about 72 px, decision 30): current PKT time; the four US zones (ET, CT, MT, PT) with live local time and an open or closed mark; then the shift numbers: follow-ups done of due today (with a thin meter), overdue (count, oldest age), calls logged today (connected count), samples sent today against target, plans received this month.
2. **US calling hours chart** (opens from the top band): four rows with the 8 AM to 5 PM band drawn on an axis covering the shift (5 PM to 3 AM PKT) and an orange "now" line. Updates every minute.
3. **Your queue**, grouped:
   - **Overdue** (red label).
   - **Callable now:** due today and the company's local time is inside its calling window. Sorted by: timed items first by time, then hot before warm before cold, then oldest due.
   - **Later today:** timed callbacks later in the shift, and companies whose calling window has not opened yet.
   - **Done today** (collapsed).
   Each row: select box; company and contact; channel icon, channel and purpose; stage marker with the next action in words ("Ask for plans", "Chase price", "Collect payment") and a sub-line (cadence day, price, bid date); overdue rows outside the calling window say when it opens; their local time and city; due (overdue age, "Today", or the time in PKT with local time under it). Hover or `J`/`K` focus shows row actions: Log (`L`), Snooze (`Shift S`), Open (`Enter`).
   Filters: campaign, channel, stage. Sort: callable first (default), due, temperature.
4. **Right rail:**
   - **Bids due soon:** deals with a bid due in the next 7 days, with stage and days left; "No price yet" in red when the stage is still Plans received.
   - **Calls to tag:** calls captured from MightyCall that need an outcome; unmatched numbers can be filed to a company.
   - **Your month:** a small ledger: paid and checked, paid with check pending, total counting toward the commission line (double rule), won but not paid yet; then the commission line as a scale ($0, $1,000, $1,500, $2,000) with the estimate and "$X to go" to the next step. **Decision 94: BDEs do not see the commission line or the estimate for now; the ledger lines stay.**
   - **Needs a next step** appears at the top of the rail when any of the BDE's records lacks one (should only happen after import).
   - **Dialer leads to sort** (decision 54): the count of the BDE's open dialer leads and the oldest age. When any is `dialer_reminder_days` (default 2) shift days old, the block moves to the top of the rail in amber.
5. Below 1360 px wide, the right rail moves under the queue.
6. **Follow-up mode** (decision 67, the old Focus mode under a new name): third in the sidebar, `U`, or "Start follow-up mode" above the queue. A session over the ready follow-ups: one at a time with the follow-up view below, "x of y completed" and a timer, anyone whose office is closed or whose callback time has not come is skipped (and the count says so), `Ctrl Enter` saves and loads the next one, `Esc` returns to Today, and the session ends with "Follow-up session complete".
7. **Working the queue one at a time** without a session: `J`/`K` then `L` (or Enter on a row's Log) opens the follow-up view: company title block, contacts with click-to-call and copy buttons, the reason for this follow-up, the last three touches, discovery summary, open deals, the call script for the stage, and the composer focused on the follow-up's channel. `Ctrl Enter` logs and returns to the queue with the next row focused. `Esc` goes back to the queue.

Acceptance:
- A full log and schedule from Today needs no mouse: `J`, `L`, `1`, type notes, `Ctrl Enter` when the suggested next step is accepted.
- A follow-up logged from Today leaves the queue with a short collapse animation and the counts update without a page reload.
- "Callable now" is correct across all US zones, including Arizona and the shift crossing midnight PKT.
- The queue never shows another BDE's follow-ups.

## 4. Dialer mode (replaces Focus mode, decisions 52 to 54)

A quick-capture page for BDEs working the predictive dialer (VICIdial or Dialer360). When a dialer call gets a name, a number, an email or interest but no samples yet, the BDE captures it here in seconds. Later, when the person agrees to samples or gives an email, one click turns the capture into a company. The dialer itself is not connected (dialer integration stays out of scope, decision 14). Build plan: `docs/PLAN-6D.md`.

Opens from the sidebar or `F`. Must work at 480 px wide, so the CRM can sit beside the dialer on one screen.

- **Capture bar** (top, cursor in the first field): Name (one box, as heard), Company, Phone (any format), Email, Note (one line, optional, up to 200 characters). The date and time fill in automatically ("Tue 1 Dec, 11:05 PM PKT"). **Phone or email is required; everything else is optional** (decision 53). `Tab` moves, `Enter` saves from any field and clears the bar with the cursor back in Name, `Esc` clears. The row appears at once, with a toast "Saved. Undo" for 8 seconds.
- **Match warning while typing** (never blocks the capture): when the phone digits, email, company domain or company name already exist in the CRM, a line names the company and its owner. When another open capture has the same phone or email, it says who captured it and when.
- **List "Your dialer leads":**
  - Views: To sort (open, the default), Converted, Dropped, All. Newest first, grouped by shift day.
  - Each row: captured time; name and company; phone (click to call, copy); email (copy); note; their local time (zone from the phone area code); age, red at the reminder threshold; actions Create prospect, Edit, Drop.
- **Create prospect** opens the New prospect panel (section 5.2) already filled in:
  - company name
  - first and last name (split at the first space)
  - phone, email
  - time zone from the area code
  - source "Cold call, predictive dialer"
  - "Samples sent now?" ticked

  The duplicate guard and New prospect rules apply. On save, the capture becomes Converted and links to the company. The company timeline starts with "Captured in Dialer mode, [date and time PKT]" and the note. `first_contacted_at` is the capture time.
- **Drop** asks for one reason: Not interested, Wrong number, Already in the CRM (links the matching company), Other. Dropped captures stay searchable and can be reopened.
- **Ownership:** a BDE sees only their own captures. Managers and admin see all (Release 2 adds a per-BDE filter and counts on the manager home).
- **Reminder:** open captures older than `dialer_reminder_days` shift days (default 2) show on Today (section 3, right rail) and in the sidebar count, so captures never become a forgotten list.

Acceptance:
- A phone-only capture takes under 5 seconds by keyboard. A full capture takes under 20 seconds.
- The phone-or-email rule holds in the screen and in the database.
- Match warnings show within 1 second.
- Create prospect pre-fills every captured field. After saving, the capture links to the new company and the note is on its timeline.
- RLS keeps captures private to their owner, plus managers.
- Works at 480 px and 1440 px.

## 5. Companies

### 5.1 List
- Table with saved views: My companies (default for BDE), All companies (managers only), Pool, Clients, Nurture, Not a fit, Recently added, No next step. A BDE's lists hold only their own companies and the pool (decision 109).
- Columns (choosable, resizable): ref, name, owner, display stage, temperature, trades, state, their time, next step, last touch, samples sent date, open deals, paid to date, source.
- Filters: owner, stage, lifecycle, temperature, campaign, trade, state, source, has open deal, overdue, last touch older than N days.
- Other BDEs' companies do not appear at all for a BDE (decision 109). Managers see every row.
- Bulk actions: BDE (own rows): change temperature, snooze next step, move to nurture. Manager: plus reassign, return to pool, start cadence, export (admin only).

### 5.2 New prospect (`N`)
A side panel, not a page. Fields in this order: company name, decision maker first and last name, title, email, phone, trades, city and state, company type, source, campaigns, and "Samples sent now?" (default yes, pick sample sets). Required: company name, decision maker name, email or phone, and the next step (pre-filled by the Samples cadence: call in 2 days).

The duplicate check (DATA-MODEL section 7) runs while typing and blocks on exact matches, showing who owns the match.

Acceptance: a BDE can create a prospect with samples sent and a next step in under 30 seconds.

### 5.3 Company record
Reference: `design/reference/company.html`.

- **Header:** name; ref, type and trades summary, city and state, website; actions: Comment, Text, Email, Log call (primary), more menu (edit, new deal, reassign, move to nurture, not a fit, do not contact, merge, delete for admin).
- **Title block:** owner, stage, temperature, source, their time (with open or closed), next step (marked with the orange top rule), paid to date and job count.
- **Stage ladder** (replaces the read-only dimension line, decision 31): one line with ticks for New lead, Samples sent, Project asked, Awaiting project, Plans received, Price sent, Won, Delivered, Paid. Dates under reached ticks, days between them above the line, future segments dashed. The current stage is ink; the next stage is outlined in orange and is a button ("Move to Project asked", `M`). When a deal is open the ladder follows the most active deal. Clicking a later tick opens the stage dialog with only the missing fields.
- **Header actions follow the stage:** New lead: "Log samples". Samples sent or Project asked: "Mark awaiting project". Any lead stage: "Record plans" (`D`). Plans received: "Send price". Price sent: "Mark won", "Mark lost". Won: "Mark delivered", "Record payment". The more menu adds Move to nurture, Not a fit, Do not contact, Reassign (manager).
- Empty facts are hidden or show a quiet "Add". Never "Unrecorded".
- **Left column:** People (decision maker marked "DM", phone and email in mono, click to call, copy); Discovery (the estimating discovery questions and objections, editable inline); Company facts.
- **Middle column:** the composer, then the timeline.
  - **Composer** tabs: Call, Email, Text, Samples (decision 81: no Note or Meeting tab, so every log sets the next step); contact picker. Two zones: what happened (outcome, notes) and what next (stage, next step). Call outcomes as numbered options. Notes box. **Stage row** (decision 31): appears after a Connected outcome or when a move makes sense, offering the next lead stage ("Project asked", "Awaiting project" with job and expected date); accept with `Tab` then `Enter`, or ignore it. **Next step row** (always visible, cannot be skipped): channel, date options (cadence suggestion highlighted with the orange outline, Tomorrow, Day before bid when a bid date exists), a When box that opens a month calendar when clicked (typing still works), the time in the company's local time, "Any time" unless one is typed, with PKT shown beside it, and purpose. Buttons: "Log and schedule" (`Ctrl Enter`), "Structure my notes" (AI, section 12). The current cadence step is shown on the right.
  - The Email tab composes from a template, previews merge fields, and sends through the BDE's mailbox (section 10). The Text tab copies the text to the clipboard (texts are sent from MightyCall) and logs it.
  - **Timeline:** grouped by shift day; newest first. Calls (outcome, duration, source), emails (subject, first lines, "logged by BCC" or "sent from CRM"), texts, notes, meetings, samples sent, stage changes (system, quiet style), payments, reassignments, and manager **redlines** pinned at the top of their day with an orange left rule.
  - Filter chips over the timeline: All, Calls, Emails, Notes, System.
- **Right column:** Deals (each a ruled block with stage, price, bid due, terms, delivery, drawings link, close score; won deals collapse to one line with a Paid tag), the active cadence and its steps (done, current, upcoming), samples sent.
- Other BDEs cannot open the record (decision 109). The duplicate guard is where they learn a company is taken: name, owner and last touch, with "Ask for it".

## 6. Deals

### 6.1 Pipeline page (decision 31)
One page, two parts.
- **Leads:** a stage table, not cards (there are 100 or more leads). One column per lead stage (New lead, Samples sent, Project asked, Awaiting project) with count, overdue count and oldest age, and under it a compact list of the companies in the selected stage: company, contact, last touch, next step (red when overdue), and for Awaiting project the expected job and date.
- **Jobs:** a board with columns **Plans received**, **Price sent**, **Won, not paid** (won and delivered, with payment status), **Paid this month**, **Lost this month**. Column headers show count, total value and weighted value (ledger style). Cards show ref, company, deal name, value, bid due countdown, owner initials, next step date (red when overdue), close score.
- Move with `J` and `K`, change stage with `M`, or drag a card to the next column; the stage dialog asks for missing fields. Dragging backwards is refused for BDEs with a message.
- Filters: owner (BDE defaults to self), campaign, temperature, bid due within N days.

### 6.1a Deals list
A table of every job: ref, deal, company, owner, stage, value, bid due, delivery, payment status, next step, close score. Saved views: My open jobs, Bids this week, Won not paid, Lost this month.

### 6.2 Deal detail
Opens as a wide side panel over the company record (URL addressable). Shows all deal fields grouped by stage, the dimension line, payments (add payment: amount, date, method; managers verify), the deal's cadence and timeline (activities linked to the deal), and the close score with its reasons.

### 6.3 Stage dialog
Small dialog that lists only missing required fields for the target stage (DATA-MODEL section 4), shows warnings (delivery too close to the bid), and when the last open deal closes, asks for the company's next step.

## 7. Inbox

One list of things that need the user: @mentions and redlines, inbound website leads assigned to them, emails captured by BCC that did not match a contact (file to a company or ignore), MightyCall calls with no matching number, pool notifications, payment verification requests (managers). Marking done or filing clears the item.

## 8. Manager: Command center

Reference: `design/reference/command.html` (old look); the clean-look mockup is `design/reference-v3/command.html`. **Release 2 builds the parts listed in `docs/PLAN-7.md` section 2 (decisions 91 to 95): there is one admin portal, no separate manager portal (decision 92).**

Filters at the top: campaign (All, Estimating, Design), BDE (all or one), period (this month, last month, this quarter, custom).

1. **Title-block strip:** paid this period against target (meter with a pace mark for the day of the month) and the split by campaign; won but not paid; weighted pipeline and open deal count; plans received (with last period to the same day); plans to won; follow-ups on time with the number overdue right now (orange top rule on this cell).
2. **Live floor** (during the shift): one row per BDE: status (On a call, Active, Idle N min, Offline), follow-ups done of due today with a meter, overdue, calls, samples sent, last activity. Updates in real time.
3. **Needs attention:** price sent and not chased in 3+ days; bid due within 5 days with no price; won and unpaid 7+ days; deals with no activity 14+ days; records with no next step; follow-ups snoozed 3+ times. Each item links to the record.
4. **Closest to close:** open deals ranked by close score: deal, company, BDE, stage, value, bid due, next step, last touch, score bar.
5. **Pipeline movement:** waterfall of weighted pipeline value from the start of the week (or period) to now: New, Re-priced, Won, Lost, Reopened. Parts add up exactly.
6. **Why deals were lost:** reasons for the period as a ranked bar list, plus one computed line, for example "3 of 8 losses had no follow-up logged in the 5 days after the price went out."
7. **Funnel by BDE:** samples sent, plans received, samples to plans, price sent, won, plans to won, paid, commission estimate, on time, overdue; team total row with a double rule.

Every number is clickable and opens the list of records behind it.

## 9. Manager: Live floor, Reports, Deal review, Redlines, Wallboard

- **Live floor page:** the Live floor table full width, plus each BDE's current queue (overdue and next 5), a live activity feed (who logged what, newest first), and today's samples and plans received.
- **Reports:**
  - Funnel (period ratio and cohort views) by BDE, campaign, source, trade, state, sample set.
  - Time in stage (median days Samples sent to Plans received, Plans received to Price sent, Price sent to decision).
  - Activity: calls, connects, emails, texts per BDE per day; heatmap of connected calls by PKT hour and US zone (best calling times).
  - Follow-up discipline: on time %, overdue trend, snoozes.
  - Revenue: paid by month, by campaign, by BDE; won not paid aging; repeat client revenue share; client lifetime value list.
  - Loss reasons and not-a-fit reasons over time.
  - Every report exports to CSV (admin) and has a print stylesheet.
- **Deal review mode:** pick a BDE; step through their open deals one by one (`J`/`K`) with the deal panel, timeline and a comment box; the manager can leave a redline, change temperature, or set a follow-up for the BDE.
- **Redlines:** a manager comment on a company or deal, with @mentions. Shown pinned in the timeline with an orange left rule and the word REDLINE. The owner gets a notification. The owner can mark it resolved.
- **Wallboard:** `/wallboard?token=...` for the office TV. No login (the token can be regenerated in Settings). Night Shift theme, large type, rotating every 20 seconds through: today's leaderboard (follow-ups done, calls, samples, plans received), this month (paid against the commission line per BDE), recent wins, team pipeline. Calling names or first names only.

## 10. Email

- **System email** (sign-in links, invites, notifications, digests) goes out from a Hostinger mailbox such as `crm@estiproglobal.com`.
- **BCC logging:** BDEs BCC `log@estiproglobal.com` on emails they send from their own mail client. They forward client replies to the same address. The CRM reads that mailbox every 5 minutes and files each email on the matching contact or company (INTEGRATIONS section 2). Unmatched emails go to the sender's Inbox to file.
- **Send from the CRM:** the Email tab sends through the BDE's own Hostinger mailbox (they connect it once in personal settings), logs the email automatically, and optionally saves a copy to their Sent folder. A daily cap per user protects the domain's reputation. No open tracking.
- **Digests:**
  - BDE shift start (default 4:45 PM PKT, working days): today's follow-ups, timed callbacks, overdue, bids due soon, month progress to the commission line.
  - Manager daily (default 3:00 PM PKT): last shift by BDE (follow-ups done and on time, calls, samples, plans received, prices sent, wins, payments), needs attention, records without a next step.
  - Weekly brief (Monday, default 3:00 PM PKT): the AI pipeline brief (section 12) plus the numbers.

## 11. Admin and data

### 11.1 Settings
Users and roles (invite, role, campaigns, calling name, MightyCall mapping, inbound on or off, deactivate); stages and probabilities; required fields per stage (seeded per DATA-MODEL, editable); picklists; templates; cadences (steps editor); sample sets; targets (team and per BDE, monthly, per campaign); commission rules with effective dates; calling window and shift settings; pool rules; integrations (system SMTP, BCC mailbox, MightyCall webhook secret, website webhook secret, Anthropic key, models and monthly cap); wallboard token; free email domains.

### 11.2 Ownership and the pool
- One owner per company. Deals default to the company owner.
- A company whose owner has logged nothing on it for 14 days while its follow-up is overdue is flagged in Needs attention. At 30 days it returns to the shared pool (manager can turn this off). The previous owner is notified.
- BDEs can claim from the pool (up to the daily limit). Managers assign directly.
- Inbound website leads are assigned round robin among active BDEs with inbound turned on for that campaign.

### 11.3 Deactivation and reassignment
Deactivate a user: sessions revoked; a wizard moves their companies, open deals and open follow-ups to one user, split evenly across chosen users, or to the pool. Past activities keep the original author. Commission history is not changed.

### 11.4 Import
Admin wizard: upload CSV or XLSX; map columns (saved mappings); choose the owner (one user, or an owner column); preview with duplicate results per row (create, merge into existing, skip); import; download a result report. Rows without a next follow-up get a triage follow-up ("Set the real next step"), spread evenly over the next N working days so nobody gets 100 on one day. Imported notes become note activities dated to the first contacted date. Every imported row keeps its original data in `meta`.

The first import file is `import/followup-sheet-clean.csv` (see `import/README.md`).

### 11.5 Export, audit, backup
- Export (admin only): companies, contacts, deals, activities, payments as CSV. Every export is written to the audit log.
- Audit log page (admin): filter by user, entity, action, date.
- Nightly encrypted backup (BUILD-PLAN section 6), with a "last backup" line in Settings.

## 12. AI features (Anthropic Claude API)

All AI features are optional (hidden when no key is set) and never save anything without the user clicking to accept. Prompts and rules are in INTEGRATIONS section 5.

1. **Structure my notes:** turns rough call notes into: a clean summary, call outcome, updates to discovery fields, objections, a temperature suggestion, and a suggested next step (channel, date, purpose). Shown as a diff the BDE accepts field by field.
2. **Draft follow-up:** writes an email or text for the current step from the record's context and the chosen template, in the house style. Opens in the composer for editing.
3. **Call prep** (the follow-up view opened from Today): two lines on what matters before this call, from the timeline.
4. **Weekly pipeline brief** (managers, Monday): a short narrative of movement, risks and who needs help, written only from numbers the database computed. Also on demand per BDE.
5. **Usage and cap:** token use logged per user and feature; features pause when the monthly cap is reached and admins are told.

## 13. Notifications

In-app bell (real time) and, while the app is open, browser notifications (asked for on first sign in):
- Timed callback in 10 minutes and at the time.
- Redline or @mention.
- Inbound lead assigned.
- A record assigned or returned to you, or claimed from you.
- Bid due in 48 hours with no price sent (owner and manager).
- Payment recorded and waiting for verification (managers); payment verified (owner).
- AI monthly cap reached (admin).

## 14. Integrations

- **MightyCall:** webhooks for outgoing and incoming calls create call activities automatically, matched by phone number, with the outcome left for the BDE to tag ("Calls to tag"). Phone numbers in the CRM are `tel:` links. See INTEGRATIONS section 3.
- **Website plan upload form:** posts each submission to the CRM, which creates or matches the company and contact, creates a deal at Plans received when plans or a file link are included, and assigns the owner. See INTEGRATIONS section 4.
- Out of scope: predictive dialer integration, Bid Desk integration, Stripe or Payoneer sync, calendar sync.

## 15. Non-functional requirements

- **Speed:** Today interactive in under 1 second on a normal connection; logging feels instant (optimistic update under 100 ms, server confirmation in the background with rollback on error).
- **Screens:** designed at 1440 px, fully working at 1280 px, usable at 1024 px. Dialer mode also works at 480 px, beside the dialer. On a phone (390 px): Today, company record (read, log, schedule), Command center and Live floor in a single-column layout.
- **Accessibility:** WCAG 2.2 AA contrast in both themes; everything reachable by keyboard; visible focus (2 px orange outline); `prefers-reduced-motion` respected; status is never shown by color alone (legend squares always have text).
- **Reliability:** every write is validated on the server (zod) and protected by RLS; webhooks are idempotent (dedupe by external id); jobs are idempotent and can run twice safely.
- **Security:** invite only; domain restricted; RLS on every table; secrets only on the server; SMTP passwords encrypted; webhook secrets checked in constant time; rate limits on auth, webhooks and exports; audit log on sensitive changes.
- **Copy:** every word follows SALES-PROCESS section 10. No em or en dashes anywhere in the UI. "Estipro Global" with a lowercase p in text.
- **Time:** see DATA-MODEL section 1. Tests cover the midnight crossing, US daylight saving changes, and Arizona.

## 15a. Deferred until the team asks (decision 37)

Wallboard (section 9); the real-time Live floor with "on a call" status (sections 8.2 and 9); the pipeline movement waterfall (section 8.5); Deal review mode (section 9); pool auto-return and claims (section 11.2); round robin for inbound leads (section 11.2; assign inbound leads to a chosen owner instead); phone layouts for manager screens; the density setting. These stay specified so they can be built later without new design work.

## 16. Out of scope

The LeadsMerit calling floor; attendance, breaks and HR; invoicing and payment processing; estimate production tracking (that is Bid Desk's job); a native mobile app; SMS sending from the CRM (texts go through MightyCall); email open tracking.
