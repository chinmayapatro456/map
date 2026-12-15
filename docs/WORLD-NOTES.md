# World notes — Phase 5 (World atlas depth)

Phase 5 strengthens World mode for GS-1 world geography: seven physical layers,
four new shading sets, bloc dossiers and a 155-question bank. Two scripts build it:

```bash
python3 scripts/build-world-extra.py       # the layers and the indicators
python3 scripts/build-world-questions.py   # data/meta/questions.world.json
python3 scripts/build-world.py --blocs-only  # blocs.json from the BLOCS table
```

Both cache HTTP responses under `data/.cache/`, so re-runs are offline.
Provenance in machine-readable form: `data/world/extra-meta.json`.

---

## The layers

| Layer | Features | Source | Licence |
|---|---|---|---|
| Plate boundaries | 241 segments | PB2002 — Bird, P. (2003), *An updated digital model of plate boundaries*, G3 4(3) 1027 | ODC-By 1.0 (Peter Bird; Hugo Ahlenius / Nordpil) |
| Seas, gulfs & bays | 63 | Natural Earth 1:50m geography marine polygons | Public domain (CC0) |
| Straits & chokepoints | 27 | Wikidata, Wikipedia fallback | CC0 / CC BY-SA |
| Deserts | 34 | Natural Earth 1:50m geography regions | Public domain (CC0) |
| Island groups | 43 | Natural Earth 1:50m geography regions | Public domain (CC0) |
| Volcanoes | 42 | Wikidata, Wikipedia fallback | CC0 / CC BY-SA |
| Ocean currents | 20 | **Schematic paths drawn for this atlas** | This atlas |

Notes that matter for teaching:

* **Straits** are the chokepoints that carry a question: Hormuz, Malacca,
  Bab-el-Mandeb, Suez, Bosphorus, Dardanelles, Gibraltar, Dover, Palk, Taiwan,
  Korea, Tsushima, Bering, Cook, Bass, Torres, Lombok, Sunda, Makassar, Yucatán,
  Panama, Otranto, Kerch, Magellan — plus the Cape of Good Hope and Cape Horn,
  labelled as capes rather than straits so the popup does not lie.
* **Volcanoes** are the named ones, including India's two: Barren Island (the only
  active volcano in South Asia) and Narcondam.
* **Ocean currents are schematic.** An atlas arrow shows *where* a current runs,
  not its speed, width or seasonal reversal. The popup says so, and so does this
  page. The Somali and Indian Ocean monsoon currents reverse with the season and
  are drawn in their summer direction.
* Natural Earth's 1:50m set has no polygon for the Gulf of Khambhat, Lakshadweep,
  the Maldives or the Galápagos, so those are simply absent. The sea layer covers
  named marine areas; the oceans themselves are left unshaded so the countries
  stay readable underneath.
* Seas and deserts carry their label anchor in a `label` property, because the
  centroid of the Bay of Bengal is not where the words belong.

## The shading

| Metric | Source | As of |
|---|---|---|
| Population | World Bank WDI `SP.POP.TOTL` | 2023 |
| GDP per person (US$) | World Bank WDI `NY.GDP.PCAP.CD` | 2023 |
| Life expectancy | World Bank WDI `SP.DYN.LE00.IN` | 2023 |
| Human Development Index | UNDP Human Development Report, HDI table | 2025 |

The 2019 Natural Earth estimates stay in the panel beside them rather than being
overwritten — they are the values already baked into `countries.geojson`, and a
student comparing the two vintages is doing exactly the right thing.

**On HDI.** The UNDP workbook is not reachable from the build environment, so the
figure is taken from the UNDP table as tabulated on Wikipedia, then matched to
`iso3` (193 of the world's countries; unmatched names are logged, never guessed).
If you want the primary source, download the HDR statistical annex and drop it in
`data/world/` — the panel reads `hdi.json` and does not care where it came from.
If the file is missing the metric simply does not appear.

## Blocs

`scripts/build-world.py` now carries, for each of the twelve groupings,
`founded`, `hq`, `india` and `as_of` beside the existing membership list and
`source` URL, and `--blocs-only` rewrites `blocs.json` from the `BLOCS` table
without refetching the country geometry. The panel shows all four under the bloc
note.

Membership is dated December 2026 and is data, not code: edit the table, re-run
with `--blocs-only`, commit.

## The question bank

`data/meta/questions.world.json` — 155 questions in the Phase 1 schema
(`id, type, question, answer_code, level, explain, tags, source`, plus the optional
`exam` and `difficulty`):

| Level | Questions | Answer key |
|---|---|---|
| `world-country` | 110 | ISO-3166 alpha-3, the same code the geometry carries |
| `sea` | 19 | the `id` slug in `seas.geojson` |
| `strait` | 14 | the `id` slug in `straits.json` |
| `desert` | 12 | the `id` slug in `deserts.geojson` |

`scripts/build-world-questions.py` refuses to write the file if any `answer_code`
does not resolve to a feature this atlas actually ships — a question whose answer
cannot be clicked is a bug, not a question. It also rejects duplicate ids.

The 110 country questions split into 59 physical-geography "click the country
that…" items and 51 capital items. Where a country has two capitals the question
names the one it means (Sri Jayawardenepura Kotte for Sri Lanka, Sucre is avoided
in favour of La Paz as the de facto seat, Dodoma for Tanzania, Yamoussoukro for
Côte d'Ivoire, Pretoria for South Africa's executive capital).

## Wiring

* `assets/js/world-layers.js` owns every layer above. It is imported by
  `world.js` only, adds nothing to the India atlas, and fetches nothing until the
  World tab is opened and the box ticked.
* The seven checkboxes carry `data-wlayer="w…"`, and the ticked set is written to
  the share link as `#/world?wl=wseas,wstraits` so a view can be handed to
  someone else.
* After a basemap style change, `world.rebuild()` calls
  `worldLayers.rebuildWorldLayers()` — MapLibre drops every custom source on
  `setStyle`, and a layer that silently disappears after a theme switch is the
  classic bug in this codebase.

## Still open

* Straits are points, not polygons: a strait drawn as a polygon invites arguments
  about where it starts and ends.
* Currents could be replaced with measured vectors (OSCAR or HYCOM) if a licence
  and a tile budget ever make that sensible at world scale.
* The world quiz bank stops at countries, seas, straits and deserts. Island
  groups, volcanoes and plate boundaries are mapped but not yet quizzed — the
  features carry stable ids, so adding them is authoring work, not code.
