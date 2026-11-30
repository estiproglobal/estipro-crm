# Plan v2: proposed changes (30 Nov 2026)

**Status: APPROVED 30 Nov 2026 and merged** (decisions 30 to 38). Ali accepted the suggested answers to every question below; "file sent" means the client sent the drawings (decision 32). The specs (`SALES-PROCESS.md`, `DATA-MODEL.md`, `PRODUCT-SPEC.md`, `BUILD-PLAN.md`) are now the source of truth; this file is kept as the record of why.

Read `docs/REVIEW-2026-11-30.md` first. It explains why each change is here.

## 0. The three changes in one breath

1. **Make nurture visible.** Add lead stages before a job exists: New lead, Samples sent, Project asked, Awaiting project. Keep the job stages (Plans received, Price sent, Won, Lost) and add Delivered and Paid after Won. Give BDEs one-key controls to move between them.
2. **Change the order.** Build the pipeline next, then put BDEs on the real thing within three stages. Manager views, email, calling and AI come after, in releases.
3. **Polish the look, do not replace it.** Keep the Drawing Set direction. Fix the rough parts (native controls, dates, empty states), add a stage ladder, tighten Today, and approve mockups before code.

## 1. The funnel, v2

### 1.1 Stages

| # | Stage | Ali's word | Lives on | How it is set | BDE must give | Follow-up cadence |
|---|---|---|---|---|---|---|
| 1 | New lead | Opening | Company | Created without samples (inbound, referral, or captured before sending) | Company, contact, phone or email | Call within 1 working day |
| 2 | Samples sent | | Company | Automatic when samples are logged | Which sample sets | Samples follow-up (exists) |
| 3 | Project asked | Project asked | Company | BDE, one key, usually while logging a connected call | Nothing extra | Proposed: every 5 working days, call and email alternating |
| 4 | Awaiting project | Awaiting project | Company | BDE: the prospect said they will send a specific job | What job (one line) and when they expect to send it | Proposed: call 1 working day after the expected date, then every 2 working days |
| 5 | Plans received | File sent (to confirm) | Deal (a new job) | BDE records the plans, which opens a deal | Job name, drawings link, bid date or decision date, campaign (exists) | Exists |
| 6 | Price sent | Price given | Deal | BDE | Price and delivery date (other gates: see 1.3) | Price chase (exists) |
| 7 | Won | Closed | Deal | BDE | Amount and payment terms (exists) | Proposed: delivery check on the delivery date |
| 7a | Delivered | | Deal | BDE marks the preview or file as delivered | Date | Payment chase starts here, not at Won |
| 7b | Paid | | Deal | Payment recorded, manager verifies (exists) | Amount and date | Next plans (exists) |
| 8 | Lost | Not closed | Deal | BDE | Reason (exists) | Lost recycle (exists) |

Off-ramps on the company: **Nurture** (not now), **Not a fit**, **Do not contact**. These already exist in the database but have no buttons yet.

### 1.2 Rules

1. Lead stages 1 to 4 belong to the company and describe the next job. Clients use them too: after a job is paid, a client goes back to Project asked.
2. Moving forward is one action. A BDE may move a lead stage back (an "awaiting project" that goes quiet). Moving a deal back stays manager only (exists).
3. Logging and moving happen in one action. The composer gets an optional stage row: when the call outcome is Connected, it offers the next sensible stage. No extra screen, no extra click when not needed.
4. When plans arrive, the company leaves the lead stages and the deal takes over (exists). When the last open deal closes, the company returns to a lead stage (Project asked by default) with its next step (exists in the stage dialog).
5. Awaiting project going stale: if the expected date passes by 10 working days with no plans, it appears in Needs attention and the BDE chooses: still waiting (new date) or back to Project asked.
6. The follow-up rule is unchanged. Every move keeps exactly one next step.
7. Every stage change writes a timeline entry (exists for deals; add for lead stages).

### 1.3 Gates to review

The database already blocks Price sent unless price, delivery date and "priced by" are filled, plus "package confirmed" for estimating and all seven qualifiers plus scope notes for design. Proposal: keep price and delivery date as hard blocks; ask Ali whether "priced by" and "package confirmed" should be hard blocks or warnings (question 7).

## 2. Data model changes

To be written into `DATA-MODEL.md` once approved.

