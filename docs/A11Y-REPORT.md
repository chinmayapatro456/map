# Accessibility report — Phase 7

Target: **WCAG 2.2 level AA** across the three themes (`light`, `atlas`, `dark`), on a
desktop keyboard and on a 380 px phone held in one hand.

This report separates what was **measured** from what was **changed on inspection** from
what still **needs a device in your hand**. Nothing in the third column is claimed as done.

## 1. Contrast, measured

Ratios computed with the WCAG 2.x relative-luminance formula from the actual token values in
`assets/css/style.css` and `assets/css/mobile.css`. AA needs 4.5:1 for body text and 3:1 for
large text and UI boundaries.

| Theme | Pair | Ratio | AA normal (4.5) | AA large (3.0) |
|---|---|---|---|---|
| light | ink on panel | 16.40:1 | pass | pass |
| light | muted on panel | 5.43:1 | pass | pass |
| light | accent link on panel | 5.47:1 | pass | pass |
| light | white on accent button | 5.47:1 | pass | pass |
| atlas | ink on panel | 14.92:1 | pass | pass |
| atlas | muted on panel (**was 4.93:1**) | 6.26:1 | pass | pass |
| atlas | muted on page background (**was 4.14:1**) | 5.26:1 | pass | pass |
| atlas | accent link on panel | 5.11:1 | pass | pass |
| atlas | white on accent button | 5.41:1 | pass | pass |
| dark | ink on panel | 14.89:1 | pass | pass |
| dark | muted on panel | 7.00:1 | pass | pass |
| dark | accent link on panel | 9.67:1 | pass | pass |
| dark | panel ink on accent button | 10.46:1 | pass | pass |

**One real failure found and fixed.** The atlas theme's `--muted` (`#7b6a52`) measured
4.14:1 on the page background and 4.93:1 on a panel. It carries the group headings, the layer
notes, the tags and the build stamp — small text, so 4.5:1 applies. `mobile.css` now sets
`--muted: #6b5a44` for the atlas theme, which measures 5.26:1 and 6.26:1: the same sepia
family, one step darker. Light and dark already passed and were left alone.

Not measured here, because it needs a browser: the basemap's own labels and the MapLibre
attribution control. The attribution gets an explicit background in dark mode
(`html[data-theme="dark"] .maplibregl-ctrl-attrib`), but its real ratio depends on the tile
behind it.

## 2. What changed, and why

| WCAG area | Problem found | What Phase 7 does |
|---|---|---|
| **2.4.1 Bypass blocks** | The header, five nav tabs and six icon buttons came before the map in tab order. | A skip link is the first focusable element; it moves focus to the map. |
| **2.1.1 Keyboard** | The map was a dead rectangle for a keyboard user: the only way to reach a state was search or a mouse click. | `#map` is a tab stop (`role="application"`); arrow keys move to the nearest state in that direction (centroid geometry, sideways drift penalised), Enter re-opens it, Home resets. MapLibre's own keyboard panning is turned off (`keyboard: false`) so it does not fight the arrows. |
| **1.1.1 / 1.3.1 Non-text content, info and relationships** | The whole atlas was only available as a picture. | A **table view** (options menu → *Table view*) renders all 36 states as a real `<table>` with `<caption>`, `<th scope>`, capital, zone, districts and area. Activating a name opens it on the map. The table is a `role="dialog"` with focus moved to its close button. |
| **4.1.3 Status messages** | Opening a state, switching language or going offline changed the screen silently. | A polite live region (`#a11y-live`) announces the selected state with its capital and district count, language changes, the colour-blind switch, and online/offline. |
| **2.5.5 / 2.5.8 Target size** | Phone controls were 28–30 px: the map controls, the icon buttons and the checkbox boxes. | At `pointer: coarse` every control gets `min-height: 44px`; map controls become 44×44; a checkbox row is a 44 px tap target, not a 20 px box. |
| **1.4.1 Use of colour** | Choropleths were colour-only, and the ramps are not colour-blind safe. | Options menu → *Colour-blind-safe shading* swaps the ramp for a viridis-derived one (monotonic in lightness, so it survives deuteranopia, protanopia and greyscale). The table view is the non-visual alternative. |
| **1.4.13 Hover content** | Parks, wetlands and rivers revealed their names **on hover only** — impossible on a touch screen. | A tap on those layers opens the same popup, anchored where the finger landed, with a close button. |
| **2.4.7 Focus visible** | Focus rings depended on the browser default and disappeared against the parchment panels. | A single `:focus-visible` rule draws a 3 px accent ring with offset on every interactive element, plus an inset ring on the map canvas. |
| **2.3.3 Animation from interactions** | Panel transitions and camera moves ignored the OS setting. | `prefers-reduced-motion: reduce` collapses every animation and transition to 0.001 ms. |
| **1.4.3 in forced-colors mode** | Windows High Contrast threw away the panel borders and left panels floating. | `forced-colors: active` restores `CanvasText` borders and keeps the active tab on `Highlight`. |
| **3.2.4 / phone navigation** | **`#modes` was `display: none` under 700 px**, so the World atlas was unreachable on a phone without typing a URL. | The mode tabs stay, horizontally scrollable, at 44 px tall. This was a genuine dead end, not a styling preference. |
| **3.1.2 Language of parts** | No way to read the interface in Hindi, for an exam population that mostly does not. | `assets/js/i18n.js`: a string table for 95 interface strings plus Hindi names for all 36 states/UTs, keyed on `st_code`. Map labels are rebuilt as a MapLibre `match` expression, so the boundary data never carries a second name field. Devanagari gets its own font (DM Sans has no Devanagari glyphs). |

