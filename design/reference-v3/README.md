# Mockups v3: the clean light restyle (decision 40)

The approved Stage 6A screens (`../reference-v2/`) restyled in a clean, light, HubSpot-style look: white pages, a navy sidebar with the reverse logo, rounded cards with a soft lift, round avatars, soft status pills and dots. Navy and amber come from the brand: amber marks what needs you now and the main stage action; blue marks selection, links and focus. One light theme only. Layouts and content are unchanged from v2.

| File | Screen |
|---|---|
| `record.html` | Company record with the stage ladder (now a progress track with round stops) |
| `pipeline.html` | Pipeline: lead stage table and the job board in grey lanes |
| `today.html` | Today v2 |
| `dialer.html` | Dialer mode (Stage 6D, approved 2 Dec, decision 63); screenshots `design/qa/design-v3/dialer-1440.png` and `dialer-480.png` |
| `today-dialer.html` | Today with the "Dialer leads to sort" block and without Start focus mode |
| `command.html` | Stage 7A (decision 91): the admin home. Number strip, This shift by BDE, Needs attention, Pipeline by BDE, Closest to close, Funnel by BDE |
| `settings.html` | Stage 7A: Settings with Users, the edit panel, the deactivation hand-over and Targets |
| `record-redline.html` | Stage 7A: a company page as the admin sees it, with a new redline, an open one and a resolved one. The page around the redlines is the older record mockup |

The three Stage 7A pages use the admin sidebar (`<!--@side command admin-->` in the page source) and all their numbers are made up.

How it is made: the same page sources as v2, plus `css/clean.css` on top. Rebuild with `node design/reference-v2/build.mjs --clean`; screenshots with `node design/reference-v2/shots.mjs --clean` (saved to `design/qa/design-v3/`).

Fonts: Barlow throughout (normal width for headings, which suits the cleaner look better than the condensed cut) with even-width digits for money and times. JetBrains Mono is kept only for reference codes like EP-0157 and keyboard keys.

Once Ali approves this look, DESIGN-SYSTEM.md (tokens, components, banned list) and `npm run design:lint` are rewritten to match, and the Stage 6B screens are built in it.
