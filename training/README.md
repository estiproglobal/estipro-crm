# BDE training manual

`Estipro CRM BDE Training Manual.pptx`: 55 slides in 7 parts, with trainer notes under every slide. Every screen comes from the local demo (`Open CRM in browser.cmd`), so all companies and people in it are made up.

Made on 1 Dec 2026 for the Stage 6C pilot. Update it when a release changes what BDEs see (email sending, BCC logging, MightyCall, the notes helper).

## How to rebuild it

The scripts in `source/` need `pptxgenjs` and `sharp` installed next to them, the demo running on port 4186, Microsoft Edge, and PowerPoint for the check.

1. `node source/shots.mjs "<project folder>" source/shots`: takes fresh screenshots from the demo.
2. `node source/build.js out.pptx` with `PPTX_SKILL` and `CRM_ROOT` set: builds the deck from those screenshots.
3. `powershell -File source/render.ps1 -Deck out.pptx -OutDir render`: exports every slide as an image through PowerPoint, to check nothing overlaps or runs off.
