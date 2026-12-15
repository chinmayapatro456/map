# Phase 8 — engineering quality, validation and CI

What this phase adds, why each piece exists, and what it deliberately does not do. Nothing
here changes how the atlas behaves in a browser: every file is either a schema, a script, a
test or a document.

## Run it

```bash
npm ci                    # ajv + Playwright; the site itself needs no dependencies
npm run validate          # schemas + data invariants, ~0.5 s, no browser
npm run validate:strict   # the same, with warnings as failures — what CI runs
npm test                  # Playwright smoke tests, desktop + Pixel 7
npm run check:links       # every source URL this atlas cites
```

## What is checked

**Schemas** (`schemas/*.json`, draft 2020-12) cover the notes, capitals, indicators,
district index, search index, blocs, questions, provenance and news pins. A file belonging
to a phase that has not merged yet is reported as *pending*, never as an error, so `main`
stays green while phases 1–7 land one by one.

**Data invariants** (`scripts/validate.mjs`):

| Check | Catches |
|---|---|
| `st_code` coverage across boundaries, notes, indicators, capitals and the district index | a state added to one file and forgotten in another |
| Duplicate ids and keys | two features claiming `st_code` 36; a repeated question id |
| No name-keyed answers | a question whose `answer_code` is `"Telangana"` instead of `"36"` |
| District counts agree between `_index.json`, the district file and `indicators.json` | the classic silent mismatch |
| GeoJSON under 2 MB, WGS 84, closed rings, zero-area rings, self-intersections | a projected or unsimplified file, a broken ring |
| Layer keys wired in both `index.html` and `DEFAULT_LAYERS` | a checkbox that looks wired but toggles nothing |
| Every JSON in `data/` parses | a trailing comma that would break the page at runtime |
| Provenance for every shipped layer | a layer nobody can source (once Phase 3 lands) |
| Strict-mode completeness | a state with two `exam_notes` or no capital |

**Smoke tests** (`tests/`) run against the real page served from the repository root. They
are hermetic: `tests/helpers.mjs` replaces the OpenFreeMap style with a one-layer stub, so a
test can never fail because a tile CDN was slow. Everything the app itself ships — the
boundary file, the notes, the indicators, the world file — is loaded exactly as GitHub
Pages serves it.

- `smoke.spec.mjs` — 36 states load, no console errors or uncaught exceptions, the guide
  opens once, a `#/explore?…&s=kerala` link restores the view, theme and label size switch,
  search opens a district.
- `layers.spec.mjs` — every checkbox adds its MapLibre layer and hides it again; presets
  turn on the right set; the filter narrows the panel; shading recolours the states.
- `state.spec.mjs` — a real mouse click on Madhya Pradesh (projected from the boundary file)
  opens its notes; reset works; the World atlas loads 242 countries and 12 blocs; a
  `#/world?…` link restores the bloc and the dossier.
- `quiz.spec.mjs` — skips today, and drives a full round the day the quiz engine lands.

## CI

| Workflow | When | Gate |
|---|---|---|
| `validate.yml` → `validate` | every push and PR | `npm run validate:strict` |
| `validate.yml` → `smoke` | every push and PR, desktop + mobile | Playwright |
| `lighthouse.yml` | PRs touching the page or assets | accessibility **error** at 0.9; performance, best-practices and SEO are warnings until Phase 7 sets the mobile budget |
| `links.yml` | weekly, and by hand | every cited source URL still answers |

Link checking is weekly rather than per-PR on purpose: a ministry site having a bad
afternoon should not block a data fix.

## Known data defects this phase found (and did not hide)

The validator surfaced real problems in the shipped data. None of them is a regression, and
none is fixed here — Phase 8 protects the data, it does not edit it.

- **Three river features have no name** (`data/themes/rivers.geojson`, rank 9). Natural
  Earth leaves them unnamed, so they draw without a label and cannot be searched. Inventing
  a name would be worse than the gap; Phase 4 can replace the river source.
