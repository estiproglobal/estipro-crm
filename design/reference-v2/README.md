# Mockups v2 (Stage 6A)

Static screens that show Plan v2 (decisions 30 to 38) before any code is written. Reference only: rebuild the look in the app with tokens and components, do not ship these files.

Open `index.html` in a browser. The switch at the bottom right changes the theme (Paper or Night Shift) and the fonts (current pairing or option B). Option B fonts load from Google Fonts, so they need an internet connection.

| File | Screen |
|---|---|
| `record.html` | Company record with the stage ladder and composer v2 (what happened, what next, stage row) |
| `pipeline.html` | Pipeline: lead stage table with a list, and the job board |
| `today.html` | Today v2: compact top band, stage and call goal on each row, "Waiting on plans" rail |
| `fonts.html` | Current fonts and option B side by side |

How it is made:

- Styles: `../reference/css/drawing-set.css` (unchanged tokens) plus `css/v2.css` (new pieces: ladder, composer zones, stage table, board, compact band, legend v2, font option B).
- Pages are written in `src/pages/` and assembled by `node design/reference-v2/build.mjs`, which inlines the icon sprite, sidebar and switcher.
- Screenshots: `node design/reference-v2/shots.mjs` saves 1440 px shots of every page, both themes and both font options, to `design/qa/stage-6a/`. It uses Microsoft Edge, or the browser in `CRM_BROWSER`.

Legend change to note: Plans received moves from the framed square to a solid grey square, because the framed square now means Awaiting project. The full v2 legend is on `index.html`.
