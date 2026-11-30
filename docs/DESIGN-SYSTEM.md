# Design system: "Drawing Set"

The CRM must look like it was made by a firm that produces construction drawing sets: precise, calm, ruled, with one redline color. It matches the website's "drawing set" restyle. It must feel like real, expensive software, not a template.

**Look at the reference before writing any UI:** `design/reference/` has three static screens (Today, Company record, Command center) in both themes, with screenshots in `design/reference/screenshots/`. The CSS values in `design/reference/css/drawing-set.css` are the source of truth for tokens. Rebuild them as design tokens in the app. Do not ship the reference files.

## 1. The ideas

1. **Lines, not boxes.** Structure comes from hairline rules and ruled cells, like a drawing sheet. No floating rounded cards with drop shadows.
2. **Paper and ink.** Warm off-white paper and navy ink by day; deep blueprint navy and cream ink by night. Never grey on grey.
3. **One redline.** Orange marks only what needs you now. It is never decoration.
4. **Numbers are set like a ledger.** Tabular figures, right aligned, double rule under totals.
5. **Dense and calm.** A professional tool used for 9 hours a night. Small, sharp type; generous alignment; nothing shouting.

## 2. Themes and color tokens

Two themes, same tokens. Switch with `data-theme` on `<html>`. BDEs default to **Night Shift**; managers and admin default to **Paper**.

| Token | Paper | Night Shift | Use |
|---|---|---|---|
| `--paper` | `#FBF9F4` | `#0B1B2B` | app background |
| `--paper-2` | `#F5F0E6` | `#071420` | sidebar, recessed areas |
| `--sheet` | `#FFFEFB` | `#0F2336` | raised: title blocks, composer, popovers, inputs |
| `--wash` | `#F1EBDF` | `#13293F` | hover, selected row |
| `--rule` | `#E8E1D3` | `#1A3047` | hairlines between rows and cells |
| `--rule-strong` | `#D5CAB5` | `#26425E` | section rules, outer borders, input borders |
| `--ink` | `#0A1F33` | `#F2EBDD` | primary text |
| `--ink-2` | `#3A4859` | `#C9C6BD` | secondary text |
| `--ink-3` | `#5F6A78` | `#8D99A6` | labels, muted |
| `--ink-4` | `#A0A6AD` | `#5B6978` | placeholder, disabled, closed |
| `--redline` | `#FF8A1E` | `#FF9A3C` | orange fills and marks only (logo orange) |
| `--redline-ink` | `#A65100` | `#FFA552` | orange used as text |
| `--redline-tint` | `#FFF1E3` | `rgba(255,154,60,.10)` | redline comment background |
| `--overdue` | `#B42318` | `#FF8473` | overdue text and marks |
| `--overdue-tint` | `#FBEBE8` | `rgba(255,132,115,.10)` | |
| `--ledger` | `#2E6A4E` | `#7CC6A1` | won, paid |
| `--ledger-tint` | `#E7F0EA` | `rgba(124,198,161,.10)` | |
| `--btn-bg` / `--btn-ink` | `#0A1F33` / `#FBF9F4` | `#F2EBDD` / `#0A1F33` | primary button |
| `--track` | `#EFE9DE` | `#12273C` | empty meter, chart track |
| `--open-hours` | `#CFC1A6` | `#31577D` | business-hours band on the time strip |

Rules:
- Only these colors. No other hues (no blue, purple, teal, pink), no gradients, no transparency effects except the tints above.
- Orange appears only for: due now or today, the "now" line, the current milestone, the chosen next-step option, the active nav marker, the top rule on the one KPI cell that needs attention, redline comments, and focus rings. If a screen shows more than about six orange elements, something is wrong.
- Red is only for overdue and losses. Green is only for won and paid.
- Brand logo colors (navy `#0A1F33`, orange `#FF8A1E`, cream `#F4EDE2`) stay exactly as in the logo files.

## 3. Type

| Role | Font | Size / line | Weight | Notes |
|---|---|---|---|---|
| Page title | Barlow Semi Condensed | 21 / 28 | 600 | tracking -0.005em |
| Record title | Barlow Semi Condensed | 26 / 32 | 600 | tracking -0.02em |
| Big numbers (KPI cells) | Barlow Semi Condensed | 26 / 32 | 600 | tabular |
| Section heading | Barlow Semi Condensed | 14 / 20 | 600 | sits on a 1 px `--rule-strong` line |
| Body, UI | Barlow | 14 / 20 | 400, 500, 600 | base size |
| Secondary | Barlow | 12 / 16 | 400 | |
| Labels | Barlow | 10.5 / 14 | 500 | uppercase, letter-spacing 0.075em, `--ink-3` |
| Data: refs, phone, email, times, money in tables | JetBrains Mono | 12 / 18 | 400, 500 | tabular |

