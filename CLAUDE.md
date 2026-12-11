# Estipro CRM: project context

Read this file fully at the start of every session, then the docs listed below. This folder (`EPG CRM`) is the project.

## What we are building

An internal CRM for Estipro Global's sales team, replacing the Google Sheets follow-up and pipeline sheets. BDEs (sales reps) sign in with their company email and work every prospect from samples sent to paid. Managers and the founder see every pipeline live: where deals are, which are closest to closing, what is slipping, and where the month is heading. Think HubSpot's lead nurturing, rebuilt for a small night-shift team, faster to use and far better looking.

## Who the user is

Ali, founder and CEO of Estipro Global. Not a developer. Explain in plain language, keep plans short, and show results as screenshots rather than code. He approves each stage before the next starts. His standing preference: be direct, flag weak ideas plainly, and explain why.

## Read these, in this order

1. `docs/SALES-PROCESS.md`: how the company sells. The funnel, the four milestones, cadences, templates, commission.
2. `docs/PRODUCT-SPEC.md`: every screen and feature, with acceptance criteria.
3. `docs/DATA-MODEL.md`: tables, rules, time logic, formulas, permissions.
4. `docs/DESIGN-SYSTEM.md`: the "Drawing Set" design system and the banned list.
5. `design/reference-v3/` (the clean look, current) and `design/reference-v2/` (the same screens in the old style, plus the page sources). `design/reference/` is the original Drawing Set and is kept for history only. Open the screenshots in `design/qa/design-v3/` before building any UI.
6. `docs/INTEGRATIONS.md`: Hostinger email, BCC logging, MightyCall, website leads, AI.
7. `docs/BUILD-PLAN.md`: stack, stages, approval gates, tests, backups.
8. `docs/BRAND-ASSETS.md`: which logo file goes where.
9. `docs/DECISIONS.md`: what has been decided and why. Add to it as you go.
10. `import/README.md`: the first data import.
11. `docs/GO-LIVE-STEPS.md`: Stage 6C status, what Ali does, open items, and how to reach the test project. `docs/BACKUP-RESTORE.md`: backups.
12. `docs/REVIEW-2026-11-30.md` and `docs/PLAN-V2.md`: the 30 Nov review and Plan v2 (lead stages, releases, design polish). **Approved 30 Nov (decisions 30 to 38)** and merged into the specs above. The specs win if anything differs.
13. `docs/PLAN-6D.md`: Dialer mode (replaces Focus mode) and the fixes from `docs/QA-REPORT-2026-12-01.md` (the 1 and 2 Dec test of the live site, 52 items). **Done and approved 11 Dec (decision 90).** The CRM is live for the team on the project `estipro-crm-test`, which is the real database. **Stage 7 (Release 2) is in progress**, see item 14 and the stage table.
14. `docs/PLAN-7.md`: Stage 7 (Release 2, the admin portal) in four parts, 7A to 7D. **Order approved 11 Dec (decisions 91 to 95).** Two portals only, BDE and admin (decision 92). BDEs do not see commission (decision 94).

## Hard rules

