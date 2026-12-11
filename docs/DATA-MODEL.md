# Data model and rules

Postgres on Supabase. This file describes tables, enums, derived values and the rules the database must enforce. Write the actual SQL as Supabase migrations. Names here are the names to use.

Conventions:

- Primary keys: `uuid` default `gen_random_uuid()`.
- Every table has `created_at timestamptz default now()` and, where rows change, `updated_at` maintained by a trigger.
- Timestamps are stored in UTC (`timestamptz`). Plain calendar dates that belong to a US client (bid due date, delivery date) are `date` with no time zone.
- Money is `numeric(12,2)` in USD. Commission is `integer` PKR.
- Soft delete with `deleted_at` where noted. Normal queries exclude soft-deleted rows.
- Human references: companies `EP-0001`, deals `D-0001`, from sequences. Shown in the UI in IBM Plex Mono.

## 1. Time: shift day, calling window, US time zones

These three ideas drive "today", "overdue" and "callable now". Put them in SQL functions and mirror them in one TypeScript module with unit tests.

- **Shift day.** The team works roughly 5 PM to 2 AM PKT, across midnight. A shift day runs from `shift_day_cutoff` (default 06:00 PKT) to the same time next day. `shift_day(ts)` returns the PKT date of the shift a timestamp belongs to: subtract the cutoff hours, then take the PKT date. Example: Wed 01:30 PKT belongs to Tuesday's shift day.
- **Due and overdue.**
  - A date-only follow-up (`due_date`) is due on that shift day. It is overdue when the current shift day is after `due_date`.
  - A timed follow-up (`due_at`) is due at that moment. It shows "late" 15 minutes after `due_at` and counts as overdue 60 minutes after `due_at`.
  - On time means completed on or before its due shift day (date-only), or no later than 60 minutes after `due_at` (timed).
- **Company time zone.** Every company has an IANA time zone. Default from the US state (primary zone of the state); if no state, infer from the phone area code using a bundled area code table; the BDE can override. Split states (TX, FL, TN, KY, IN, MI, ND, SD, NE, KS, ID, OR) use their most populous zone unless overridden. Arizona is `America/Phoenix` (no daylight saving).
- **Calling window.** Default 8:00 AM to 5:00 PM local time, Monday to Friday, set in Settings. A company can override (for example "also Saturday"). "Callable now" means the company's local time is inside its window.
- **Display.** BDE-facing times show PKT first and the client's local time second, for example `11:30 PM · 12:30 PM CT`. Bid and delivery dates show as written by the client, with no conversion.

## 2. Enums

```
user_role:          bde | manager | admin
campaign:           estimating | design
company_lifecycle:  lead | samples_sent | client | nurture | not_a_fit | do_not_contact
lead_stage:         new_lead | samples_sent | project_asked | awaiting_project     (decision 31)
temperature:        hot | warm | cold
company_type:       general_contractor | subcontractor | developer_owner | homeowner | architect_designer | engineer | fabricator | supplier | other
deal_stage:         plans_received | price_sent | won | lost
payment_status:     not_due | awaiting | partly_paid | paid | written_off
payment_terms:      pay_after_preview | half_upfront | deposit_milestones | upfront | other
channel:            call | email | text | linkedin | facebook | meeting | other
activity_type:      call | email | text | linkedin | facebook | meeting | note | samples_sent | stage_change | system
activity_direction: outbound | inbound | internal
activity_source:    manual | bcc | sent_from_crm | mightycall | website | import | system | ai
call_outcome:       connected | gatekeeper | voicemail | no_answer | callback_requested | not_interested | wrong_number
followup_status:    open | done | skipped | cancelled
dialer_lead_status: open | converted | dropped                                   (decision 52)
```

Picklists that managers can edit (sources, trades, objections, lost reasons, not-a-fit reasons) are rows in a `picklist_items` table, not enums. Seed them from SALES-PROCESS sections 6 and 8.

## 3. Tables

### users
Linked one-to-one to `auth.users`.