1. New enum `lead_stage`: `new_lead | samples_sent | project_asked | awaiting_project`.
2. `companies`: add `lead_stage lead_stage`, `lead_stage_at timestamptz`, `awaiting_job text`, `awaiting_expected_date date`.
3. Keep `lifecycle` as it is for now (it carries client, nurture, not a fit, do not contact). `lead_stage` sits beside it. Folding the two together is cleaner but touches many triggers; revisit after go-live.
4. `deals`: add `delivered_at timestamptz`. The Payment chase cadence anchors to `delivered_at` for pay-after-preview terms, and to `won_at` for upfront or half-upfront terms.
5. `display_stage` view: the furthest open deal stage if there is one; else the lead stage; off-ramps (nurture, not a fit, do not contact) override.
6. Lead stage changes write a `stage_change` activity with `meta = {scope: 'lead', from, to}`.
7. New cadences: `new_lead`, `project_asked`, `awaiting_project`, `delivery_check`. Seed timings are proposals for Ali (question 10).
8. Import mapping: most rows go to Samples sent; "proposal sent" becomes a deal at Price sent; "closed" becomes a won and paid deal (already flagged in `import/README.md`). BDEs re-stage during triage.
9. Tests: every allowed and blocked move, both directions; the follow-up rule after every move; payment chase anchor; stale awaiting project.

## 3. Product changes, screen by screen

### 3.1 Company record

- **Stage ladder in the header.** The dimension line becomes the stage control: New lead, Samples sent, Project asked, Awaiting project, Plans received, Price sent, Won. The next stage is highlighted in orange. Click it or press `M`.
- **Header actions follow the stage.** For example: "Record plans" (`D`), "Send price", "Mark won", "Mark delivered", "Record payment", "Mark lost".
- **More menu:** Move to nurture, Not a fit, Do not contact, Reassign (manager).
- Each move opens the small stage dialog that asks only for missing fields (the gates already exist in the database).
- Deals column: each deal shows its own short ladder and its next action.
- Empty facts are hidden or show a small "Add", never "Unrecorded".

### 3.2 Composer

- Two zones: what happened (outcome, notes) and what next (stage, next step).
- Optional stage row: appears only when a move makes sense, accepted with one key.
- Next step on one line: channel, date, time, purpose, each changed by keyboard. Typed dates work: "thu", "+3", "mon 9pm".
- Custom keyboard controls replace every native select, date and time input.

### 3.3 Pipeline (new page)

One page, two halves.

- **Leads:** a stage table, not cards, because there will be 100 or more leads. Rows or columns for New lead, Samples sent, Project asked, Awaiting project, each with count, oldest age and overdue count. Clicking a stage opens its list.
- **Jobs:** a board with cards: Plans received, Price sent, Won not paid, Paid this month, Lost this month. Column headers show count, value and weighted value in ledger style. Cards show company, job, value, bid due countdown, owner initials, next step date (red when overdue) and close score.
- Keyboard: `J` and `K` to move between cards, `M` to change stage. Drag works for mouse users. Dragging backwards is refused for BDEs (exists in the rules).
- Filters: BDE (default: me), campaign, bid due within N days.

### 3.4 Deals list (new page)

A table of every job: stage, value, bid due, delivery, payment status, next step, close score. Saved views: My open jobs, Bids this week, Won not paid, Lost this month.

### 3.5 Today

- One compact top band (about 72 px): PKT time, the four US zones as small open or closed marks, and the shift numbers. The full calling-hours chart opens on click.
- Each row shows the stage with its legend square and the next action in words ("Ask for plans", "Chase price", "Collect payment").
- Overdue rows outside the calling window say when the window opens ("Opens 7:00 PM PKT").

### 3.6 Companies list

- Stage column with legend squares, last touch age, next step with overdue in red, expected date for Awaiting project.
- Saved views: My leads by stage, Awaiting project, Clients with no job in 30 or more days.

### 3.7 Manager home (a trimmed Command center)

Build these parts of the reference first: the KPI strip, pipeline by BDE by stage (counts and value), overdue follow-ups by BDE, Needs attention, Closest to close, Funnel by BDE. Leave the real-time live floor, the waterfall and the wallboard for later.

## 4. Design improvements

Keep the Drawing Set direction. The reference screens are good. The built screens are a rough copy of them. Fix the copy and design the missing pieces.

