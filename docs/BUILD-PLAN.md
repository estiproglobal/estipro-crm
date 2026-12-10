# Build plan

> **Updated 30 Nov 2026 (decisions 30 to 38).** Stages 0 to 5 below stand as built. From stage 6 on, follow section 4a ("Releases"), which replaces the old stages 6 to 12 in section 4. The old text is kept for reference: its build and test details still apply when that work comes up in a release. Everything ships in releases, not as one release.

The whole product in PRODUCT-SPEC.md was planned to ship as one release. It is built in the stages below so the founder can see real screens early and correct direction before it gets expensive. **At the end of each stage: show screenshots (both themes), explain in plain words what works, list anything you were unsure about, and wait for the founder's OK before starting the next stage.**

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js (current stable, App Router), TypeScript strict, React Server Components, Server Actions | one codebase for UI and server |
| Database, auth, realtime, cron | Supabase (Postgres, Auth, RLS, Realtime, pg_cron, pg_net, Vault) | free tier fits a team this size; rules live in the database |
| Data access | `@supabase/ssr` and `supabase-js` with the user's session so RLS always applies; generated types | no ORM that bypasses RLS |
| Migrations | Supabase CLI SQL migrations, committed | reproducible |
| Styling | Tailwind CSS with the tokens from DESIGN-SYSTEM as CSS variables; no default theme | the look is ours |
| Components | Radix UI primitives (unstyled), `cmdk` (command palette), TanStack Table and Virtual, react-hook-form with zod | accessible behavior, custom style |
| Icons | Phosphor Icons, Light weight | see DESIGN-SYSTEM |
| Charts | hand-built SVG with d3-scale and d3-shape | no library look |
| Dates and time zones | `date-fns` and `date-fns-tz` (or Temporal with a polyfill); one tested `time.ts` module | shift day and US zones are core logic |
| Phones | `libphonenumber-js` | E.164 matching |
| Email | `nodemailer`, `imapflow`, `mailparser` | Hostinger SMTP and IMAP |
| AI | `@anthropic-ai/sdk` | INTEGRATIONS section 7 |
| Tests | Vitest (logic), Playwright (flows and screenshots) | |
| Hosting | Netlify free plan (commercial use is allowed on it) | Vercel's free plan is non-commercial only, so it is not an option |
| Backups | GitHub Actions nightly `pg_dump`, encrypted | Supabase free has no managed backups |

Notes:
- Netlify free runs on monthly credits. Deploy only from `main` when a stage is approved; turn off deploy previews and branch deploys to save credits. If credits become a problem, Cloudflare Workers (with the OpenNext adapter) is the fallback.
- Supabase free projects pause after a week with no activity. Daily use prevents this. If the database passes about 400 MB or a pause ever happens, recommend Supabase Pro (about $25 a month, includes daily backups) to the founder.
- Domain: `crm.estiproglobal.com`, a CNAME at Hostinger DNS pointing to Netlify.

## 2. Working environment

The founder's machine is Windows 11 with Node installed and Git Bash available. Python is probably not installed (it was not on the website project). Prefer Node scripts for tooling. Ask before installing anything system-wide.

The founder is not a developer. Explain in plain language. Show results as screenshots, not code. Keep plans short. When he has to do something (create an account, paste a key, change DNS), give numbered click-by-click steps and wait.

## 3. Things only the founder can do

Ask for these when the stage needs them, not all at once:

1. A company GitHub account and a private repo (stage 0).
2. A Supabase account and project (region: closest to the US East Coast or Europe; ask), and the keys (stage 0).
3. A Netlify account connected to the repo (stage 0, deploy in stage 12).
4. Hostinger: create `crm@` and `log@` mailboxes, share their passwords securely, add the `crm` CNAME (stage 8 and 12).
5. MightyCall: add the webhook URL, map each BDE's MightyCall user (stage 9).
6. Website: give the PHP snippet to whoever maintains the site (stage 9).
7. Anthropic API key and a monthly budget (stage 10).
8. The list of users: full name, calling name, email, role, campaigns (stage 2).
9. Real daily targets, monthly revenue targets per campaign, and the design default deal value (stage 7).

## 4. Stages

Each stage lists what to build and how to prove it works. "Show" means screenshots at 1440 px in both themes plus a short plain-language note.

### Stage 0: Foundation
Build: repo, Next.js app, Supabase project linked, environment files, fonts with `next/font`, tokens as CSS variables for both themes, Tailwind configured with only those tokens, Phosphor icons, `npm run design:lint` (DESIGN-SYSTEM section 13), Vitest and Playwright set up, a CI workflow running lint, type check, tests and design lint.
Show: a `/dev/styleguide` page with every token, type style, button, input, tag, legend square, title block, table and meter, in both themes, next to the reference screenshots.
Done when: the style guide visibly matches the reference language and design lint passes.

