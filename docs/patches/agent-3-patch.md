# Agent 3 patch — Practice, Quiz & Spaced-Repetition engine

Everything in this file is a **shared-file hook** that Agent 3 does not own. Copy
each block as it is; none of them changes behaviour unless you also ship the three
files Agent 3 owns (`assets/js/practice.js`, `assets/css/practice.css`,
`data/meta/questions.json`).

Agent 3 owns and has already changed:

- `assets/js/practice.js` (new)
- `assets/css/practice.css` (new)
- `data/meta/questions.json` (regenerated: 438 questions)
- `scripts/build-questions.py` (regenerates the bank, including the 101 new drills)
- `scripts/audit-data.py` (**one small shared-file edit — see §5**)
- `docs/patches/agent-3-patch.md` (this file)

---

## 1. `index.html` — stylesheet

In `<head>`, immediately **after** the existing `style.css` link:

```html
<link rel="stylesheet" href="./assets/css/practice.css">
```

## 2. `index.html` — the Practice button in the top nav

Inside `#modes`, as the last button, so it reads as a mode:

```html
<button class="mode" type="button" id="mode-practice" data-mode="practice"
        title="Practice: 438 UPSC questions, drills and spaced revision">Practice</button>
```

If you prefer the engine to draw its own button (it already does — it injects
`#practice-launch` into `.topbar-tools` when this button is absent), skip this
block. Do **not** ship both without removing the injected one, or the top bar will
show two Practice buttons.

## 3. `assets/js/app.js` — init hook (3 lines)

Add the import with the other module imports:

```js
import * as practice from './practice.js';   /* PHASE-4: practice engine */
```

Then, at the end of `boot()` — anywhere after `app.hooks.clickState` has been
assigned (that assignment is what the engine wraps and restores), for example
next to the other `app.hooks.*` lines near the end of `boot()`:

```js
practice.initPractice(app);   /* idempotent: the module also self-inits */
```

`initPractice` is safe to call twice and safe to call before the map has loaded.

## 4. `assets/js/app.js` — the nav button click

With the `#mode-practice` button from §2, add it to the same place the other
`.mode` buttons are wired:

```js
document.getElementById('mode-practice')?.addEventListener('click', () => {
  practice.enterPracticeMode({});
});
```

Without the button, nothing is needed: the engine's own launcher opens the sheet.

### Event contract for Agent 4 (study panel)

The engine listens on `document` for `bharatmap:start-quiz`. Dispatch it from the
study panel's "Quiz this state" button:

```js
document.dispatchEvent(new CustomEvent('bharatmap:start-quiz', {
  detail: { st_code: app.index.find((e) => e.name === stateName).st_code }
}));
```

Accepted `detail` keys — all optional, all combinable:

| key | value | effect |
|---|---|---|
| `st_code` | `"21"` | only questions whose answer (or a pair / drill site) is that state |
| `topic` | `"ramsar"`, `"polity"`, `"rivers"`, … | topic filter, same tags as `questions.json` |
| `type` | `"pair-match"`, `"order-sequence"`, `"optional-drill"` | one drill format |
| `difficulty` | `1`–`3` | level filter |
| `due` | `true` | only questions due for revision |
| `sprint` | `10` or `20` | open a timed Prelims sprint instead of a free drill |

## 5. `scripts/audit-data.py` — already edited by Agent 3

The question validator carried a hard-coded whitelist of three types, so the new
drill formats would have failed the validation gate. Agent 3 added the three types
to that whitelist **and** structural checks for each of them (order permutation,
pair count and `answer_index` consistency, drill site count, every pair/site code
resolvable in `feature-ids.json`). No other agent owns this file; keep the edit in
the merge and do not revert it to the old whitelist.

## 6. PWA (`sw.js`, Agent 5) — cache these

Add to the offline precache list:

```
./assets/js/practice.js
./assets/css/practice.css
./data/meta/questions.json
./data/meta/feature-ids.json
./data/meta/capitals.json
./data/meta/district-codes.json
./data/themes/parks.geojson      ← only fetched on a drill reveal, optional
./data/themes/ramsar.geojson
./data/themes/rivers.geojson
./data/themes/ranges.geojson
```

(`data/world/countries.geojson` is already cached for World mode; the practice
engine reuses it for country reveals.)

## 7. Behaviour notes for the merge review

- **Blind map.** While a question is live the engine hides `state-labels`,
  `capitals`, `rivers` and `ranges` through `layers.setVisibility`, snapshots
  `app.layers` first, and restores exactly that snapshot on exit. It never edits
  `DEFAULT_LAYERS`.
- **Map clicks.** The engine adds its own `map.on('click', 'states-fill')`
  listener and temporarily wraps `app.hooks.clickState` so a quiz click does not
  also open the study panel. The original hook is restored on exit.
- **District and country questions** are graded by typed name rather than by a map
  click: the district layer only exists for the state currently loaded, and
  fetching all 787 districts to answer one question would break the lazy-load
  budget. The reveal still flies to the right district (`selectState` +
  `focusDistrict`) or country.
- **Scoring.** Sprints use UPSC Prelims marking: +2 right, −0.66 wrong, 0 skipped.
  Only objective formats enter a sprint; `optional-drill` is a self-assessed
  blank-map exercise and is excluded.
- **Storage.** `localStorage` key `bm-practice-v1`, versioned, with JSON export /
  import. Nothing leaves the browser.
- **Keyboard.** `Esc` closes the sheet (the handler is scoped to the sheet and
  stops propagation, so it cannot fight Agent 5's global shortcuts). `/`, `Q`,
  `B`, `R` stay free for Agent 5.
- **URL.** `#/practice` opens the sheet on load. `router.js` may claim that hash;
  if it does, drop the `window.addEventListener('load', …)` block at the bottom of
  `practice.js` and route the hash through `router.onChange` instead.