1. **The follow-up rule is sacred.** Every open company with no open deal has exactly one open follow-up; every open deal has exactly one. Logging cannot finish without the next step. (DATA-MODEL section 5.)
2. **Speed is a feature.** Log a call and set the next follow-up in under 10 seconds, keyboard only. Anything that adds clicks to the BDE's core loop needs the founder's approval.
3. **Clean, not generic.** Follow DESIGN-SYSTEM exactly (the clean light look, decision 41) and its banned list (section 11): no Inter or system fonts, no stock shadcn theme, no gradients, glass or blur, no purple or teal, no emoji or sparkle icons, no heavy shadows, no hex colors outside `tokens.css`. Run `npm run design:lint` before every hand-off.
4. **No em dashes or en dashes** anywhere in the interface, emails or templates. Use commas, colons, full stops, or "to" for ranges.
5. **"Estipro Global" with a lowercase p** in all text. The capital P exists only in the logo artwork. The product is "Estipro CRM".
6. **Copy standards** (SALES-PROCESS section 10): plain, short, Grade 5 to 6, contractor-aware. Never promise permit approval, "stamp only", or imply licenses.
7. **Security:** RLS on every table, secrets server-only, invite-only sign-in restricted to company addresses, audit log on sensitive changes, exports admin-only.
8. **Time is core logic.** Store UTC. Show PKT first and the client's local time second. "Today" is the shift day (6 AM to 6 AM PKT). Test the midnight crossing, every US zone, Arizona and daylight-saving dates.
9. **Stage by stage.** Do not start the next stage in BUILD-PLAN until Ali approves the current one. Never deploy to production, change DNS, invite real users or import real data without his explicit OK.
10. **Do not invent business facts.** If something is not in these docs, ask. Record every answer in `docs/DECISIONS.md`.
11. **Brand assets are read-only.** Copy the files you need from the brand folder; never edit them.

## Stage status