### Stage 1: Data and rules
Build: all tables, enums, indexes (including pg_trgm), triggers (refs, updated_at, audit, lifecycle, payment status, deal_events, follow-up invariants), views (display stage, close score, today queue), SQL functions for shift day and calling window, RLS policies, seed picklists, cadences, templates and commission rule, and a realistic demo dataset (fictional companies) for development.
Prove: Vitest and SQL tests for RLS (a BDE cannot edit another BDE's company; a deactivated user sees nothing), the follow-up invariants, shift day across midnight, calling window across all US zones including Arizona and daylight-saving change dates, close score, commission (the cases in DATA-MODEL section 8), and pipeline movement adding up.
Show: a plain-language summary of the rules with the test results.

### Stage 2: Sign in and app shell
Build: invite-only auth (magic link and password), domain restriction, sign-in page in the Drawing Set style, sidebar for each role, top bar, command palette (navigation and search), theme toggle, keyboard shortcut overlay, notifications bell (empty), user settings (calling name, theme, density, mailbox connection placeholder).
Show: sign-in, shell for BDE and manager, command palette open.

### Stage 3: Companies and contacts
Build: companies list with saved views and filters, new prospect panel with live duplicate guard, company record (header, title block, people, discovery, company facts, read-only mode for others' records), contacts editing, pool and claim.
Show: list, new prospect with a blocked duplicate, record page against the reference.

### Stage 4: Logging and follow-ups
Build: the composer (call, email as log only for now, text, note, meeting), outcomes, the mandatory next step, cadence engine and suggestions, snooze, timeline with filters, samples sent with sample sets, templates library (copy and `mailto:`), redline display.
Prove: you cannot leave an open record without a next step; cadence dates skip US weekends; timing math is right.
Show: composer, timeline, a full log and schedule in under 10 seconds (record a short Playwright video).

### Stage 5: Today and Focus mode
Build: Today exactly as specified (calling hours strip, shift strip, grouped queue, right rail), Focus mode, callback reminders and browser notifications, "needs a next step" triage, real-time updates of counts.
Show: Today against the reference at 1440 and 1280 px, Focus mode, a callback notification.

### Stage 6: Deals and the pipeline
Build: deals with both campaigns, the stage dialog with gates and warnings, deal detail panel with the dimension line, payments and verification, close score with reasons, pipeline board and table, bid countdowns, Payment chase cadence.
Show: board, a stage move with the dialog, a won deal waiting for payment, the dimension line.

### Stage 7: Manager views
Build: Command center, Live floor page (Supabase Realtime), Reports, Needs attention, Deal review mode, redline comments with @mentions and notifications, targets and commission settings and estimates, Wallboard.
Show: Command center against the reference in both themes, Live floor updating while a second browser logs activity, Wallboard.

### Stage 8: Email
Build: system SMTP for auth and notifications, BCC logging job, unmatched email filing, connect mailbox and send from the CRM, digests (BDE, manager, weekly numbers).
Prove: a BCC'd email and a forwarded reply both land on the right contact; duplicates are ignored; send cap works.
Show: a logged email in the timeline, a digest email.

### Stage 9: MightyCall and website leads
Build: the MightyCall webhook (after inspecting real payloads with the founder), call matching and "Calls to tag", On a call status; the website lead endpoint and the PHP snippet; round robin.
Show: a real test call landing in the CRM; a test form submission creating a lead and a deal.

### Stage 10: AI
Build: Structure my notes, Draft follow-up, Call prep, Weekly brief with number validation, usage logging and the monthly cap.
Show: each feature on a demo record, plus a brief that fails validation and falls back correctly.

### Stage 11: Admin
Build: all Settings sections, user invite and deactivation with the reassignment wizard, import wizard (run it on `import/followup-sheet-clean.csv` in a test project), export, audit log page, pool rules.
Show: the import preview with duplicates, the deactivation wizard.

### Stage 12: Hardening and go-live
Build: nightly backup workflow and a written restore test, error monitoring (Sentry free tier or plain logging to a table, ask the founder), rate limits, security headers, accessibility pass, responsive pass (1280, 1024, 390), performance pass, full design QA of every screen, production deploy, DNS, real users invited, real import, a one-page "How to use the CRM" guide for BDEs (in the app under Help, plain English, with the keyboard shortcuts).
Show: the full screen set in both themes, the backup and restore proof, the live URL.

## 4a. Releases (replaces stages 6 to 12, decision 36)

Each stage ends with screenshots in both themes **and a short hands-on script** Ali clicks through (decision 38). Commit and push to GitHub at the end of every stage (decision 29).

### Release 1: BDEs off the sheets

**Stage 6A: Mockups v2.** Build static HTML mockups in `design/reference-v2/`, both themes, reusing `design/reference/css/drawing-set.css`: company record with the stage ladder and composer v2; the Pipeline page (lead table and job board); Today v2 with the compact top band; one alternative font pairing beside the current one. Show side by side with the current screens. Done when Ali approves the mockups and picks the fonts.

**Stage 6B: Stages and pipeline.** Build lead stages (migration, rules, cadences, tests), the stage ladder, stage dialogs (record plans, send price, won, delivered, lost, record and verify payment), off-ramps (nurture, not a fit, do not contact), the composer stage row, the Pipeline page, the Deals list, Today and Focus mode wired to stages, and the polish items: custom controls instead of native selects and date inputs, one date language, quiet empty states, overdue always red, composer in two zones. Prove: tests for every allowed and blocked move; the follow-up rule after every move; payment chase anchored to Delivered; stale Awaiting project; a full keyboard run from new lead to paid. Show: a recorded run and Ali's hands-on script.

**Stage 6C: Go live for a pilot.** Build: hosted Supabase, Netlify, real sign-in and system email (`crm@`), invite users, import the real 127 rows (test project first), nightly backups and one restore test, the one-page BDE guide. One BDE uses it for a week next to the sheet, then the whole team. Done when the follow-up sheet is retired and every record has a next step. Needs from Ali: the pilot BDE, user list, Supabase and Netlify accounts, Hostinger `crm@` mailbox, go-live approval.

**Stage 6D: Dialer mode and the QA fixes (decisions 52 to 56).** Plan: `docs/PLAN-6D.md`. Build: Dialer mode (quick capture during predictive-dialer calls, a list to sort, one-click Create prospect, the Today reminder), replacing Focus mode everywhere (app, tests, training manual); then the fixes from `docs/QA-REPORT-2026-12-01.md` in four batches (speed; follow-up and cadence logic; data checks and security; screen polish). Prove: the Dialer mode acceptance in PRODUCT-SPEC section 4; every QA item re-checked on the live site; tests green; design lint clean. Show: the Dialer mode mockup before building (decision 38), then Ali's hands-on script in PLAN-6D section 3. Uploads go out outside the BDE shift; every migration follows a manual `pg_dump`.

### Release 2: managers (stage 7)
**Plan: `docs/PLAN-7.md` (decisions 91 to 95), which replaces the list below where they differ.** Manager home (KPI strip, pipeline by BDE by stage, overdue by BDE, Needs attention, Closest to close, Funnel by BDE), Reports v1 (funnel by BDE, time in stage, loss reasons, follow-up discipline), redlines with mentions, targets and commission estimate, Settings for stages, picklists, templates, cadences, users, and the remaining admin items from old stage 11 (deactivation wizard, export, audit log).

### Release 3: connections (stages 8 and 9)
Old stage 8 (email: send from the CRM, BCC logging, digests) and old stage 9 (MightyCall, website leads, with inbound leads assigned to a chosen owner instead of round robin).

### Release 4: smart (stage 10)
Structure my notes, Draft follow-up, Call prep. The weekly brief after that.

### Deferred
See PRODUCT-SPEC section 15a.

## 5. Testing that must exist before go-live

- Unit: time module (shift day, overdue, callable now, weekend skipping, all zones, daylight saving dates), duplicate normalization, commission, close score, weighted value, pipeline movement reconciliation, template merge.
- Database: every RLS rule in DATA-MODEL section 10, the follow-up invariants, lifecycle and payment triggers.
- End to end (Playwright): new prospect with duplicate block; log and schedule; Dialer mode capture and convert (replaced the Focus mode run, decision 52); deal from plans to won to paid; manager reassigns; deactivation; import; BCC email filing (with a test mailbox); website lead; MightyCall call (with a recorded payload).
- Visual: screenshot set for every main screen in both themes, compared against the previous stage to catch regressions.

## 6. Backups

- GitHub Actions workflow, nightly at 06:30 PKT: `pg_dump` of the Supabase database (connection string in a GitHub secret), compressed, encrypted with `age` (public key in the repo, private key kept by the founder offline), stored as a workflow artifact for 30 days (or pushed to a separate private backups repo; ask).
- Write a step-by-step restore guide and test it once on a scratch Supabase project before go-live.
- Settings shows the last successful backup time (the workflow reports back to a small endpoint).

## 7. Definition of done (for the whole build)

- Every item in PRODUCT-SPEC.md works, or the founder agreed in writing (DECISIONS.md) to drop it.
- All tests pass in CI. Design lint passes. No em or en dashes in the UI.
- Every screen passes the design QA checklist in both themes.
- The real follow-up sheet is imported, every imported company has a next step, and the four BDEs have signed in and logged real work.
- Backups run nightly and a restore has been tested.
- `docs/DECISIONS.md` is up to date with every change agreed during the build.