| Column | Type | Notes |
|---|---|---|
| id | uuid | = auth.users.id |
| email | text unique | must end in `@estiproglobal.com` unless listed in `settings.extra_allowed_emails` |
| full_name | text | shown internally |
| calling_name | text | used in client-facing templates |
| role | user_role | |
| campaigns | campaign[] | which campaigns they sell |
| is_active | boolean | false blocks all access through RLS immediately |
| theme | text | `night` or `paper`; BDE default `night`, manager and admin default `paper` |
| density | text | `compact` (default) or `comfortable` |
| daily_targets | jsonb | `{followups, calls, samples}`; null means use team defaults |
| inbound_enabled | boolean | eligible for round robin of inbound leads |
| mightycall_user_key | text | to map MightyCall webhook events to this user |
| last_seen_at | timestamptz | heartbeat, every 60 s while the app is visible |
| last_activity_at | timestamptz | last logged action |
| deactivated_at | timestamptz | |

### companies
| Column | Type | Notes |
|---|---|---|
| id, ref | uuid, text | ref `EP-0001` |
| name | text | |
| name_normalized | text | lower case, `&` to `and`, punctuation removed, suffixes LLC, Inc, Corp, Co, Company, Ltd removed. Indexed with pg_trgm. |
| website | text | |
| domain | text | from website or the first non-free email domain; indexed |
| phone_main | text | E.164 |
| company_type | company_type | |
| trades | text[] | from picklist |
| city, state | text | state is a 2-letter US code |
| timezone | text | IANA |
| calling_window | jsonb | null means default |
| lifecycle | company_lifecycle | see section 4 |
| lead_stage | lead_stage | the next job's stage while no deal is open; see section 4 (decision 31) |
| lead_stage_at | timestamptz | when the lead stage last changed |
| awaiting_job | text | no longer asked (decision 74); kept for older records |
| awaiting_expected_date | date | required at Awaiting project: when they expect to send it |
| temperature | temperature | default warm |
| source | text | picklist |
| campaigns | campaign[] | which campaigns this company is interested in |
| owner_id | uuid null | null means the company is in the shared pool |
| discovery | jsonb | `{bidding_mode, estimating_setup, estimators_count, bids_per_month, deadline_handling, pain_points, software, notes}` |
| objections | text[] | picklist, plus `objection_notes` text |
| samples_sent_at | timestamptz | first time samples were sent |
| first_contacted_at | timestamptz | |
| last_touch_at | timestamptz | last logged activity of any kind by a user |
| last_inbound_at | timestamptz | last connected call or inbound reply |
| nurture_reason, not_a_fit_reason | text | |
| pool_since | timestamptz | when it went to the pool |
| created_by | uuid | |
| deleted_at | timestamptz | |

### contacts
| Column | Type | Notes |
|---|---|---|
| id | uuid | |
| company_id | uuid | |
| first_name, last_name | text | |
| title | text | |
| is_decision_maker | boolean | the first contact on a new company must be the decision maker |
| email | text | unique among non-deleted contacts, case-insensitive |
| extra_emails | text[] | |
| phone, mobile | text | E.164, indexed by digits |
| linkedin_url | text | |
| preferred_channel | channel | |
| notes | text | |

### deals
| Column | Type | Notes |
|---|---|---|
| id, ref | uuid, text | ref `D-0001` |
| company_id, primary_contact_id | uuid | |
| owner_id | uuid | defaults to the company owner |
| campaign | campaign | |
| name | text | the project name, for example "Harbor Point Medical Office" |
| services | text[] | from the 8-service menu |
| trades | text[] | |
| stage | deal_stage | |
| plans_received_at | timestamptz | set on creation |
| drawings_link | text | required at Plans received |
| bid_due_date | date | required for estimating unless "no bid date" is ticked |
| no_bid_date | boolean | |
| project_city, project_state | text | required for design before Price sent |
| design_qualifiers | jsonb | `{building: home|commercial, work: new|addition|remodel|repair, has: plans|sketch|photos|none, purpose: permit|bid|fabrication, city_comments: bool, comments_date, needed_by}` |
| scope_type | text | estimating: `takeoff_only` or `priced_estimate` |
| package_confirmed | boolean | estimating: drawings, specs and addenda confirmed complete |
| expected_value | numeric | BDE's estimate before a price exists |
| price_amount | numeric | required at Price sent |
| price_sent_at | timestamptz | |
| priced_by | text | scope team member, required at Price sent |
| delivery_date | date | required at Price sent |
| scope_notes | text | design: inclusions, exclusions, revision rounds; required at Price sent |
| payment_terms | payment_terms | required at Won |
| won_at, won_amount, won_by | timestamptz, numeric, uuid | won_by = owner at the time of winning, used for commission |
| delivered_at | timestamptz | the preview or file was delivered; anchors Payment chase for pay after preview (decision 33) |
| payment_status | payment_status | `not_due` until won |
| amount_paid | numeric | sum of verified and pending payments, maintained by trigger |
| lost_at, lost_reason, lost_note, lost_to | | lost_reason required at Lost; note required when reason is Other |
| decision_due_date | date | for deals with no bid date: when we expect a yes or no |
| deleted_at | timestamptz | |

