# Contributing to Bharat Map

Bharat Map is a static site on GitHub Pages. There is no build step: what is in the
repository root is what the browser loads. Every contribution is therefore either a
**data edit**, a **new layer**, or a **small, additive code change** — and it has to pass
the same gate, which runs in seconds:

```bash
npm ci            # once — installs ajv and Playwright, nothing the site needs
npm run validate  # JSON Schemas + data invariants (fast, no browser)
npm test          # Playwright smoke tests, desktop and a Pixel 7 viewport
npm run serve     # http://127.0.0.1:4173/ if you want to click around
```

## The four rules

1. **No source, no layer.** Every dataset carries a source URL, a licence and an `as_of`
   date. A layer you cannot verify does not ship as a disabled checkbox — it goes under
   *"Not built yet"* in `index.html`, with a line saying what source is missing.
2. **Key on codes, never on names.** `st_code` / `dt_code` (Census) for India, `iso3`
   (ISO-3166 alpha-3) for the world. Two Aurangabad districts exist; two states share no
   name but names get renamed, transliterated and mistyped. Answers in
   `data/meta/questions.json` are keyed the same way, and the validator fails a
   name-keyed answer.
3. **Every number carries a year and a basis.** "615 national parks & sanctuaries" is a
   snapshot, not a fact about India. Say which snapshot.
4. **Prefer a new file to an edit.** New code goes in a new module; shared files
   (`index.html`, `app.js`, `layers.js`, `state.js`, `style.css`) take small, clearly
   commented blocks (`/* PHASE-N: … */`) so two people can work at once.

## Adding a layer

Follow `docs/HOW-TO-EXTEND.md` §3 — the `ensureRivers()` pattern, the MapLibre `zoom`
expression rule, and the wide `text-max-angle` for line labels. Then:

- keep the GeoJSON under **2 MB** and in **WGS 84** (the validator enforces both);
- add a `data-layer="<key>"` checkbox and the matching key in `DEFAULT_LAYERS`
  (`assets/js/state.js`) — the validator fails if the two disagree;
- add a row to the legend and a source line in the panel;
- add the layer to the right preset in `PRESETS` (`assets/js/app.js`).

## Changing a schema

`schemas/*.json` is the contract. If a field has to change:

1. change the schema **and** the data in the same pull request;
2. say in the PR description which other phase's files are affected — the quiz engine
   (Phase 1) reads `questions.schema.json`, and the study tools (Phase 6) read
   `localStorage["bharatmap.progress.v1"]`;
3. `npm run validate` must pass before and after.

Unknown fields are allowed in questions on purpose: the quiz engine ignores them, so the
question bank can grow without a schema change. Required fields cannot be removed.

## Geometry

The shipped boundaries come from published sources and carry a few defects — three
unnamed river segments and a set of zero-area rings and self-intersections, listed in
`data/meta/geometry-baseline.json`. Those are reported as *pending*, not errors, because
fixing them means editing source geometry, not the atlas.

A defect **not** in the baseline fails validation. If you add a layer with a genuine
defect, either fix it or regenerate the baseline deliberately:

```bash
node scripts/validate.mjs --write-baseline
```

and explain in the PR why the new defect is acceptable. Regenerating the baseline to make
a red build go green is the one thing not to do.

## Branches and pull requests

- One branch per phase or fix: `phase-1-quiz`, `phase-4-layers`, `fix-kerala-label`.
- Open a pull request; do not push to `main`.
- Fill in the PR template — the source + licence + year checklist is the part that
  matters.
- CI must be green: `validate`, and both `smoke` jobs.

## Accessibility

The atlas is a study tool: if a panel cannot be reached by keyboard or read by a screen
reader, it is broken, not inconvenient. Keep touch targets at 44 px or more, do not
encode meaning in colour alone, and check contrast in all three themes (`light`, `atlas`,
`dark`) before you add a colour. `docs/A11Y-REPORT.md` records the current state.

## Sources and honesty

Prefer primary sources — `upsc.gov.in` question papers, MoEFCC, CWC, UNESCO, Ramsar RSIS,
Census, and each organisation's own site for its membership. Where a secondary source
(Wikipedia, a coaching site) disagrees with the primary one, record the disagreement in
the phase's `SOURCES-NOTES.md` rather than silently picking one.

Do not invent a fact to fill a field. A gap with a note is worth more than a plausible
number nobody can check.