- **37 geometry defects** — zero-area rings and self-intersections in
  `data/india-states.geojson` (one ring in Gujarat) and `data/themes/parks.geojson`. They
  are listed in `data/meta/geometry-baseline.json` and reported as *pending*. Anything not
  in that baseline fails CI, so a **new** defect cannot slip in.
- **`data/raw/india-districts.geojson` is 4 MB.** It is a build input, not a shipped layer,
  so the 2 MB budget does not apply to it and the size check skips `data/raw/`.
- **`search-index.json` has repeated district names** (Aurangabad, Bilaspur, Hamirpur,
  Balrampur, Pratapgarh) because those names exist in two states. This is correct data, not
  a bug: uniqueness is checked on `type + state + name`.

## Deliberately not done

- **PMTiles pipeline.** The largest shipped layer is 1.7 MB (`highways.geojson`) and the
  whole data directory is under 4.3 MB, so tiling would add a build step and a binary
  artefact for no measured gain. Revisit if a layer passes ~2 MB.
- **Fixing the data defects above.** That is Phase 3 (audit) and Phase 4 (layers) work, and
  editing source geometry without a source to check it against is exactly what this
  repository's own rules forbid.
- **A TypeScript or bundler build.** The site has no build step and that is a feature on
  GitHub Pages.
- **Making link checking a required PR check.** See above.

## Proof the gate works

Break something on purpose and watch it fail:

```bash
# 1. a state that lost its notes
node -e "const f='data/notes/states-notes.json';const d=require('./'+f);delete d['23'];require('fs').writeFileSync(f,JSON.stringify(d,null,1))"
npm run validate:strict        # ✗ coverage · st_code across files
git checkout data/notes/states-notes.json

# 2. a layer checkbox nobody wired
#    add data-layer="dams" to index.html without adding it to DEFAULT_LAYERS
npm run validate:strict        # ✗ ui · layer keys wired in index.html and state.js

# 3. a name-keyed answer (once Phase 2 lands)
#    set a question's answer_code to "Kerala"
npm run validate:strict        # ✗ answers · no name-keyed answers
```

The Phase 8 acceptance criterion — *intentionally broken sample data fails CI with a clear
message* — is met by all three, each naming the file and the record.

## Contract with the other phases

- **Phase 1 (quiz)** writes `localStorage["bharatmap.progress.v1"] =
  { [questionId]: { seen, correct, lastSeen, box } }`. `tests/quiz.spec.mjs` reads that key
  and skips while the engine is absent.
- **Phase 2 (questions)** must satisfy `schemas/questions.schema.json`. Unknown fields are
  allowed; the required eight are not negotiable.
- **Phase 3 (provenance)** must satisfy `schemas/provenance.schema.json`, and once
  `data/meta/provenance.json` exists the "every shipped layer has a source" check stops
  being pending and starts failing builds.
- **Phase 6 (news pins)** must satisfy `schemas/news-pins.schema.json`: a date and an
  official source URL per pin.
- **Phase 7 (UX/a11y/PWA)** should tighten `.lighthouserc.json` — accessibility is already a
  hard gate at 0.9; the performance warning is the number to turn into a gate once the
  mobile payload is measured.

## Files added

```
package.json, package-lock.json      tooling only; the site does not use them
playwright.config.mjs                desktop (1440×900) + Pixel 7 projects
schemas/                             9 schemas + README
scripts/validate.mjs                 schemas + invariants + geometry baseline
scripts/check-links.mjs              every cited source URL
scripts/serve.mjs                    dependency-free static server (same root as Pages)
tests/helpers.mjs, tests/*.spec.mjs  28 smoke tests across 4 files
.github/workflows/validate.yml       validation + Playwright
.github/workflows/lighthouse.yml     accessibility gate
.github/workflows/links.yml          weekly source-link check
.github/PULL_REQUEST_TEMPLATE.md     the source + licence + year checklist
CODEOWNERS, CONTRIBUTING.md, LICENSES.md
data/meta/geometry-baseline.json     the known-defect list, so new ones fail
.lighthouserc.json
```
