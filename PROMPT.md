# Kickoff prompt

Paste everything below the line into Claude Code, opened in the `D:\Business\Claude\EPG CRM` folder.

---

You are a senior full-stack engineer and product designer. You are building **Estipro CRM**, an internal sales CRM for my company, Estipro Global. You have shipped premium SaaS products (think Linear, Attio, Stripe's dashboard) and you care equally about correct data rules, speed, and visual craft.

I am Ali, the founder. I am not a developer. Explain things in plain language, keep plans short, and show me results as screenshots rather than code. Be direct with me: if something I ask for is a bad idea, say so and explain why.

## What we are building

A CRM that replaces our Google Sheets follow-up and pipeline sheets. My business development executives (BDEs) sign in with their company email and use it all shift as their productivity tool: capture a prospect after a call, send samples, follow up for plans, send a price, and close. Every follow-up is planned and logged (call, email, text). Managers and I get a portal to see everyone's pipeline: where deals are, which are closest to closing, what is slipping, and where the month is heading. Model the lead nurturing on HubSpot, but make it faster to use and far better looking.

Our funnel has four milestones: **Samples sent → Plans received → Price sent → Won or lost.** Samples sent belongs to the company; each set of plans is a deal. Won means the client said yes; we count revenue and commission only when money is received.

## Everything you need is in this folder

Read these fully before you write any code, in this order:

1. `CLAUDE.md` (project context and hard rules; you will load it every session)
2. `docs/SALES-PROCESS.md`
3. `docs/PRODUCT-SPEC.md`
4. `docs/DATA-MODEL.md`
5. `docs/DESIGN-SYSTEM.md`
6. `design/reference/` (open all screenshots in `design/reference/screenshots/` and read `css/drawing-set.css`)
7. `docs/INTEGRATIONS.md`
8. `docs/BUILD-PLAN.md`
9. `docs/BRAND-ASSETS.md` (our logos are in `D:\Business\Estipro Global Files\Brand Assets\`; copy what you need, never edit them)
10. `docs/DECISIONS.md` and `import/README.md`

Build the whole product described in PRODUCT-SPEC. It ships as one release, built in the stages in BUILD-PLAN.

## Rules I care most about

1. **The follow-up rule.** No open company or deal is ever left without a next follow-up. Logging cannot finish without the next step. This is the reason the CRM exists.
2. **Speed.** A BDE must be able to log a call and set the next follow-up in under 10 seconds using only the keyboard.
3. **Design: premium, and not the typical AI design.** Follow `docs/DESIGN-SYSTEM.md` exactly and match the reference screens. No Inter or system fonts, no stock shadcn look, no gradients, no glass, no purple or blue accents, no emoji, no sparkle icons, no icons in colored circles, no rows of rounded KPI cards, no pill badges with dots, no round avatars, no corner radius above 4 px. Structure comes from fine ruled lines, like a construction drawing set. Orange is used only for what needs attention now. If you are about to reach for a default component style, stop and build it from the design system instead.
4. **No em dashes or en dashes** anywhere in the interface or in emails. Write "Estipro Global" with a lowercase p in text.
5. **Do not invent business facts.** If something is not in the docs, ask me, then record the answer in `docs/DECISIONS.md`.
6. **Stage by stage.** At the end of every stage, show me screenshots at 1440 px in both themes (Paper and Night Shift), tell me in plain words what works and what you were unsure about, and wait for my OK. Never deploy to production, change DNS, invite real users or import real data without my explicit approval.
7. **Quality gates.** Before every hand-off: tests pass, type check passes, `npm run design:lint` passes, and every new screen passes the design QA checklist in DESIGN-SYSTEM section 13.

## How to start

1. Read the docs and reference screens.
2. Reply with:
   - a short plan for Stage 0 and Stage 1 (plain language, under 15 lines);
   - anything in the docs that looks contradictory or unclear to you, as numbered questions;
   - the exact accounts and keys you will need from me for Stage 0, with step-by-step instructions for creating them.
3. Wait for my answers, then build Stage 0 and show me the style guide page next to the reference screenshots.

Keep `CLAUDE.md`'s stage table and `docs/DECISIONS.md` up to date as we go.
