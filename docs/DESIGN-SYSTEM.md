# Design system: "Clean" (decision 41)

The CRM looks like a clean, modern sales tool in the HubSpot style: white pages, a navy sidebar, rounded cards, soft status pills. It is calm and easy to scan for a 9-hour shift. Brand navy and amber are the accents. This replaces the earlier "Drawing Set" design (decisions 5, 6 and 39 are superseded where they conflict).

**Reference screens:** `design/reference-v3/` (record, Pipeline, Today), built from the page sources in `design/reference-v2/src/` with `css/clean.css` on top. Screenshots: `design/qa/design-v3/`. The token values below are the source of truth. Do not ship the reference files.

## 1. The ideas

1. **White and calm, cream where you work.** White pages, light grey lanes and headers, thin borders. On each page the one working surface sits on brand cream so it stands out: the call log, the Dialer capture card, the reason banner in Follow-up mode, the next follow-up on a company, the row you are on in Today (decision 77). Boxes to type in stay white. No texture.
2. **Cards hold things.** Related information sits in a rounded card with a 1 px border and a soft lift.
3. **Color has a job, and one code everywhere (decision 78).** Blue: a lead being worked (new lead to awaiting project), plus selection, links and focus. Orange: a job with money on the table (plans received, price sent), and "needs you now". Green: won, delivered, paid. Red: late and overdue. Stage dots, stage pills, Pipeline lanes, Today's group bands, the stage line and job cards on a company, and timeline edges all follow it (`src/app/option-b.css`). Everything else is navy and grey.
4. **Stages are always visible.** Every company and job shows its stage, and the next stage is one click or one key away.
5. **Fast first.** Keyboard everything. Nothing decorative gets in the way of logging a call.

## 2. Color tokens

One light theme. Colors live only in `src/app/tokens.css` as CSS variables, so a dark theme can return later without touching components.

| Token | Value | Use |
|---|---|---|
| `--paper` | `#FFFFFF` | page background |
| `--paper-2` | `#F6F8FB` | table headers, board lanes, recessed areas |
| `--sheet` | `#FFFFFF` | cards, inputs, popovers |
| `--wash` | `#F3F6FA` | hover |
| `--cream` | `#F4EDE2` | brand cream: header strip of a working surface |
| `--cream-soft` | `#FAF6EF` | body of a working surface |
| `--cream-rule` | `#E5D9C5` | borders on cream |
| `--rule` | `#E6EAF0` | borders and hairlines |
| `--rule-strong` | `#D5DCE5` | input and button borders |
| `--ink` | `#13253A` | primary text |
| `--ink-2` | `#42526A` | secondary text |
| `--ink-3` | `#5B6B80` | labels, muted |
| `--ink-4` | `#9AA6B6` | placeholder, disabled |
| `--navy` | `#0A1F33` | sidebar, primary buttons, done stages (brand navy) |
| `--navy-2` | `#13304D` | primary button hover |
| `--blue` | `#1F6FD1` | selection, links, focus ring, active tab |
| `--blue-tint` | `#EAF2FD` | selected row, selected option |
| `--redline` | `#FF8A1E` | amber fills: needs you now, next stage button, active nav marker, badges (brand orange) |
| `--redline-ink` | `#9E4A00` | amber used as text |
| `--redline-tint` | `#FFF3E6` | manager comment background |
| `--overdue` | `#B3261E` | overdue and lost text |
| `--overdue-tint` | `#FDECEA` | |
| `--ledger` | `#17704A` | won, paid |
| `--ledger-tint` | `#E7F6EE` | |
| `--track` | `#EDF1F6` | empty meter, chart track |
| `--open-hours` | `#C9D6E6` | business-hours band on the calling-hours chart |

Rules:
- Only these colors. No purple, teal or pink; no gradients; no glass or blur.
- Amber only for what needs the user now. If a screen shows more than about six amber things, something is wrong.
- Text on amber is navy, never white (contrast).
- Logo colors (navy `#0A1F33`, orange `#FF8A1E`, cream `#F4EDE2`) stay exactly as in the logo files. The sidebar uses the reverse logo on navy.

## 3. Type

| Role | Font | Size / line | Weight |
|---|---|---|---|
| Page title | Barlow | 22 / 28 | 600 |
| Record title | Barlow | 26 / 32 | 600 |
| Big numbers | Barlow | 26 / 32 | 700, tabular |
| Section heading | Barlow | 16 / 22 | 700 |
| Body, UI | Barlow | 14 / 21 | 400, 500, 600 |
| Secondary | Barlow | 12.5 / 17 | 400 |
| Labels | Barlow | 11 / 14 | 600, uppercase, letter-spacing 0.04em, `--ink-3` |
| Reference codes (EP-0157), keyboard keys | JetBrains Mono | 11 / 16 | 400, 500 |

- Load with `next/font` (self-hosted, no layout shift). The website keeps its own fonts; the logo is unchanged.
- Never use Inter, Roboto, Arial, Helvetica or `system-ui` as a visible font.
- Numbers that can be compared use `font-variant-numeric: tabular-nums` and right alignment.
- Sentence case everywhere except labels. No italics.
- Money: `$1,440.00` in tables and ledgers; `$1,440` in big numbers. PKR: `PKR 20,000`.

## 4. Spacing, radius, elevation

- 4 px base grid. Sidebar 228 px, navy. Top bar 60 px, white. Page padding 24 px top, 32 px sides.
- Radius: 8 px cards and lanes; 6 px buttons, inputs and menus; 4 px keys and reference boxes; pills fully rounded; initials are circles.
- Elevation: cards use one soft lift, `0 1px 2px rgba(16,32,51,.06), 0 1px 1px rgba(16,32,51,.04)`. Popovers and menus: `0 8px 24px rgba(10,31,51,.12)`. Nothing heavier.
- Rows: 52 px queue rows (two lines), 40 px table rows.
- Record pages use three columns (276 px, flexible, 312 px); the left column can be hidden.

