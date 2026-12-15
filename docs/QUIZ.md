# Phase 1 — the practice engine

The atlas could show you Telangana; it could not ask you to find it. This phase
adds the asking. Everything is client-side: no server, no account, and the only
thing written down is your own progress in `localStorage`.

Open it with the **Practice** button in the header (or `#/quiz` on the end of the URL).

## What it does

| Mode | What you do | Question types it uses |
|---|---|---|
| **Map click** | Click the answer on the map | `map-click` |
| **Identify** | A feature is highlighted; pick its name from four options | `identify` |
| **Name it** | A feature is highlighted; type the name (fuzzy match, suggestions) | `name-it` |
| **Timed 60s** | As many as you can in a minute; the deck is weakest-first | any |
| **Daily 10** | Ten questions, seeded by the date, so two people on the same day get the same ten | any |
| **Blank outline** | Labels and fills are hidden; mark each place from memory, then reveal | `blank-outline` |
| **Ordering** | Four capitals, put in order north→south or west→east, using their own coordinates | `order` |
| **How many pairs** | UPSC statement style: count the correctly matched state–capital, park–state, wetland–state or heritage–state pairs | `pairs` |

Levels: state/UT, district, river, range/plateau, park/sanctuary, Ramsar wetland,
national highway, capital, world country. Only the levels whose data is loaded can
be chosen — a greyed chip means "turn that layer on first".

Scope narrows a round to a region: All India, Northeast, Peninsular, Himalayan,
Coastal. Rivers and ranges ignore the scope because they have no state of their own.

Feedback is immediate: the map shows the right answer, the `explain` text is
printed under it, and a wrong answer goes back on a retry queue that the end-of-round
review puts first. Scores are accuracy, streak and time per question.

## UPSC marking

A `pairs` question is marked the way the commission marks a Prelims question: **+2**
for the right count, **−0.66** (one-third of 2) for a wrong one, nothing for a question
left alone. The mark appears under the feedback, and a round that asked any of these
adds a `UPSC score (+2 / −0.66)` stat to the scorecard. `quiz.js` exports the constants
(`UPSC`) and the scorer (`upscScore`) so the number in the panel and the number in any
later report come from one place.

## Files

