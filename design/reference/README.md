# Design reference

Three static screens that define the look of Estipro CRM. They are a reference, not code to ship. Rebuild the look in the app with the tokens and components in `docs/DESIGN-SYSTEM.md`.

| File | Screen | Default theme |
|---|---|---|
| `today.html` | BDE home: calling hours strip, shift strip, queue, right rail | Night Shift |
| `company.html` | Company record: title block, dimension line, people, discovery, composer, timeline with a redline, deals, cadence | Paper |
| `command.html` | Manager command center: KPI strip, live floor, needs attention, closest to close, pipeline movement, loss reasons, funnel by BDE | Paper |

Open any file in a browser. To see the other theme, open the browser console and run:

```js
document.documentElement.dataset.theme = 'night'   // or 'paper'
```

Screenshots of every screen in both themes are in `screenshots/` (1440 px wide, plus Today at 1280 px).

- `css/drawing-set.css`: the token values (both themes) and component styles. Treat the values as the source of truth; the class names are only for the reference.
- `assets/fonts/`: Archivo (variable), IBM Plex Sans, IBM Plex Mono, latin subsets.
- `assets/brand/`: copies of the logo files used by the reference.

The data shown (companies, people, numbers) is fictional, except the BDE names. The numbers are internally consistent (for example, the waterfall adds up and the commission estimates follow the rule), so use them as test fixtures if useful.

Known gaps the app must handle better than the reference:
- At 1280 px the Today queue truncates text; the app moves the right rail under the queue below 1360 px.
- Hover states, focus rings, dialogs, menus, empty and loading states are not drawn here. Build them from DESIGN-SYSTEM section 5.