- Fonts (decision 39): Barlow Semi Condensed (titles, big numbers), Barlow (text), JetBrains Mono (data). Load with `next/font` (self-hosted, no layout shift). The website keeps Archivo and IBM Plex; the logo is unchanged.
- Never use Inter, Roboto, Arial, Helvetica or `system-ui` as a visible font.
- Sentence case everywhere except labels. No italics in the UI.
- All numbers that can be compared use `font-variant-numeric: tabular-nums` and right alignment.
- Money: `$1,440.00` in tables and ledgers; `$1,440` allowed in big KPI numbers. PKR: `PKR 20,000`.

## 4. Spacing and layout

- 4 px base grid. Common steps: 4, 8, 12, 14, 16, 20, 24, 28, 32.
- Sidebar 228 px. Top bar 56 px. Page padding 20 px top, 28 px sides.
- Corner radius: 3 px for buttons and inputs, 2 px for tags and keys, 0 for panels and tables. **Never more than 4 px.**
- Shadows: none on panels. Popovers and menus may use one shadow: `0 8px 24px rgba(10,31,51,.12)` (Paper) or a 1 px `--rule-strong` border only (Night Shift).
- Rows: 52 px queue rows (two lines), 40 px table rows, 36 px in compact tables. Density setting switches to comfortable (+6 px).
- Max content width: none for tables; record pages use three columns (276 px, flexible, 312 px).

## 5. Components

Build every component from Radix UI primitives (unstyled) or plain elements, styled with the tokens. Do not install a component kit's default theme.

- **Buttons:** 32 px tall (26 px small). Primary: `--btn-bg` fill. Line: `--sheet` fill with `--rule-strong` border. Ghost: text only. Keyboard hint inside the button as a `.kbd` key. One primary button per view.
- **Inputs:** 32 px, 1 px `--rule-strong` border, 3 px radius, `--sheet` fill. Focus: 2 px `--redline` outline with 2 px offset. Labels above in the label style.
- **Select / filter chip:** "Label **Value** ▾" in one 32 px control.
- **Keys (`.kbd`):** JetBrains Mono 10.5 px, 1 px border, 2 px radius.
- **Legend squares (stage and temperature markers):** 7 px squares, like a drawing legend, always followed by text.
  - The square fills as the stage advances (decision 39, see `design/reference-v2/index.html`). New lead: dashed outline. Samples sent: outline. Project asked: half filled. Awaiting project: framed square. Plans received: solid `--ink-3`. Price sent: solid ink. Won: green outline. Delivered: green framed. Paid: solid green. Lost: solid `--ink-4`.
  - Hot: solid orange. Warm: orange outline. Cold: grey outline.
- **Tags:** 20 px tall, 2 px radius, tinted background: overdue (red), now (orange), paid (green), plain (outline).
- **Initials:** 26 px (20 px small) squares with 3 px radius, Barlow Semi Condensed 600. Never circles, never photos.
- **Section heading:** Barlow Semi Condensed heading, a mono count beside it, actions on the right, a 1 px strong rule under it.
- **Title block:** a grid of ruled cells (1 px rules), each with a label and a value. Used for the KPI strip and the record header. One cell may carry a 2 px orange top rule when it needs attention.
- **Tables:** uppercase labels, 1 px strong rule under the header, hairlines between rows, no zebra stripes, no vertical lines, right-aligned numbers in mono, hover `--wash`, selected row with a 2 px orange bar on the left. Totals row with a double rule (`3px double`).
- **Ledger:** two-column money list with a double rule above the total.
- **Meter:** 3 or 4 px flat bar on `--track`, no rounded ends, optional 1 px tick marks for thresholds or pace.
- **Composer:** ruled panel with tabs (underline style, 2 px ink underline), numbered outcome options, notes box, a dashed rule, then the next-step row, then actions.
- **Timeline:** day labels on a hairline; 26 px square icon boxes; system events quieter (no box, `--ink-4`).
- **Redline comment:** 2 px orange left rule, `--redline-tint` background, the label REDLINE in Barlow Semi Condensed 10 px tracking 0.12em, author initials and time.
- **Empty states:** one plain sentence and one action. No illustrations.
- **Loading:** skeleton lines in `--wash` that match the final layout. No spinners in content areas.
- **Toasts:** bottom left, `--btn-bg` fill, one line, Undo where possible.
- **Dialogs:** `--sheet` fill, 1 px `--rule-strong` border, 0 radius, title in Barlow Semi Condensed 16 px, actions bottom right.

## 6. Signature elements (these make it ours)

1. **US calling hours strip** on Today: four zone rows on a shift-length axis with business-hour bands and an orange "now" line with a NOW label.
2. **Title-block headers** for KPI strips and record headers.
3. **Dimension line** for deal progress: a 1 px line with tick marks at each milestone, dates under the ticks, day counts above the line between ticks, the current tick in orange and taller, future segments dashed.
4. **Legend squares** instead of colored pills and dots.
5. **Ledger money** with double rules under totals.
6. **Redlines** for manager comments.
7. **Sheet-number refs** (`EP-0142`, `D-0311`) in mono in a thin ruled box.