| # | Change | Why |
|---|---|---|
| D1 | Replace every native control (select, date, time, multi-select list) with Drawing Set controls built on Radix primitives | Native controls look cheap, differ by browser and are slow by keyboard |
| D2 | Stage ladder: the dimension line becomes the stage control | Stage becomes the most visible and most usable thing on a record |
| D3 | Compact Today top band | The queue is the job; more rows above the fold |
| D4 | One date language: "Today", "Tomorrow", "Thu 3 Dec"; times as "9:30 PM PKT, 11:30 AM ET" | Matches the spec; faster to scan |
| D5 | Quiet empty states: hide empty facts or show a small "Add" | Removes the "Unrecorded" noise |
| D6 | Overdue is always red, everywhere: title block, lists, deals, board | Consistency |
| D7 | New designs for the Pipeline page: lead stage table and job board | New screens need their own reference |
| D8 | Composer in two zones with a one-line next step | Calmer to look at, same speed |
| D9 | Record page: left column can collapse; composer and timeline get more width | Timeline visible without scrolling |
| D10 | Optional: one alternative font pairing shown side by side with the current one | Decision 7 notes Ali is not a fan of the current fonts. Changing now is cheap; later it is not. |

Method:

1. Make static mockups first, in the same way as `design/reference/` (HTML, both themes): record with the stage ladder, composer v2, Pipeline, Today v2, manager home. Save them in `design/reference-v2/`.
2. Ali approves the mockups. Then code.
3. Design QA as before (DESIGN-SYSTEM section 13), plus the hands-on check in section 7.

## 5. New stage order

Stages 0 to 5 stay as built. What is left of stage 5 folds into stage 6B.

### Release 1: BDEs off the sheets

**Stage 6A. Mockups v2.**
- Build: static mockups for D1 to D9 in both themes.
- Show: side by side with the current screens.
- Done when: Ali approves the mockups.

**Stage 6B. Stages and pipeline.**
- Build: lead stages (data, rules, cadences, tests), the stage ladder, stage dialogs (record plans, send price, won, delivered, lost, record and verify payment), off-ramps, the composer stage row, the Pipeline page, the Deals list, Today and Focus mode wired to stages, and polish items D1, D4, D5, D6 and D8.
- Prove: tests for every move and gate; the follow-up rule holds across every move; a full run from new lead to paid by keyboard.
- Show: a recorded run of the full journey, plus the hands-on script for Ali (section 7).

**Stage 6C. Go live for a pilot.**
- Build: first git commit and a private GitHub repo; hosted Supabase; Netlify; real sign-in and system email (`crm@`); invite users; import the real 127 rows (test project first, then production); nightly backups and one restore test; the one-page BDE guide.
- Pilot: one BDE uses it for one week next to the sheet. Then the whole team.
- Done when: the sheet is retired and every record has a next step.

### Release 2: managers

**Stage 7.** Manager home (section 3.7), Reports v1 (funnel by BDE, time in stage, loss reasons, follow-up discipline), redlines with mentions, targets and commission estimate, Settings for stages, picklists, templates, cadences and users.

### Release 3: connections

**Stage 8.** Email: send samples and follow-ups from the CRM with templates, BCC logging, digests.
**Stage 9.** MightyCall call logging and "Calls to tag"; website plan upload leads.

### Release 4: smart

**Stage 10.** AI: Structure my notes, Draft follow-up, Call prep. The weekly brief after that.

### Later, only if the team asks

Wallboard, real-time Live floor with "on a call", the pipeline waterfall chart, Deal review mode, pool auto-return and claims, round robin for inbound leads, phone layouts for manager screens, the density setting.

## 6. What this replaces (needs Ali's OK)

- Decision 2 ("build everything in one go") becomes releases. The full product is still the goal; BDEs just start earlier.
- The old stage numbers 6 to 12 are replaced by section 5.
- The "Later" list above is deferred, not deleted.

## 7. How we approve from now on

1. Each stage ends with a short hands-on script that Ali (or the pilot BDE) runs, not only screenshots. Example for 6B: add a prospect, send samples, log a connected call and move to Project asked, move to Awaiting project, record plans, send a price, mark won, mark delivered, record a payment, verify it.
2. One BDE pilots each release before the rest of the team gets it.
3. Commit to git at the end of every stage.

## 8. Questions for Ali

1. "File sent": does it mean the client sent the drawings (Plans received), or Estipro sent the finished estimate (Delivered)?
2. Are the lead stage names right: New lead, Samples sent, Project asked, Awaiting project?
3. OK to release to BDEs before the manager views, email, calling and AI?
4. OK to defer the "Later" list?
5. Which BDE should pilot?
6. Should Payment chase start after delivery instead of after Won?
7. At Price sent, should "priced by" and "package confirmed" be hard blocks or warnings?
8. Fonts: keep Archivo and IBM Plex, or see one alternative side by side?
9. Done 30 Nov: the code is in the private GitHub repository `estiproglobal/estipro-crm` (decision 29).
10. Are the proposed cadence timings for Project asked and Awaiting project right?