### payments
| Column | Type | Notes |
|---|---|---|
| id, deal_id | uuid | |
| amount | numeric | |
| received_at | date | PKT date the money arrived |
| method | text | Payoneer, Stripe, other |
| note | text | |
| recorded_by | uuid | BDE or manager |
| verified_by, verified_at | uuid, timestamptz | only manager or admin; commission counts verified payments |

### followups
| Column | Type | Notes |
|---|---|---|
| id | uuid | |
| company_id | uuid | |
| deal_id | uuid null | set when the follow-up belongs to a deal |
| owner_id | uuid | |
| channel | channel | |
| purpose | text | one line, shown in queues |
| due_date | date null | for date-only |
| due_at | timestamptz null | for timed; exactly one of due_date or due_at is set |
| template_id | uuid null | suggested template |
| cadence_run_id, cadence_step | uuid, int | |
| status | followup_status | |
| snooze_count | int | warn the manager after 3 |
| completed_at, completed_by, completed_activity_id | | |
| is_triage | boolean | created by import: "set the real next step" |

### activities (append-only)
| Column | Type | Notes |
|---|---|---|
| id | uuid | |
| company_id, contact_id, deal_id | uuid | contact and deal optional |
| user_id | uuid null | null for system events |
| type | activity_type | |
| direction | activity_direction | |
| source | activity_source | |
| outcome | text | call_outcome for calls; `sent`, `reply`, `bounced` for email and text |
| occurred_at | timestamptz | defaults to now; can be back-dated up to 7 days by the author |
| duration_sec | int | calls |
| subject | text | email |
| body | text | notes or email text (quoted replies stripped) |
| sample_set_ids | uuid[] | for samples_sent |
| meta | jsonb | for system events: `{from_stage, to_stage, field_changes}`; for imports: original row |
| external_id | text | MightyCall call id or email Message-ID, unique per source |
| edited_at, deleted_at | timestamptz | author can edit body within 24 h; deletion is admin only and audited |

