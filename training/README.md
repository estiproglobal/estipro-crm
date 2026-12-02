# BDE training manual

`Estipro CRM BDE Training Manual.pptx`: 57 slides in 7 parts, with trainer notes under every slide. Every screen comes from the local demo (`Open CRM in browser.cmd`), so all companies and people in it are made up. The sign-in screen is the live page at crm.estiproglobal.com.

Version 1 was made on 1 Dec 2026 for the Stage 6C pilot. Version 2 (3 Dec 2026, Stage 6D) adds Dialer mode (two new slides), renames Focus mode to Follow-up mode (key U), drops the Email link tab from sign-in, and retakes every screenshot. Update it when a release changes what BDEs see (email sending, BCC logging, MightyCall, the notes helper).

## How to rebuild it

The scripts in `source/` need `pptxgenjs` and `sharp` (installed next to them, or in a folder named by `NODE_PATH`), the demo running on port 4186, Microsoft Edge, and PowerPoint for the check.

1. `node source/shots.mjs "<project folder>" <shots folder>`: takes fresh screenshots from the demo.
2. `node source/build.js out.pptx` with `PPTX_SKILL` and `CRM_ROOT` set: builds the deck. It reads screenshots from `source/shots` and writes crops to `source/img`, or from the folders named by `DECK_SHOTS` and `DECK_IMG`. Keep those folders outside the project so they are never committed.
3. `powershell -File source/render.ps1 -Deck out.pptx -OutDir render`: exports every slide as an image through PowerPoint, to check nothing overlaps or runs off.