## 7. Icons

Phosphor Icons, **Light** weight, 16 px (14 px small), `currentColor`. Use icons only for navigation, channels (phone, envelope, chat), and inline actions. Never put an icon inside a colored circle or square. No emoji anywhere. AI actions are labeled in words ("Structure my notes", "Draft follow-up"), never with a sparkle icon.

## 8. Charts

Hand-built SVG (d3-scale and d3-shape are fine). No chart library default styles.
- Series colors: `--ink` and `--ink-2` for data, `--ledger` for won or paid, `--overdue` for losses, `--redline` only to highlight one thing.
- 1 px gridlines in `--rule`; axis labels in Plex Mono 10.5 px `--ink-3`; value labels directly on bars. Legends only when direct labels are impossible.
- Flat bars, no rounded corners, no gradients, no shadows, no 3D, no pie or donut charts.
- Waterfall for pipeline movement; ranked horizontal bars for reasons; heatmap for call timing (`--track` to `--ink` steps); small meters in table cells for ratios.

## 9. Motion

- 120 ms for hover and press, 160 ms for panels and dialogs, ease-out. No bounce, no spring overshoot, no parallax.
- Logging a follow-up: the row collapses (160 ms) and the counters tick to the new value.
- Live updates (floor, notifications): new rows fade in with a brief `--wash` highlight.
- Respect `prefers-reduced-motion` (no movement, instant changes).

## 10. Responsive

- 1440 px is the reference. 1280 px must work with no horizontal scroll on main screens.
- Below 1360 px: Today's right rail moves under the queue; the record page's right column moves under the middle column.
- 1024 px: sidebar collapses to icons (56 px).
- Phone (390 px): single column; sidebar becomes a bottom bar with Today, Pipeline, Search, Inbox; Today, record, Command center and Live floor must be usable.

## 11. Copy in the interface

- Plain, short, sentence case. Grade 5 to 6. Write "Log and schedule", not "Submit". Write "Owned by Mouzam. Ask for it.", not "Access denied".
- No em dashes or en dashes anywhere, including empty states, tooltips, errors and placeholders. Ranges use "to": "5 PM to 2 AM".
- "Estipro Global" with a lowercase p in all text, titles and alt text. The logo files keep the capital P.
- Dates: `Tue 24 Nov`. Times: `9:14 PM`. Zones: `PKT`, `ET`, `CT`, `MT`, `MST` (Arizona), `PT`.

## 12. Banned (the anti "AI default" rule)

The founder asked for this explicitly. Any of these in the app fails review:

1. Inter, Roboto, Arial, Helvetica or `system-ui` visible anywhere.
2. The stock shadcn/ui look: do not run the shadcn CLI or copy its default theme. Class patterns like `rounded-xl`, `rounded-2xl`, `rounded-full` (except where truly circular, which this design never needs), `shadow-sm`/`shadow-md`/`shadow-lg` on cards, `ring-offset-background`, `bg-muted` pill tabs.
3. Any gradient (`linear-gradient`, `radial-gradient`, `bg-gradient-*`), glass or blur effects (`backdrop-blur`), glows, neon.
4. Purple, indigo, violet, teal, pink, or any blue accent. The palette in section 2 is the whole palette.
5. Emoji, sparkle or magic-wand icons, icons inside colored circles or rounded squares.
6. A row of three or more identical rounded KPI cards with an icon, a big number and a trend arrow. Use the title-block strip.
7. Pill-shaped status badges with colored dots. Use legend squares and text.
8. Centered hero layouts, marketing-style headers, welcome banners or illustrations inside the app.
9. Round avatars or stock photos of people.
10. Lorem ipsum, fake "AI insights" cards, confetti or celebration animations.
11. Em dashes or en dashes in any text.

## 13. Design QA (every screen, every stage)

Before showing a screen to the founder:

1. Screenshot it at 1440 px and 1280 px in both themes (Playwright, saved under `design/qa/<stage>/`).
2. Compare it side by side with the closest reference screenshot. Spacing, type sizes, rules and colors should match the reference language.
3. Run `npm run design:lint`, which must pass. It must check the source for: the banned font names, the banned class patterns in section 12, gradient and blur usage, hex colors that are not tokens, em dashes (U+2014) and en dashes (U+2013) in any `.ts`, `.tsx`, `.css`, `.md` or `.json` file under `src/`, and "EstiPro" written with a capital P in UI strings.
4. Check the empty, loading and error state of every list on the screen.
5. Tab through the screen: every action reachable, focus always visible.
6. Contrast check (AA) for text tokens in both themes.
7. Count orange elements (section 2). Remove any that are decoration.