### Supporting tables
- **sample_sets**: `id, name, campaign, trades text[], file_link, is_active`. Seed from the Estipro Sample Library folder names; admin maintains.
- **templates**: `id, name, channel, campaign null, stage_tag, subject, body, owner_id null (null = shared), is_active`.
- **cadences**: `id, key, name, trigger, steps jsonb [{offset_days, channel, purpose, template_key}], is_active`. Seed from SALES-PROCESS section 9.
- **cadence_runs**: `id, cadence_id, company_id, deal_id null, started_at, current_step, status (active, finished, stopped)`.
- **comments** (redlines): `id, company_id, deal_id null, author_id, body, mentions uuid[], resolved_at, resolved_by`.
- **notifications**: `id, user_id, type, title, body, link, payload jsonb, read_at`.
- **saved_views**: `id, user_id, entity, name, filters jsonb, columns jsonb, sort jsonb, is_shared`.
- **targets**: `id, month date, campaign null, user_id null, revenue_usd, plans_received, samples_sent`. Null user means team target.
- **commission_rules**: `id, effective_from date, mode (combined|per_campaign), campaign null, threshold_usd, base_pkr, step_usd, step_pkr`. Seed: combined, 1000, 20000, 500, 10000.
- **settings**: single row jsonb, see section 9.
- **deal_events**: `id, deal_id, at, kind (created, stage, value, won, lost, reopened, reassigned), from_stage, to_stage, weighted_before, weighted_after, user_id`. Written by trigger. Feeds Pipeline movement.
- **pipeline_snapshots**: daily at the shift-day cutoff: `snapshot_date, owner_id, campaign, stage, deal_count, value, weighted_value`.
- **email_messages**: `id, message_id unique, direction, from_email, to_emails, cc_emails, subject, body_text, sent_at, user_id, company_id null, contact_id null, deal_id null, status (filed, unmatched, ignored), activity_id`.
- **mail_accounts**: `user_id, smtp_username, smtp_password_encrypted, append_to_sent boolean, verified_at`. Passwords encrypted with Supabase Vault or AES-256-GCM using a server-only key. Never returned to the browser.
- **call_events**: raw MightyCall webhook payloads: `id, received_at, event_type, call_id, payload jsonb, processed_at, activity_id, error`.
- **inbound_leads**: raw website form posts: `id, received_at, payload jsonb, company_id, deal_id, assigned_to, status`.
- **dialer_leads** (Dialer mode, decisions 52 to 54; PRODUCT-SPEC section 4): quick captures taken during predictive-dialer calls, before a company exists.
  - **Columns:**
    - `id`
    - `owner_id` (the BDE who captured it, default `auth.uid()`)
    - `contact_name` (one box, as heard)
    - `company_name`
    - `phone` (as typed)
    - `phone_digits` (generated, digits only, indexed)
    - `email` (lower case, indexed)
    - `note` (up to 200 characters)
    - `captured_at timestamptz default now()`
    - `status dialer_lead_status default 'open'`
    - `company_id` (null until converted)
    - `converted_at`, `dropped_at`
    - `drop_reason` (Not interested, Wrong number, Already in the CRM, Other)
    - `created_at`, `updated_at`
  - **Checks:**
    - phone or email present (`coalesce(phone_digits,'') <> '' or coalesce(email,'') <> ''`)
    - `drop_reason` required when dropped
    - `company_id` required when converted
  - **Matching** against other BDEs' captures goes through a `security definer` function that returns only who captured it and when, never the details.
  - **Converting** creates the company through the normal New prospect path. It then:
    - sets `first_contacted_at` to `captured_at`
    - sets the source to "Cold call, predictive dialer"
    - writes a system activity "Captured in Dialer mode" with the note.
  - Captures are not companies, so the follow-up rule (section 5) does not apply. The reminder is the Today block (PRODUCT-SPEC section 3), driven by `settings.dialer_reminder_days`.
- **ai_usage**: `id, user_id, feature, model, input_tokens, output_tokens, cost_usd, at`.
- **imports**: `id, file_name, mapping jsonb, status, counts jsonb, created_by`; **import_rows**: `import_id, row_number, raw jsonb, result, company_id, message`.
- **audit_log**: `id, at, actor_id, action, entity, entity_id, before jsonb, after jsonb`. Written by triggers on companies, contacts, deals, payments, followups (status changes only), users, settings, commission_rules, picklist_items, and by the export endpoint.

## 4. Lifecycle and stage rules

### Company lifecycle
- `lead`: created but samples not sent yet (inbound leads, or captured before sending).
- `samples_sent`: set automatically when a `samples_sent` activity is logged.
- `client`: set automatically when any deal is won. Stays client.
- `nurture`: set by the BDE ("not now, check back monthly"). Starts the Nurture cadence.
- `not_a_fit`, `do_not_contact`: set by the BDE with a reason. Closes all open follow-ups and stops cadences. Only a manager can reopen.

### Lead stage (decision 31)
- Lives beside `lifecycle`; `lifecycle` still carries client, nurture, not a fit and do not contact. Folding the two is deferred until after go-live.
- `new_lead` on creation without samples; `samples_sent` set automatically when a `samples_sent` activity is logged.
- `project_asked` and `awaiting_project` are set by the BDE in one action, usually while logging. `awaiting_project` requires only `awaiting_expected_date` (decision 74). Record plans needs only the campaign and the next step; a job with no name gets "New job, <day>" and can be renamed. A price needs only the amount and the delivery date (decisions 75, 76).
- The BDE may move a lead stage back (for example Awaiting project to Project asked). Moving a deal back stays manager only.
- While a company has an open deal, the lead stage is frozen and not shown. When the last open deal closes (won and paid, or lost), the lead stage becomes `project_asked`.
- Every lead stage change writes a `stage_change` activity with `meta = {scope: 'lead', from, to}` and starts the matching cadence (section 6).
- Awaiting project 10 working days past `awaiting_expected_date` with no plans appears in Needs attention.

### What stage a company shows
`display_stage` (a view column): Nurture, Not a fit and Do not contact override everything; else the furthest stage among its open deals (Price sent beats Plans received; Won and not yet paid shows Won); if none, its lead stage. A client with no open deal shows its lead stage with a Client tag.

