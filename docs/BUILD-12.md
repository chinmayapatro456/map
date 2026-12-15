# Build 12 — a click on any entry now carries its facts and a way out

**Date:** 15 December 2026
**Scope:** every named feature, every search result and every dossier now opens a
card with the facts the layer already holds, and two links: the Wikipedia article
for that name, and a plain web search as the fallback.

---

## What changed

Hovering a feature has always named it. Clicking one now opens **the feature card**:
a small panel at the bottom left with a kicker (what kind of thing it is), the
feature's own numbers, and two links.

| Entry | Card opens from |
|---|---|
| Rivers, ranges, glaciers, lakes, cities, peaks, physiographic zones, marine areas, borders, rail, airports, built-up areas | a click on the feature on the map |
| Parks, Ramsar wetlands | a click on the wetland or protected area |
| Coalfields, coal blocks, mineral deposits, oil and gas blocks, critical minerals | a click on the block or deposit |
| Every search result | picking it from the search list |
| World rivers, lakes, peaks, volcanoes, seas, straits, ocean deeps | a click on the feature in World mode |
| States, districts, heritage sites, countries | the dossier in the study drawer |

Twenty-two India layers and seven world layers each have their own row builder, so
a card says what that layer can say: a peak gives elevation, range and state; a
coal block gives coalfield, status, area, resource and allotted company; a volcano
gives country, type, elevation and last eruption, with a negative year read as BCE.

## The two links

* **Wikipedia** — `https://en.wikipedia.org/w/index.php?search=<name>`. That is
  Wikipedia's own lookup, so an exact title goes straight to the article and a name
  that is spelled differently lands on the search results instead of a dead page.
* **Web search** — `https://www.google.com/search?q=<name>`, for the entries where
  no article exists: a coal block called `CB-ONHP-2017/7`, a deposit locality, a
  rail segment with no name.

The query is qualified per layer, so the links are useful rather than literal: a
coalfield searches `Jharia coalfield`, a peak searches `Nanda Devi`, a border
searches `India Nepal border`, a park searches `Simlipal National Park`.

Both links open in a new tab with `rel="noopener noreferrer"`. Nothing is fetched
from either service by this atlas: the card builds a URL and the reader's browser
does the rest.

## Two things this fixed on the way

* **A named overlay now owns its click.** A park or a coalfield drawn on top of a
  state used to open the state dossier *and* the card. The state and district
  handlers now check whether a card layer is under the pointer and stand aside, so
  one click does one thing.
* **Search was turning on layers it never loaded.** The NGDR layers (coalfields,
  coal blocks, mineral deposits, oil and gas blocks, critical minerals) and the
  lakes layer were indexed in builds 10 and 11 but missing from `search.js`'s
  ensurer table: a search set the flag without fetching the file, so the result
  flew to a layer that was not there. All six are now in the table.

## Checks

```
python3 scripts/audit-data.py     14 checks passed, 0 failures
python3 scripts/audit-counts.py   20 counts match the data
```

Headless pass with a stub basemap. MapLibre renders no frames in that environment,
so a real hit-test cannot be exercised there; the click handler was driven with a
faked hit instead, which is the handler's own logic:

* coalfield → title `Jharia`, kicker `Coalfield`, facts `Age group: Gondwana`,
  `Area: 458.2 km²`, links to `search=Jharia coalfield` and `q=Jharia coalfield`,
  and the source line `NGDR / GSI coalfield areas`;
* peak → `Nanda Devi`, `Elevation 7,817 m`, `Range Garhwal Himalaya`,
  `State Uttarakhand`, link `search=Nanda Devi`;
* search result → the card opens with the hit's facts and the same two links;
* state dossier → a `Wikipedia` link to `search=Odisha state` in the drawer;
* World mode → volcanoes on, the merged legend card, the card element present;
* the close button hides it, and no console errors throughout.