| Stage | Scope | Status |
|---|---|---|
| 0 | Foundation, tokens, style guide, design lint, CI | Local foundation approved. Hosted connections deferred. |
| 1 | Data, rules, RLS, tests, demo seed | Approved by Ali. Built and tested locally with fictional records. |
| 2 | Sign in, app shell, command palette, themes | Approved locally by Ali. Hosted authentication and mail delivery pending. |
| 3 | Companies, contacts, duplicate guard, record page | Approved locally by Ali. |
| 4 | Composer, follow-ups, cadences, timeline, templates | Approved locally by Ali. Recorded keyboard call and next step took 2.70 seconds. |
| 5 | Today, Focus mode, reminders | Mostly built. The rest folds into 6B (decision 36). Focus mode is being replaced by Dialer mode in 6D (decision 52). |
| 6A | Release 1: mockups v2 (stage ladder, Pipeline, Today v2, font option) | Approved by Ali, fonts option B (decision 39). |
| 6B | Release 1: lead and deal stages, Pipeline, Deals list, payments, polish | Approved by Ali (decision 43). Built and tested (136 unit tests; 20 of 21 browser tests, the 21st needs the skipped video tool; keyboard call and next step 2.69 seconds): stage ladder and dialogs, composer stage row, Pipeline, Deals list, compact Today, house controls in the call log (typed dates and times, own dropdowns, sample chips), "Tue 8 Dec" dates, folding left column on the record. |
| 6C | Release 1: hosting, sign-in, real import, backups, pilot BDE | **Done, approved by Ali 11 Dec (decision 90).** Live at https://crm.estiproglobal.com on the Supabase project `estipro-crm-test` (US East), which is the real database. The CRM sends its own sign-in links from `crm@` (decision 83). Nightly encrypted backups, restore-tested (decision 84, `docs/BACKUP-RESTORE.md`). The sheet preload is archived and each BDE adds their own companies (decision 71); six BDEs have accounts (decisions 47, 69, 73). The Google sheet is retired (view only) on Mon 14 Dec. The Netlify badge stays (decision 88). Details: `docs/GO-LIVE-STEPS.md`. |
| 6D | Release 1: Dialer mode (replaces Focus mode) and the QA fixes | **Done, approved by Ali 11 Dec (decision 90).** Dialer mode, Follow-up mode (key U, decisions 67, 68) and the QA fixes, live since 3 Dec; later changes in decisions 74 to 81. Closing items 11 Dec: R1 closed (decision 82), R8 second no-answer counts as done (decision 85, migration 29, live 11 Dec 12:58 AM PKT), R6 calendar date with clock times (decision 86), R3, R4, R5, R7, R9 (decision 87), call scripts moved to Release 2 (decision 89). The 11 Dec screen fixes are live (commit `b6825da`, 11 Dec 12:59 AM PKT). 196 unit and database tests; 28 of 29 browser tests (the 29th needs the video tool). |
| 7 | Release 2, the admin portal (`docs/PLAN-7.md`): 7A mockups and admin test, 7B admin home and redlines, 7C settings and admin, 7D reports | Order approved 11 Dec (decision 91). **7A done on Ali's PC:** mockups approved (decision 96), commission hidden from BDEs (decision 94), admin test done (PLAN-7 section 2a: no screen to check a payment, reopen a job or reopen a company). Waits for its upload. **7B in progress on Ali's PC:** payment check and remove, move back, reopen job and reopen company are built and tested (decision 97, migration 30, not uploaded). The admin home is built to the mockup (decision 98, migration 31, not uploaded). Redlines are built (decision 99, migration 32, not uploaded). Numbers on the home open their lists, custom dates, payment notice to admins (decision 100, migration 33). 228 unit and database tests; 33 of 34 browser tests. **7B approved by Ali 11 Dec (decision 101).** 7A and 7B wait for their upload (migrations 30 to 33, backup first, outside the shift). **7C approved by Ali 11 Dec (decision 105), built on his PC:** part 1 (decisions 102 and 103, migration 34, committed): users and hand-over, targets, commission, stage percentages, lists, sample sets, audit log. Part 2 (decision 104, migration 35): templates and call scripts, follow-up timings, a target for one BDE, invite a person, export, last backup line, the last old dropdowns. 248 unit and database tests; 39 of 40 browser tests. **No upload until all of Stage 7 is built and Ali picks the date (decision 103).** Stage 7 is saved on GitHub on the branch `stage-7`; never push it to `main` before the upload is approved, because `main` rebuilds the live site. **7D approved by Ali 11 Dec (decision 107), built on his PC** (decision 106, migration 36): six reports with export. 255 unit and database tests; 42 of 43 browser tests. Added 11 Dec, same upload: a BDE sees only their own companies and the pool (decision 109, migration 37), and the fixes from Claude's QA pass (decision 110, migration 38, `docs/QA-REPORT-2026-12-11.md`). **Next session: build `docs/PLAN-CLOSED-AND-REMOVE.md`** (closed companies hidden by default, admin-only Remove company and Restore; approved 11 Dec, decision 111, migration 39, same upload). **All of Stage 7 is built and approved. The upload waits for 30 Dec 2026, when Netlify's free build credits reset (decision 108; steps in `docs/GO-LIVE-STEPS.md`). Netlify builds every push to `main` for about 15 of 300 monthly credits, so group changes into few pushes.** |
| 8 | Release 3: email (send, BCC logging, digests) | Not started |
| 9 | Release 3: MightyCall, website leads | Not started |
| 10 | Release 4: AI features | Not started |
| Later | Wallboard, real-time floor, waterfall, deal review, pool auto-return, round robin | Deferred (decision 37) |

Update this table at the end of every stage.

## Folder map

```
EPG CRM/
  CLAUDE.md               this file
  PROMPT.md               the kickoff prompt Ali used to start the build
  docs/                   specs (see the reading order above)
  design/reference*/      reference screens (do not ship); v3 is current
  import/                 first data import (cleaned follow-up sheet and existing clients)
  (app code goes here: package.json, src/, supabase/, tests/, .github/)
```

Brand folder (read-only): `D:\Business\Estipro Global Files\Brand Assets\`

## Business facts used in the app

- Estipro Global, LLC. Phone (314) 877-8007. Email info@estiproglobal.com. Website www.estiproglobal.com.
- Team in Lahore, Pakistan (PKT, UTC+5, no daylight saving), selling to US clients on US hours.
- Users today: Ali (admin), a manager to be named, BDEs Zainab Ali, Mouzam Ali, Hassaan, Mursaleen and Bakht Hussain (calling name Jalen, added 4 Dec, decision 69). Emails and calling names: DECISIONS 47 and 69.