### Deal stages and gates
Stages move forward only: Plans received, then Price sent, then Won or Lost. Lost can be reached from any open stage. Moving backwards, or reopening a won or lost deal, is manager or admin only and is logged.

Each move opens a small dialog that asks only for missing required fields:

| Move to | Required |
|---|---|
| Plans received (create) | name, campaign, drawings link; estimating: bid due date or "no bid date" plus a decision due date; design: the seven qualifiers, at least city and state |
| Price sent | price, delivery date; design: city and state, scope notes. Warnings (not blocks) for the first month after go-live: priced by; estimating: package confirmed (decision 34). Warning if delivery date is less than 1 business day before the bid due date |
| Won | won amount (defaults to price), payment terms; if a payment is already received, amount and date |
| Delivered (won deals) | delivered date (defaults to today). Starts Payment chase for pay after preview |
| Lost | lost reason; note when reason is Other |

Every stage change writes an activity (`stage_change`) and a `deal_events` row, and starts the matching cadence (section 6).

### Payment status
Derived from won amount and payments: `awaiting` (none paid), `partly_paid`, `paid` (paid to at least won amount), or `written_off` (manager only). Won but unpaid for 7 days shows in Needs attention.

**Admin actions (migration 30, decision 97).** `admin_action(p)` is for managers and admins only: `check_payment`, `reject_payment` (unchecked only, reason required, deletes the row, audit log keeps it), `move_back` (Price sent to Plans received), `reopen_job` (lost, or won with no payment; needs `next`), `reopen_company` (Not a fit or Do not contact; needs `next`, which goes to each open job, or to the company when it has none). `payments_waiting()` lists unchecked payments for an admin.

**Admin home (migration 31, decision 98).** `admin_home(p)` takes `campaign`, `rep` and `period` (`month`, `last_month`, `quarter`) and returns the number strip, this shift by BDE, pipeline by BDE, the eight Needs attention lists, closest to close and the funnel by BDE. Managers and admins only.

