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
5. `design/reference/`: three reference screens in both themes. Open the screenshots before building any UI.
6. `docs/INTEGRATIONS.md`: Hostinger email, BCC logging, MightyCall, website leads, AI.
7. `docs/BUILD-PLAN.md`: stack, stages, approval gates, tests, backups.
8. `docs/BRAND-ASSETS.md`: which logo file goes where.
9. `docs/DECISIONS.md`: what has been decided and why. Add to it as you go.
10. `import/README.md`: the first data import.
11. `docs/REVIEW-2026-11-30.md` and `docs/PLAN-V2.md`: the 30 Nov review and the proposed new direction (lead stages, new stage order, design polish). **Proposed, not approved.** Do not build from PLAN-V2 until Ali approves it and the approved parts are recorded in `docs/DECISIONS.md`.

## Hard rules

1. **The follow-up rule is sacred.** Every open company with no open deal has exactly one open follow-up; every open deal has exactly one. Logging cannot finish without the next step. (DATA-MODEL section 5.)
2. **Speed is a feature.** Log a call and set the next follow-up in under 10 seconds, keyboard only. Anything that adds clicks to the BDE's core loop needs the founder's approval.
3. **No generic AI design.** Follow DESIGN-SYSTEM exactly. Nothing from its banned list (section 12): no Inter or system fonts, no stock shadcn look, no gradients, no glass, no purple or blue accents, no emoji, no sparkle icons, no icons in colored circles, no rows of rounded KPI cards, no pill badges with dots, no round avatars, no radius above 4 px. Run `npm run design:lint` before every hand-off.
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
| 5 | Today, Focus mode, reminders | In progress with fictional records. |
| 6 | Deals, stage gates, board, payments, close score | Not started |
| 7 | Command center, Live floor, Reports, redlines, Wallboard | Not started |
| 8 | Email: system SMTP, BCC logging, send, digests | Not started |
| 9 | MightyCall, website leads | Not started |
| 10 | AI features | Not started |
| 11 | Admin, import, export, audit, pool, deactivation | Not started |
| 12 | Hardening, backups, go-live | Not started |

Update this table at the end of every stage.

## Folder map

```
EPG CRM/
  CLAUDE.md               this file
  PROMPT.md               the kickoff prompt Ali used to start the build
  docs/                   specs (see the reading order above)
  design/reference/       reference HTML, CSS, fonts, logos and screenshots (do not ship)
  import/                 first data import (cleaned follow-up sheet and existing clients)
  (app code goes here: package.json, src/, supabase/, tests/, .github/)
```

Brand folder (read-only): `D:\Business\Estipro Global Files\Brand Assets\`

## Business facts used in the app

- Estipro Global, LLC. Phone (314) 877-8007. Email info@estiproglobal.com. Website www.estiproglobal.com.
- Team in Lahore, Pakistan (PKT, UTC+5, no daylight saving), selling to US clients on US hours.
- Users today: Ali (admin), a manager to be named, BDEs Zainab Ali, Mouzam Ali, Hassaan, Mursaleen. Ask Ali for emails and calling names when stage 2 needs them.
