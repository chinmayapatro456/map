# Phase 7 — UX, accessibility, mobile and offline

What this phase adds, the decisions behind it, and what it deliberately leaves to another
phase. Read it with `docs/A11Y-REPORT.md`, which has the measured contrast table and the
device matrix that still needs a real phone.

## Run it

```bash
npm run serve        # http://127.0.0.1:4173/  (service workers need http, not file://)
npm run validate     # the Phase-8 gate still passes with the new files
npm test             # smoke tests, desktop + Pixel 7
```

To see the offline behaviour, load the page once, then switch the network off in devtools →
Network → *Offline* and reload. The atlas should still draw India with its notes; the basemap
will be blank, and `offline.html` explains why.

## Files added

```
manifest.webmanifest            standalone display, 4 icons, 3 shortcuts
sw.js                           app shell + India data cached; tiles never cached
offline.html                    what still works without a network
assets/css/mobile.css           bottom sheets, 44 px targets, a11y utilities, i18n fonts
assets/js/i18n.js               95 interface strings (en/hi) + Hindi names for 36 states
assets/js/a11y.js               skip link, live region, keyboard map, table view,
                                tap popups, colour-blind ramp, group folding
assets/js/pwa.js                service worker registration, install prompt, update bar
assets/icons/                   icon-192, icon-512, icon-maskable-512, apple-touch-icon, svg
docs/A11Y-REPORT.md             measured contrast, what changed, what is still open
```

## Shared-file edits (small, commented `PHASE-7`)

- `index.html` — manifest and theme-colour links, the Devanagari font, the mobile.css link,
  skip link, live region, table host, update bar, `tabindex` on the map, `data-i18n`
  attributes, and four new options-menu items (language, table view, colour-blind shading,
  install).
- `assets/js/app.js` — three imports, three `init*()` calls after the UI is wired,
  `keyboard: false` on the Map constructor, Hindi labels re-applied after a style reload, and
  one `closeMenu` hook.
- `assets/js/study-panel.js` — its own labels go through `t()`; the notes stay English.
- `assets/css/style.css` — untouched. Everything new lives in `mobile.css`, which loads
  after it, so a merge with another phase's work on the layout is a conflict in one small
  file rather than in the main stylesheet.

## Decisions worth knowing

**The service worker does not cache map tiles.** OpenFreeMap's usage policy is not a licence
to pre-fetch a country's worth of vector tiles, and the AWS DEM tiles are large. Offline, the
atlas draws its own layers — boundaries, rivers, parks, the lot — over a plain background.
That is what a paper atlas gives you, and it is honest about the limit instead of showing a
grey grid of missing tiles.

**Hindi is scoped to the interface and the state names.** The notes, exam pointers and the
guide stay English. They are exam content, Phase 2 owns them, and a machine translation of
material an aspirant will memorise is worse than English. The map's own labels are rebuilt as
a MapLibre `match` expression on `st_code`, so `data/india-states.geojson` never grows a
second name field and the Hindi names live in exactly one place.

**Arrow keys now own the map.** MapLibre's keyboard panning is switched off
(`keyboard: false`) so the arrows can walk from state to state instead. `+`, `−` and `0`
still zoom and reset, because `app.js` has handled those since Build 2.

**Group folding is CSS plus a little JS.** The layer panel has six groups and 20 rows; on a
phone that is a wall of checkboxes. `a11y.js` turns each group heading into a proper
`role="button"` with `aria-expanded`, and `mobile.css` hides the rows when the group is
folded. With JS off the panel simply stays fully open — the fold degrades to "no fold", not
to "no layers".

**`#modes` was hidden under 700 px.** That made the World atlas unreachable on a phone
without typing a URL. The tabs now stay, scrollable, at 44 px. This is the one genuine
navigation bug Phase 7 found.

## What is not here

- **Fill patterns for the colour-blind mode.** The ramp changes; hatching does not. A second
  `fill-pattern` layer driven by the shade value is the complete answer — see the report.
- **A Practice ↔ Explore switch.** Nothing to switch to until Phase 1's quiz exists.
- **Translated content.** See above.
- **Lighthouse numbers.** Accessibility ≥ 0.9 is a hard gate in
  `.github/workflows/lighthouse.yml`; the score for this build is measured there, not here.
- **A physical-device pass.** No device in this environment, and Chromium will not start
  here. The matrix to run is in `docs/A11Y-REPORT.md` §5.

## Contract with the other phases

- **Phase 8** owns `sw.js`'s place in validation and the smoke tests. The tests already run
  at a Pixel 7 viewport, so they exercise the bottom sheets; `tests/helpers.mjs` opens a
  collapsed drawer before touching a checkbox.
- **Phase 6** (printable outline maps, result cards) must bake the attribution into anything
  it exports — `LICENSES.md` says why. It should also reuse `#update-bar`'s pattern rather
  than inventing another toast.
- **Phase 2** can add Hindi notes later; `i18n.js` has the seam (`t()` for interface,
  `stateName()` for names, `data-i18n` for markup).
- **Phase 1** should mount its quiz UI inside a bottom sheet on small screens, using the
  `#layers` rules in `mobile.css` as the pattern.