## 5. Components

Build from Radix UI primitives (unstyled) or plain elements, styled with the tokens. Do not install a component kit's default theme.

- **Buttons:** 34 px (28 px small), 6 px radius, weight 600. Primary: navy fill, white text, one per view. Line: white with `--rule-strong` border. The next-stage button: amber fill, navy text. Keyboard hint inside as a key.
- **Inputs and selects:** 32 px, 6 px radius, `--rule-strong` border, white. Focus: 2 px `--blue` outline. No native browser selects or date pickers: dates accept typed values ("thu", "+3", "mon 9pm") and offer a short list.
- **Options and outcome chips:** 28 px, 6 px radius. Selected: blue border, `--blue-tint` fill.
- **Status pills:** fully rounded, 22 px, soft tinted fill: paid (green), overdue (red), now (amber), plain (grey).
- **Stage dots:** 8 px circles before the stage name. The fill grows with the stage: New lead dashed ring; Samples sent ring; Project asked half; Awaiting project ring with a dot; Plans received solid grey; Price sent solid navy; Won green ring; Delivered green ring with a dot; Paid solid green; Lost solid light grey.
- **Stage ladder (signature):** a card holding a 2 px track with round stops for all nine stages, grouped "Next job, on the company" and "The job, on the deal". Done stops solid navy, the current stop a navy ring, the next stop an amber button ("Mark awaiting", `M`), future stops grey rings on a dashed track. Day counts sit above the track.
- **Cards:** white, 1 px `--rule` border, 8 px radius, soft lift. The summary card on a record and the KPI band on Today are one card split into ruled cells; a cell that needs attention gets a 3 px amber top edge.
- **Tables:** grey header row (`--paper-2`) with uppercase labels, hairlines between rows, hover `--wash`, numbers right aligned. Totals under a 2 px rule.
- **Board (Pipeline jobs):** grey lanes with a header (name, count, value, weighted value), white cards inside. The focused card gets a 3 px blue left edge.
- **Composer:** a card with underline tabs (blue, 3 px), then "What happened" (outcomes, notes) and "What next" (stage row, next step on one line, purpose), then actions.
- **Timeline:** round icon dots, day labels on a hairline, system events quieter.
- **Manager comment:** 2 px amber left edge, `--redline-tint` background.
- **Initials:** circles, 26 px (20 px small), navy text on light blue; amber in the sidebar for the signed-in user.
- **Empty states:** one plain sentence and one action. No illustrations.
- **Loading:** skeleton lines in `--wash`. No spinners in content areas.
- **Toasts:** bottom left, navy, one line, Undo where possible.
- **Dialogs:** white card, 8 px radius, popover shadow, title 18 px, actions bottom right. Stage dialogs list only the missing fields and show warnings in amber.

## 6. Icons

Phosphor Icons, Light weight, 16 px (14 px small), `currentColor`. Icons only for navigation, channels (phone, envelope, chat) and inline actions. No emoji. AI actions are labeled in words ("Structure my notes"), never with a sparkle icon.

## 7. Charts

Hand-built SVG. Navy and grey for data, green for won and paid, red for losses, amber to highlight one thing, blue for a selection. Light gridlines, labels in `--ink-3`, values written on the bars. No pie or donut charts, no 3D, no gradients.

## 8. Motion

120 ms for hover and press, 160 ms for panels and dialogs, ease-out. A logged follow-up collapses out of the queue and counters tick. Respect `prefers-reduced-motion`.

## 9. Responsive

1440 px is the reference; 1280 px must work with no horizontal scroll. Below 1360 px, Today's right rail and the record's right column move under the main column. 1024 px: sidebar collapses to icons. Phone (390 px): single column with a bottom bar; Today and the record must be usable.

## 10. Copy in the interface

Plain, short, sentence case, Grade 5 to 6. "Log and schedule", not "Submit". "Owned by Mouzam. Ask for it.", not "Access denied". No em dashes or en dashes anywhere; ranges use "to". "Estipro Global" with a lowercase p. Dates: `Tue 24 Nov`, next steps as "Today", "Tomorrow", "Thu". Times: `9:14 PM PKT` with the client's time second (`11:14 AM ET`).

## 11. Banned

1. Inter, Roboto, Arial, Helvetica or `system-ui` visible anywhere.
2. The stock shadcn/ui look: do not run the shadcn CLI or copy its theme (`ring-offset-background`, `bg-muted`).
3. Gradients, glass, blur, glows, neon.
4. Purple, indigo, violet, teal or pink. Hex colors outside `tokens.css`.
5. Emoji, sparkle or magic-wand icons.
6. Heavy shadows (anything beyond the two in section 4), radius above 8 px on cards.
7. Centered hero layouts, welcome banners or illustrations inside the app.
8. Stock photos of people.
9. Lorem ipsum, fake "AI insights" cards, confetti.
10. Em dashes or en dashes in any text. "EstiPro" with a capital P in text.

## 12. Design QA (every screen, every stage)

1. Screenshot at 1440 px and 1280 px (Playwright, saved under `design/qa/<stage>/`) and compare with the closest reference screen.
2. Run `npm run design:lint`, which must pass. It checks `src/` for the banned fonts and class patterns, gradients and blur, hex colors outside `tokens.css`, em and en dashes, and "EstiPro" in UI text.
3. Check the empty, loading and error state of every list.
4. Tab through the screen: every action reachable, focus always visible.
5. Contrast check (AA) for text tokens.
6. Count amber elements (section 2). Remove any that are decoration.
