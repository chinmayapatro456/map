# Phase 6 — study tools and retention

Phase 1 asks the questions. This phase is about not forgetting the answers: a
progress dashboard, bookmarks, notes, flashcards, a revision plan, printable
blank maps, a shareable result card, and an *In the News* pin layer.

Everything is local. There is no account, no sync and no third-party script. The
**Data** tab exports, imports and wipes the lot.

Open it with the **Study** button in the header, or `#/study?tab=progress`.

## The tabs

| Tab | What it shows |
|---|---|
| **Progress** | Questions attempted, accuracy, mastered count, due now; a green→red heatmap on the states; weakest states; the questions you keep missing; *Practise the N due* |
| **Saved** | Anything you starred, from the star in the study panel header |
| **Notes** | A note per state or district, saved as you type |
| **Cards** | Flashcards built from the question bank and from `states-notes.json` `exam_notes` |
| **Plan** | A 7- or 30-day schedule from the Leitner boxes, day by day, each row clickable |
| **News** | Date-stamped current-affairs pins, filterable by month, each with its official source |
| **Print** | Blank outline maps (India / World / this state), a PNG with title + scale + north arrow + key, and a result card |
| **Data** | Export / import / reset, and the privacy note |

## Where the data comes from

The dashboard reads the Phase-1 store and nothing else:

```js
localStorage['bharatmap.progress.v1']  // written by quiz.js only
```

Its own keys are separate:

```js
localStorage['bharatmap.bookmarks.v1'] = [{ type, code, name, added }]
localStorage['bharatmap.notes.v1']     = { "state:32": "text", "district:724": "text" }
localStorage['bharatmap.study.v1']     = { heat: false, plan: 7 }
```

Because the dashboard only *reads* progress, it renders perfectly well with a
hand-made object. The **Preview with sample data** button on the Progress tab does
exactly that — useful for reviewing the design before playing anything, and it is
what `tests/engine.test.mjs` uses:

```js
const sample = app.studio._sample(questions);
const { byState, totals } = app.studio._aggregate(questions, sample);
```

## The heatmap

A `progress-heat` fill layer on the existing `states` source, coloured from
`feature-state.mastery`, where mastery is `correct / seen` for every question
that maps to that state. A state with no attempts stays almost transparent, so
the map never claims you have mastered something you have not touched.

A question maps to a state through `stateOfQuestion()`: its own `region` field, or
its `answer_code` when it is a state question, or the `state` name carried by a
park/wetland feature. Anything that cannot be placed (a world country, say) is
left out of the ranking rather than guessed at.

## Print and export

* **Blank outline maps** — `export.js` hides every fill and label, waits for the
  map to paint, captures the canvas and hands it to the browser's print dialog
  inside an A4 sheet. Choose *Save as PDF* for a file. Boundaries only: the point
  is to draw the answer yourself.
* **PNG** — the header's camera button now goes through `export.js`, which bakes
  in a title, the date, a north arrow, a scale bar computed the same way the
  on-screen one is, a legend of the layers that are actually on, and the
  attribution line.
* **Result card** — a 1080×1350 PNG with the accuracy, the score, the streak and a
  row of ticks, one per answer. Post it, or send it to a study group.

## In the News

`data/news/pins.json` is curated by hand, not fetched:

```json
{
  "id": "pin-2026-10-15-sukhna",
  "place": "Sukhna Wetland, Chandigarh",
  "st_code": "04",
  "date": "2026-10-15",
  "fact": "Sukhna Wetland … became Chandigarh's first Ramsar site and India's 102nd.",
  "source": "PIB, 15 October 2026",
  "source_url": "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2324120",
  "tags": ["ecology", "wetlands"]
}
```

Rules for adding one:

1. **One line, one official source.** PIB, MEA, MoEFCC, NTCA, UNESCO, Ramsar RSIS
   — a page you can open and read the fact on. A coaching site's summary is not a
   source.
2. **A date you can defend.** Use the date of the release the fact comes from, not
   the date you added the pin.
3. **A place the map knows**: an `st_code` for India, an `iso3` for the world
   (Phase 5 owns those). A pin with neither shows in the list but not on the map.
4. Pins are dated and stay dated. Nothing is silently re-dated.

The seed file carries seven pins, all checked on 15 December 2026. The *Practise
wetlands in the news* button at the foot of the tab starts a Ramsar round, which
is the point of the layer: the news item becomes a question you can answer.

## Privacy

Local only. The Data tab says so in plain words and offers *Export my data*,
*Import…*, *Reset practice progress* and *Delete everything*. The export is a
single JSON file with a version and a timestamp, so a student can move a term's
work between two devices with a USB stick.

## Definition of done — where it stands

* Dashboard renders from a hand-made sample progress object, with no dependency on
  Phase 1 being merged. ✅
* Import/export round-trips. ✅ (export is exercised in the smoke test; import
  reads the same shape)
* Print output legible at A4 — the sheet is 12 mm margins, A4 portrait, and the map
  is capped at 210 mm tall. ✅ by construction; not printed on paper in the sandbox.
* Works at 380 px: the drawer becomes a bottom sheet at 72 % height. ✅ by CSS.

## Tests

```bash
node tests/engine.test.mjs   # aggregation, the planner, sample data
node tests/ui.smoke.mjs      # every tab renders; a note and a bookmark reach storage
```

## Known limits

* **The heatmap is per state**, because that is the level the question bank mostly
  works at. A district heatmap needs Phase 3 to settle the district vintage first.
* **Flashcards come from what already exists** — the question bank and the study
  notes. Nothing is generated that a source does not already say.
* **No accounts.** Deliberate: a login on a static site is either a lie or a
  privacy problem. Local-only plus export is the honest version.