## 3. Mobile and offline

- **Bottom sheets.** Under 700 px the layer, world and study panels are bottom sheets with a
  grab handle, `max-height: min(76vh, 640px)` and their own scroll, instead of floating
  panels over the middle of the map. Collapsed, they return to a pill in the corner.
- **Safe areas.** The header, the notes bar, the sheets and the update bar all respect
  `env(safe-area-inset-*)`, so nothing sits under a notch or a home indicator.
- **Installable.** `manifest.webmanifest` (standalone display, four icons including a
  maskable one, three shortcuts to World / Ecology / Physical) plus `sw.js`.
- **Offline.** The service worker precaches the app shell (31 files) and the India data
  (~400 KB: boundaries, notes, indicators, capitals, district index, search index). Cached on
  first use: every thematic layer, so a layer you opened once is there next time.
  **Deliberately not cached: basemap tiles and the DEM hillshade.** OpenFreeMap's tile policy
  is not a licence to hoard tiles, and the AWS terrain tiles are large. The offline view is
  therefore the atlas's own layers over a plain background — the same trade a paper atlas
  makes. `offline.html` says exactly that, and lists what still works.
- **Update path.** When a new worker is waiting, `#update-bar` offers a reload rather than
  swapping the cache under a running page.

## 4. What is verified, and how

| Check | How | Result |
|---|---|---|
| Every `data-i18n` key exists in English and Hindi | jsdom: parse `index.html`, compare against `STRINGS` | 69 elements, 69 distinct keys, 0 missing; 95 keys in each table |
| Switching to Hindi and back restores the English and keeps the markup | jsdom: `initI18n()`, `applyLang('hi')`, `applyLang('en')` | `Explore → अन्वेषण → Explore`; all 13 layer checkboxes still present |
| Every `getElementById` in the new modules has a matching id in the page | static scan of the four modules | 0 missing |
| Every file the service worker precaches exists | static scan of `sw.js` | 31 of 31 |
| Manifest icons and shortcuts resolve | static scan of the manifest | 4 icons, 3 shortcuts |
| Hindi names cover every state, and no extra | compare `STATE_NAMES.hi` against `data/india-states.geojson` | 36 of 36, no orphans |
| Contrast in all three themes | WCAG relative-luminance formula on the actual tokens | table in §1; one failure found and fixed |
| Keyboard path through the page | by inspection against the tab order in `index.html` | skip link → header → search → tools → layers → map → HUD |
| Lighthouse (accessibility ≥ 0.9 is a **hard gate**) | GitHub Actions, `.github/workflows/lighthouse.yml` | runs on every PR that touches the page or the assets |

The Playwright suite from Phase 8 runs the page at 1440×900 and at a Pixel 7 viewport on
every PR. Phase 7's own changes were checked with jsdom and static analysis in this sandbox;
Chromium cannot start here, so the browser-level checks are the CI ones.

## 5. Still open

These are known gaps, not oversights:

1. **Fill patterns.** The colour-blind mode changes the ramp but does not add hatching. A
   second `fill-pattern` layer driven by the shade value would be the complete answer; the
   ramp plus the table view covers the requirement, so it was not worth the risk of a second
   fill layer over the states.
2. **Content in Hindi.** Notes, exam pointers and the user guide are English. Translating
   them is content work and belongs to Phase 2, which owns the notes; a machine translation
   of exam material is worse than none.
3. **Practice ↔ Explore switch.** The roadmap pairs this with Phase 1's quiz engine. There is
   nothing to switch to until the quiz exists.
4. **Real-device matrix.** Not done here — no physical device, and Chromium will not start in
   this environment. The rows to run through before calling Phase 7 finished:

   | Device | What to check |
   |---|---|
   | Android Chrome, 360–420 px | bottom sheets drag and scroll; 44 px targets; tap a park for its popup; arrow keys not needed; install prompt |
   | iOS Safari 17+, iPhone SE | safe-area insets on the notes bar; sheet does not jump when the address bar collapses; `apple-touch-icon` on the home screen |
   | Low-end Android (2–4 GB RAM) | first load time; the 1.7 MB highway layer on a slow connection |
   | Desktop, keyboard only | skip link, tab order, arrow-key state walk, table view, Escape from every panel |
   | Screen reader (NVDA + Firefox, VoiceOver + Safari) | live-region announcements; the table view reads as a table |
   | Windows High Contrast, 200 % zoom | panel borders, no clipped text |
5. **Lighthouse scores.** The accessibility gate is set at 0.9; the actual number for this
   build has not been measured in this environment. The workflow uploads the report on every
   PR — read the number there before tightening `.lighthouserc.json`.
