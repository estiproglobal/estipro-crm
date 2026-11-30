# Brand assets

All brand files are in the founder's brand folder:

`D:\Business\Estipro Global Files\Brand Assets\`

Most files used by the app are in its subfolder `brand assets\`. Copy the files you use into the app's `public/brand/` folder. Do not edit, recolor, redraw or re-export the logo artwork.

## Which file goes where

| Use in the CRM | File (inside `Brand Assets\`) | What it looks like |
|---|---|---|
| Sidebar logo, Paper theme | `brand assets\estipro-logo-primary.svg` | "EstiPro" in navy with an orange underline and "Global" below |
| Sidebar logo, Night Shift theme | `brand assets\estipro-logo-reverse.svg` | same lockup in cream with the orange underline |
| Collapsed sidebar (56 px), mobile bottom bar | `brand assets\EstiPro-Icon-Inverted-NoTile.svg` on Paper; the "EP" mark from `favicon.svg` on Night Shift | "EP" monogram with the orange underline |
| Browser tab icon | `favicon.svg` and `favicon.ico` (top level of `Brand Assets\`) | navy rounded tile, cream "EP", orange underline |
| iOS home screen icon | `apple-touch-icon.png` | |
| Sign-in page | `brand assets\estipro-logo-primary.svg` (Paper) or `estipro-logo-reverse.svg` (Night Shift) at 40 px tall | |
| Wallboard | `brand assets\estipro-logo-reverse.svg` | |
| Email digests (HTML email) | `brand assets\estipro-logo-header@2x.png`, shown at 180 px wide | PNG because many email clients block SVG |
| Social and link previews of the sign-in page | `brand assets\estipro-og.png` | |

Do not use in the CRM: `estipro-logo-amber.*` (all orange, for dark marketing backgrounds), the animated SVGs and MP4s, social post graphics, letterheads, profile pictures.

## Logo rules

- Logo height in the sidebar: 24 px. Clear space around it at least the height of the orange underline times two.
- Next to the logo, a small "CRM" label: Archivo 10 px, weight 600, width 118%, letter-spacing 0.16em, `--ink-3`, separated by a 1 px `--rule-strong` line. See `design/reference/today.html`.
- Never stretch, rotate, outline or add effects to the logo. Never place the primary (navy) logo on the Night Shift background or the reverse logo on Paper.
- Logo colors are fixed: navy `#0A1F33`, orange `#FF8A1E`, cream `#F4EDE2`.

## Name in text

Write "Estipro Global" (lowercase p) in all interface text, page titles, email subjects, alt text and documentation. The legal name is "Estipro Global, LLC". The capital P appears only inside the logo artwork. The product name in the interface is "Estipro CRM".