**Redlines (migration 32, decision 99).** `redline_action(p)`: `post` (admins only; `company`, optional `deal`, `body`) adds a row to `comments` and a notice to the owner; `resolve` (`id`; the record's owner or an admin) sets `resolved_at` and `resolved_by`. `mentions` stays unused.

**Lists behind the admin home (migration 33, decision 100).** `admin_list(p)` takes the same filters as `admin_home` plus `kind` (and `stage` for leads) and returns up to 500 records. `admin_home` also takes `period: custom` with `from` and `to`. A trigger on `payments` sends every admin a `payment_reported` notice.

**Settings for admins (migration 34, decision 102).** `settings_page()` returns everything the Settings page shows: users with what each owns, daily targets, this month's money targets, the current commission rule, stage percentages, default job values, lists, sample sets and the last 100 audit rows. `settings_action(p)` makes every change, by `kind`: `user`, `deactivate` (hands companies, jobs, open follow-ups and open dialer leads to the people in `to`, dealt out in turn, then switches the person off), `reactivate`, `daily_targets`, `month_targets` (rows in `targets` with no user: no campaign is the team total), `commission` (a new `effective_from` adds a rule), `numbers` (stage percentages and default job values), `list_item` and `sample_set` (add, rename, switch off; no delete). Both are for managers and admins only. The last active admin cannot be made a BDE or deactivated, and nobody can deactivate themselves. `admin_home` reads the month's money target from `targets`.

**Settings, second part (migration 35, decision 104).** `settings_more()` returns the shared templates (call scripts are templates on the call channel, with a `stage_tag`), the follow-up timings with their steps, this month's target for each BDE and the time of the last backup. `settings_more_action(p)` by `kind`: `template` (add, edit, switch off; the name is fixed after it is made), `cadence_step` (day and channel of one existing step, kept in order), `rep_target` (a `targets` row with a user and no campaign). `invite_check(address)` is asked by the server before an invite: admins only, a company address, not already a user. `export_rows(what)` returns companies, contacts, jobs, payments or followups and writes an `export` row to `audit_log`. `backup_log` holds one row per finished nightly backup; nobody can read it directly. `shift_item` picks the call script by the job's stage, else Nurture, else the lead stage, then a script for any stage. `templates` and `cadences` now have audit triggers.

**Reports (migration 36, decision 106).** `admin_reports(p)` takes the same filters as `admin_home` and returns `funnel`, `activity` (per BDE per shift day), `hours` (calls by PKT hour), `discipline`, `money` (`by_rep`, `by_month` for six months, `aging` of won jobs not paid), `time_in_stage` (median days for three steps) and `lost` and `closed` reasons. Money is checked payments by the day received, credited to the seller. `report_export_log(what, row_count)` writes an `export` row to `audit_log` before a report file is made.

**Targets by month (migration 38, decision 110).** `month_targets(m)` returns the team, campaign and per-BDE money targets for this month or next month; `set_rep_target(p)` saves one BDE's target for either month (`settings_action` kind `month_targets` already takes a month). Managers and admins only.

## 5. The follow-up rule (the reason this CRM exists)

These invariants must hold. Enforce them in the database (constraints, triggers) and in the server actions, and check them with a nightly repair job.

1. A company that is open (`lead`, `samples_sent`, `client`, `nurture`) and has **no open deal** has **exactly one** open company-level follow-up (`deal_id is null`).
2. Each **open deal** has **exactly one** open follow-up linked to it. A company with open deals has no company-level follow-up.
3. A company in `not_a_fit` or `do_not_contact` has no open follow-ups.
4. Completing a follow-up (or logging any activity that completes it) requires scheduling the next one in the same action, unless the record is being closed (not a fit, do not contact). The UI cannot submit without it.
5. When the last open deal of a company is won or lost, the same dialog schedules the company's next follow-up (the Next plans or Lost recycle cadence suggests it).

Partial unique indexes enforce "at most one": unique `(deal_id) where status = 'open' and deal_id is not null`, and unique `(company_id) where status = 'open' and deal_id is null`. "At least one" is enforced in the server actions and checked nightly: any open record without a follow-up gets one dated today with purpose "Set the next step" and a notification to the owner and manager.

## 6. Cadence engine

- Starting a cadence creates a `cadence_runs` row and the first follow-up.
- When a follow-up from a run is completed, the next step is suggested: date = run start + step offset (moved to the next US weekday), channel and template from the step. The BDE can accept or change it.
- Starting a new cadence on the same record stops the old run.
- Triggers: new lead, samples sent, project asked, awaiting project, price sent, won with pay after preview (delivery check), delivered with pay after preview or won with other terms and money due (payment chase), design deal with city comments, won and paid with no other open deal, lost with no other open deal, moved to nurture. See SALES-PROCESS section 9.
- Price chase also adds a "day before bid" call when the deal has a bid due date.

## 7. Duplicate guard

Run on every keystroke in New prospect (debounced) and on import. Blocking matches:

- contact email equal (case-insensitive)
- phone equal (digits of E.164, any contact or company phone)
- company domain equal, ignoring free email domains (gmail.com, yahoo.com, hotmail.com, outlook.com, aol.com, icloud.com, me.com, live.com, msn.com, comcast.net, att.net, sbcglobal.net, verizon.net, bellsouth.net, protonmail.com, ymail.com, and a list admins can extend)
- normalized company name equal

Warning (not blocking): normalized name trigram similarity of 0.55 or more.

On a match, show the existing company, its owner and last touch, and offer: open it (only if the user can see it), or "Ask for it" (notifies the owner's manager). If the existing company is in the pool, offer "Claim". This is the one place a BDE learns about another BDE's company, and it shows nothing more than the name, the owner and the last touch date (decision 109).

## 8. Derived values

### Weighted value of an open deal
`value = price_amount ?? expected_value ?? settings.default_deal_value[campaign]`
`weighted = value × settings.stage_probability[stage]` (defaults: plans_received 0.25, price_sent 0.55).

### Close score (0 to 100), computed in a SQL view, deterministic
Start from the stage: plans_received 30, price_sent 50. Then add:

| Signal | Points |
|---|---|
| Connected call or inbound reply in the last 3 days | +15 (or +8 if in the last 7 days) |
| No activity of any kind for 7+ days | -10 (-20 if 14+ days) |
| Price sent and bid due in 0 to 3 days | +15 (4 to 7 days: +8) |
| Bid due date has passed | -25 |
| Company already a client | +10 |
| Temperature hot / cold | +8 / -8 |
| The deal's follow-up is overdue | -10 |

Clamp to 0 to 100. Labels: High 70+, Medium 45 to 69, Low under 45. Show the reasons on hover ("+15 reply yesterday, +15 bid in 2 days").

### Funnel metrics (for a period and filters)
- Samples sent: companies with `samples_sent_at` in the period.
- Plans received: deals with `plans_received_at` in the period.
- Price sent: deals with `price_sent_at` in the period.
- Won / Lost: deals with `won_at` / `lost_at` in the period.
- Samples to plans: deals created in the period ÷ companies with samples sent in the period (label it "period ratio"). Reports also show the cohort version: of companies with samples sent in the period, the share that ever reached plans received.
- Plans to won: won in the period ÷ plans received in the period. Win rate: won ÷ (won + lost) for deals decided in the period.
- Follow-ups on time: completed on time ÷ due in the period.
- Paid: verified payments received in the period. Pending payments shown separately.

### Commission estimate
For each BDE and month (PKT): `paid = sum(verified payments in the month on deals where won_by = that BDE)`. With the active rule (combined mode): `paid < threshold → 0`, else `base_pkr + floor((paid - threshold) / step_usd) × step_pkr`. Show "next step at $X, $Y to go". Pending (unverified) payments are shown as a second figure, never mixed in silently. Unit test: $999.99 → 0; $1,000 → 20,000; $1,499 → 20,000; $1,500 → 30,000; $2,250 → 40,000.

### Pipeline movement (waterfall)
For a period: start = weighted open value at the period start (from `pipeline_snapshots`), then the sum of `deal_events` changes grouped as New (created), Re-priced (value changes on open deals), Won (left the pipeline as won), Lost, Reopened. End = current weighted open value. The parts must add up exactly to the end value; test it.

## 9. Settings (single row, admin edits in the UI)

```
shift_day_cutoff: "06:00"            shift_start: "17:00"   shift_end: "02:00"   working_days: [1,2,3,4,5]
calling_window: {start: "08:00", end: "17:00", days: [1,2,3,4,5]}
stage_probability: {plans_received: 0.25, price_sent: 0.55}
default_deal_value: {estimating: 300, design: 300}      (update design once there is history)
team_daily_targets: {followups: 20, calls: 40, samples: 5} (placeholders; the manager sets real numbers on day one)
pool_flag_days: 14     pool_return_days: 30     pool_auto_return: true     pool_claims_per_day: 10
snooze_warning_count: 3
dialer_reminder_days: 2              (shift days before an open dialer lead shows on Today, decision 54)
send_cap_per_user_per_day: 100
digests: {bde_time: "16:45", manager_time: "15:00", weekly_brief: "Mon 15:00"}
extra_allowed_emails: []             free_email_domains: [...]
ai: {enabled: true, model_fast: "claude-haiku-5-5", model_writing: "claude-sonnet-5-5", monthly_cap_usd: 20}
wallboard_token: "<random>"
```

## 10. Row-level security

Helper functions: `auth_user()` returns the `users` row for `auth.uid()` and requires `is_active`; `is_manager()` is true for manager or admin.

| Table | BDE | Manager | Admin |
|---|---|---|---|
| companies, contacts | read own and pool; insert (owner = self); update own; claim from pool | read and write all; reassign | all |
| deals | read on own companies; insert and update on own companies | all | all |
| activities | read on own companies; insert on own records; edit own body within 24 h | read all; insert anywhere; edit any | all, including delete |
| followups | read own (and all for the floor view via a manager-only view); write own | all | all |
| payments | read own deals; insert on own deals; cannot verify | all, verify | all |
| comments | read on records they can read; insert | all | all |
| dialer_leads | read, insert and update own; no delete | read and update all | all, including delete |
| templates, cadences, sample_sets, picklists | read; personal templates own | write | write |
| users | read basic fields of active users | read all; invite BDEs | all |
| settings, commission_rules, mail_accounts (others), audit_log, imports | none | read settings, targets | all |
| exports | none | none | yes, logged |

Other BDEs' records are hidden from a BDE (decision 109, migration 37, `crm_private.can_see_company`): not in lists, search, the pipeline or the record page, and neither are their contacts, jobs, timeline, comments or job events. Double-calling is prevented by the duplicate guard instead (section 7). Comments are readable only on a company the reader can see, so a mention on another BDE's company reaches only its owner and managers.

Service role keys are used only in server-only job and webhook routes, never in the browser.