| File | Job |
|---|---|
| `assets/js/quiz.js` | the engine: deck building, grading, Leitner boxes, summary. No DOM, no map |
| `assets/js/quiz-ui.js` | the panel, the map highlight, the click capture, the round timer |
| `assets/css/quiz.css` | the panel and the mobile bottom-sheet layout |
| `data/meta/questions.seed.json` | 48 verified questions (the roadmap's "write 30 first" rule) |
| `scripts/build-questions-v2.py` | generates the ordering and pair-counting questions from the shipped data (ids q338 onwards) |
| `docs/QUIZ.md` | this page |

Shared files got small, commented additions only: `index.html` (the panel and two
buttons), `router.js` (`quiz` in `MODES`), `state.js` (`app.quiz`, `app.features`),
`app.js` (imports, click intercepts, hash route, hooks).

## The question schema

Exactly `HOW-TO-EXTEND.md` §7, plus the optional fields the roadmap allowed:

```json
{
  "id": "q001",
  "type": "map-click",
  "question": "Click the state formed on 2 June 2014 as India's 29th state.",
  "answer_code": "36",
  "level": "state",
  "explain": "Telangana was carved out of Andhra Pradesh…",
  "tags": ["polity-geography", "statehood"],
  "source": "Andhra Pradesh Reorganisation Act, 2014 (Act 6 of 2014)",
  "exam": ["upsc", "state-psc"],
  "region": "36",
  "difficulty": 1,
  "pyq": { "year": 2016, "paper": "Prelims GS-1", "qno": 12 }
}
```

`pyq`, `exam`, `region` and `difficulty` are optional and are ignored by anything
that does not understand them — that is the Phase-1/Phase-2 contract. **No `pyq`
is set in the seed file**: Phase 2 audits Prelims papers against `upsc.gov.in`
before anything is labelled a previous-year question.

### How answers are keyed

* **Administrative levels** (state, district, capital) — the Census `st_code` /
  `dt_code`, as a string: `"36"`, `"724"`.
* **World** — ISO-3166 alpha-3: `"BGD"`.
* **Theme layers** (river, range, park, wetland, highway) — their source datasets
  carry no code, so `answer_code` is the feature name **exactly as the pinned file
  spells it**: `"Narmada"`, `"Chota Nägpur Plateau"`, `"Kaziranga National Park Core"`.
  If the underlying GeoJSON is ever rebuilt with different names, the seed questions
  that use those names have to be updated in the same commit. `tests/engine.test.mjs`
  fails loudly if an `answer_code` stops resolving.

Never key a new question on a name when a code exists. `tests/engine.test.mjs`
asserts that no state or capital question uses a non-numeric answer.

## Adding questions

1. Append to `data/meta/questions.seed.json`, or put your own bank in
   `data/meta/questions.json` in the same shape — both are merged at load, the
   seed first. A missing `questions.json` is not an error.
2. Run `node tests/engine.test.mjs`. It checks the required fields, unique ids,
   and — the useful one — that every `answer_code` actually resolves against the
   data this repo ships.
3. Nothing else. The engine picks the question up on the next load.

## Progress, and the contract with Phase 6

```js
localStorage['bharatmap.progress.v1'] = {
  "q001": { seen: 3, correct: 2, lastSeen: "2026-12-15T09:14:02.000Z", box: 2 }
}
```

Leitner boxes 0–4. Right → box + 1 (capped at 4). Wrong → box 0, so it comes back
in the same session. Review gaps: box 0 today, then 1, 3, 7 and 14 days
(`INTERVALS` in `quiz.js`).

Only `quiz.js` writes this key. Phase 6 (`study.js`) reads it and never writes it
except through `quiz.resetProgress()`. Sketch-mode items are generated on the fly
and are marked `ephemeral`, so they never enter the store.

## Shareable rounds

A live round is its own view:

```
#/quiz?mode=daily&levels=state,river&region=all&seed=20261215&z=4.20&c=82.10,22.60
```

The seed reproduces the same deck, which is what makes *Copy challenge link* work.
A round that has finished keeps its URL, so the results screen is linkable too.

## Hooks the panel uses (all defined in `app.js`)

| Hook | Why |
|---|---|
| `app.hooks.ensureLayer(levels)` | load a level's layer before serving its questions |
| `app.hooks.clickState` / `clickDistrict` / `clickCountry` | call `app.quiz.intercept(kind, code)` first, so a question owns the click |
| `app.hooks.hashChanged` | app.js owns the fragment; the panel only asks it to rewrite |
| `app.hooks.studioRefresh` | refresh the Phase-6 dashboard after a round |

## Definition of done — where it stands

* 48 seed questions play end to end; answers keyed on `answer_code`. ✅
* Unknown extra fields are ignored. ✅ (nothing reads `pyq`/`difficulty`)
* Progress persists across reloads; *Reset my progress* exists. ✅
* No question is served whose layer is not loaded — the deck is built from
  `available()`, which returns false when the source is missing. ✅
* Desktop and 380 px: the panel is a left drawer above 700 px and a bottom sheet
  below it. ✅ (CSS only; no device test was run in the sandbox)

## Tests

```bash
node tests/engine.test.mjs   # 54 checks: schema, grading, Leitner, deck, regions
node tests/ui.smoke.mjs      # 59 checks in jsdom: the panels render, a round plays
```

The UI test needs jsdom (`npm i jsdom`) and skips itself if it cannot find it.
Both run without a browser, a map or a network.

## Known limits

* **Identify and name-it are harder to write than map-click**, because the
  feature has to be unmistakable when highlighted. A state is easy; a river that
  shares a name with its valley is not.
* **State labels are hidden during a round** (a checkbox turns this off). Without
  it, "click Kerala" is a reading test.
* **District questions are supported but not shipped.** The district file is
  Census-2011 vintage, which Phase 3 has to settle before anyone practises
  district counts.
* The `blank-outline` tolerance is 75 km. It is a recall check, not a surveying
  exercise — the reveal is there so you can grade yourself.
