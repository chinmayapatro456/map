# Agent 1 — Data Accuracy & Factual Audit: integration patch

Branch: `feat/agent-1-data-audit`
Scope: rivers, ranges, glaciers, capitals, state notes, world blocs, and the three build
scripts that produce them. **No shared file was edited.** Everything a shared file needs
is below, copy-paste ready.

---

## 1. What changed, and the counts to quote

| File | Before | After | What changed |
| --- | --- | --- | --- |
| `data/themes/rivers.geojson` | 43 features, 3 with `name: null`, 7 garbled names | **51 features, all named** | 3 unnamed lines identified and named; 7 Natural Earth spellings replaced with NCERT names; 8 high-yield rivers added from India-WRIS; every river now carries `basin`, `origin`, `tributary_of`, `source` |
| `data/themes/ranges.geojson` | 17 features, mixed ALL CAPS and typos | **45 features** | 17 polygons renamed to Title Case NCERT names; 28 hill ranges and ranges added as point features at their Wikidata position |
| `data/themes/glaciers.geojson` | 131 features, all labelled "Glaciated area" | **75 features, 17 individually named** | Polygons re-clipped to the India outline (the old file carried ~59 slivers outside it); 17 named glaciers attached with `range`, `state`, `river_fed`; the rest labelled `Glaciated area` with `kind: Icefield` |
| `data/meta/capitals.json` | "Port Blair" | "Sri Vijaya Puram (formerly Port Blair)" | plus `former_name` and `renamed` fields; count unchanged at 42 |
| `data/notes/states-notes.json` | Port Blair; "29th state" phrasing | renamed capital, renaming note added; Telangana note restated as 28 states + 8 UTs after 2019 | counts unchanged at 36 |
| `data/world/blocs.json` | 12 blocs | **17 blocs** | SAARC, I2U2, IORA, Arctic Council, MGC added; ASEAN 10 → 11 (Timor-Leste); AU 53 → 55 (Mauritius, Seychelles); BRICS+ Saudi caveat expanded; OPEC+ note restated for the post-UAE exit |
| `scripts/build-rivers.py` | Natural Earth only | + `--wris` mode | name fixes, unnamed-line identification, curated `FACTS`, WRIS merge |
| `scripts/build-extra-layers.py` | — | ranges + glaciers rebuilt | `RANGE_RENAME`, `HILL_POINTS`, `NAMED_GLACIERS` with greedy one-to-one polygon matching |
| `scripts/build-world.py` | — | + `--blocs-only` | five new blocs, ASEAN/AU membership, `blocs_only()` so `blocs.json` can be rebuilt without re-downloading countries |

Regeneration commands (no network needed for the last two):

```bash
python3 scripts/build-rivers.py ne_10m_rivers_lake_centerlines.json --wris WRIS_Rivers.geojsonl
python3 scripts/build-extra-layers.py --src <downloads dir> --only ranges,glaciers
python3 scripts/build-world.py --blocs-only
```

---

## 2. `data/meta/provenance.json` — replace these three entries, edit two others

`audit-data.py` fails on three counts until this lands. Replace the whole `rivers`,
`ranges` and `glaciers` records with the blocks below.

```json
"rivers": {
  "name": "Rivers & lake centrelines",
  "files": ["data/themes/rivers.geojson"],
  "kind": "line",
  "count": 51,
  "count_basis": "51 named rivers kept after clipping to India and simplifying; not a full drainage network. 43 lines from Natural Earth 1:10m, 8 from India-WRIS",
  "source": "Natural Earth 1:10m rivers and lake centrelines, plus India-WRIS (CWC) river lines for the rivers Natural Earth does not carry; clipped and simplified by scripts/build-rivers.py",
  "source_url": "https://www.naturalearthdata.com/downloads/10m-physical-vectors/ ; https://github.com/ramSeraph/indian_water_features",
  "licence": "Public domain (CC0) / CC0-1.0",
  "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
  "retrieved": "2026-12-15",
  "vintage": "Natural Earth 1:10m 5.x series; India-WRIS snapshot 2024",
  "as_of": "2026",
  "limitations": [
    "1:10m is a national-overview scale: tributary alignment is coarse and unsuitable for questions about a specific confluence.",
    "length_km is the length of the drawn line inside India, not the published length of the river.",
    "basin, origin and tributary_of are curated UPSC facts, checked against the India-WRIS attribute table (ba_name, origin, major_tributary) and NCERT; the `source` property on each feature says which dataset its line came from.",
    "Three Natural Earth lines arrived with no name; they were identified from source and mouth coordinates (recorded in scripts/build-rivers.py) and named Subarnarekha, Subansiri and Ponnaiyar."
  ],
  "status": "live"
},
"ranges": {
  "name": "Ranges & plateaus",
  "files": ["data/themes/ranges.geojson"],
  "kind": "mixed (polygon + point)",
  "count": 45,
  "count_basis": "17 range/plateau polygons from Natural Earth plus 28 hill ranges and ranges carried as point features at their Wikidata position",
  "source": "Natural Earth 1:10m physical vectors for the polygons; Wikidata position of each named range for the point features (item id kept in each feature's `source`)",
  "source_url": "https://www.naturalearthdata.com/downloads/10m-physical-vectors/ ; https://www.wikidata.org/",
  "licence": "Public domain (CC0) / CC0 for Wikidata data",
  "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
  "retrieved": "2026-12-15",
  "vintage": "Natural Earth 1:10m 5.x series; Wikidata positions read 2026-12-15",
  "as_of": "2026",
  "limitations": [
    "Extents are a location aid, not a landform survey; where a range ends is contested in the literature.",
    "Natural Earth 1:10m draws only 17 range/plateau polygons in India. The 28 hills UPSC names (Garo, Jaintia, Nilgiri, Palani, Maikal, Pir Panjal and others) exist only as points, so they label the hills but do not draw an extent.",
    "Elevation is not carried here — use the Geographical relief toggle for that."
  ],
  "status": "live"
},
"glaciers": {
  "name": "Glaciers & icefields",
  "files": ["data/themes/glaciers.geojson"],
  "kind": "polygon",
  "count": 75,
  "count_basis": "75 glaciated polygons inside the India outline; 17 of them carry a named glacier (name, range, state, river_fed), the rest are labelled Glaciated area with kind Icefield",
  "source": "Natural Earth 1:10m glaciated areas for the outlines; Wikidata position of each named glacier, attached to the nearest polygon by scripts/build-extra-layers.py",
  "source_url": "https://www.naturalearthdata.com/downloads/10m-physical-vectors/ ; https://www.wikidata.org/",
  "licence": "Public domain (CC0) / CC0 for Wikidata data",
  "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
  "retrieved": "2026-12-15",
  "vintage": "Natural Earth 1:10m 5.x series; Wikidata positions read 2026-12-15",
  "as_of": "2026",
  "limitations": [
    "The count fell from 131 to 75 because the previous build kept ~59 polygons that lie outside the India outline; every polygon now drawn is inside it.",
    "Named glaciers are matched to a polygon by position (within about 50 km), one polygon per glacier, closest pair first. It is a labelling aid, not a glacier inventory: extents are Natural Earth's glaciated areas, not the glacier's own boundary.",
    "Baltoro, Biafo, Hispar, Batura, Gondogoro, Sarpo Laggo and Rupal are not drawn because the boundary layer does not include Gilgit-Baltistan; that is a boundary decision, not a data gap in this layer.",
    "Glacier retreat is not reflected — these are static outlines."
  ],
  "status": "live"
}
```

Two more edits in the same file:

* `world-blocs` → `"count": 17`, and append to `count_basis`: `"; membership re-read December 2026 (ASEAN 11, AU 55, OPEC+ 11 after the UAE exit)"`.
* `capitals` → leave `count` at 42, but change `"vintage"` to `"current as of December 2026, including the September 2024 renaming of Port Blair to Sri Vijaya Puram"`.

---

## 3. `index.html` — one tag needs a new number

`audit-counts.py` reads the `<span class="tag">` on each layer row. The ranges row is the
only one whose number changed:

```html
<!-- line 155, before -->
<label class="row"><input type="checkbox" data-layer="ranges" /> Ranges &amp; plateaus <span class="tag">17</span></label>
<!-- after -->
<label class="row"><input type="checkbox" data-layer="ranges" /> Ranges &amp; plateaus <span class="tag">45</span></label>
```

The rivers and glaciers rows show `1:10m`, not a count, so they need no change.
If you would rather quote a count there, use `51` for rivers and `75` for glaciers — those
are the numbers `audit-counts.py` will check.

---

## 4. `assets/js/layers.js` — three hover cards worth showing the new fields

None of this is required for the audits to pass; it is what makes the new data visible.
Each snippet replaces one existing `bindHover` call.

**Rivers (line ~797)** — show basin, origin and where it drains:

```js
  bindHover(m, 'rivers-hit', (p) => {
    const bits = [];
    if (p.length_km) bits.push(p.length_km.toLocaleString('en-IN') + ' km inside India');
    if (p.basin) bits.push('Basin: ' + p.basin);
    if (p.origin) bits.push('Rises: ' + p.origin);
    if (p.tributary_of) bits.push('Drains into: ' + p.tributary_of);
    return '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' + bits.map(esc).join('<br>') + '</span>';
  });
```

**Glaciers (line ~942)** — name the glacier instead of repeating "Glaciated area":

```js
  bindHover(m, 'glaciers-fill', (p) => {
    if (!p.named) return '<strong>Glaciated area</strong><br><span style="opacity:.7">Icefield · Natural Earth</span>';
    return '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
      esc([p.range, p.state].filter(Boolean).join(' · ')) + '</span><br>' +
      '<span style="opacity:.7">Feeds: ' + esc(p.river_fed || '—') + '</span>';
  });
```

**Ranges (line ~917)** — 28 of the 45 features are points, and `ranges-fill` never fires
for a point. Bind the label layer as well:

```js
  const rangeCard = (p) =>
    '<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' +
    esc([p.kind, p.state].filter(Boolean).join(' · ')) + '</span>';
  bindHover(m, 'ranges-fill', rangeCard);
  bindHover(m, 'ranges-label', rangeCard);
```

**Capitals (line ~633)** — the label now reads "Sri Vijaya Puram (formerly Port Blair)".
If that is too long on the map, switch the label to `['get', 'name']` → a new short field
and put the parenthetical in a hover card instead; `capitals.json` already carries
`former_name` and `renamed`, but `ensureCapitals()` currently drops them when it builds the
FeatureCollection. To keep them:

```js
          properties: { name: c.name, state: c.state, st_code: code,
                        former_name: c.former_name || null, renamed: c.renamed || null },
```

---

## 5. `data/meta/feature-ids.json` — four ids move, and three questions point at them

`feature-ids.json` is derived from layer labels, and its own header says to re-run it
"whenever a theme layer is rebuilt". Because four labels were corrected, four ids change.
**Three of them are live answer keys in `data/meta/questions.json`**, so the registry
re-run and the question edit have to land together or those three questions fail silently.

| Old id (in registry and used by a question) | New id after the rebuild | Question |
| --- | --- | --- |
| `rng:arvalli-ra` | `rng:aravalli-range` | the one answering Aravalli |
| `rng:chota-n-gpur-plateau` | `rng:chota-nagpur-plateau` | the one answering Chota Nagpur |
| `rng:karakoram-ra` | `rng:karakoram-range` | the one answering Karakoram |
| `cap:port-blair` | `cap:sri-vijaya-puram-formerly-port-blair` | `q059`, `q095`, `q130` |

Order of work: (1) rebuild the registry with `python3 scripts/build-feature-ids.py`;
(2) update the four `answer_code` values in `questions.json` to the new ids (Agent 3's
file); (3) run both audits. The seven old river ids (`riv:mahana-nadi`, `riv:mamas`,
`riv:sapt`, `riv:balak`, `riv:luhit`, `riv:kolidam`, `riv:penner`) also disappear, but no
question uses them — checked across all 337 items.

`Siwalik Hills` was deliberately **not** respelled to `Shiwalik Hills` for this reason:
the spelling is in use in NCERT, and the quiz key `rng:siwalik-hills` would otherwise break
for no factual gain.

## 6. For Agent 3 — `data/meta/questions.json`

Not my file, so only the findings:

* `q059`, `q095`, `q130` still say **Port Blair**. The capital is now Sri Vijaya Puram
  (renamed September 2024). Either restate the stem or make the old name the distractor.
* `q001` describes Telangana as the **"29th state"**. That is true of 2014 but misleading
  in 2026: after the Jammu & Kashmir Reorganisation Act, 2019, India has **28 states and
  8 UTs**. `data/notes/states-notes.json` (my file) now carries that wording for
  `st_code: "36"` — the question's explanation should match it.
* `audit-data.py` rejects any question carrying a `pyq` tag, so nothing here should be
  labelled as a previous-year question without a upsc.gov.in check.

---

## 7. Two corrections to the audit report itself

1. **OPEC / UAE.** The report asks for the UAE (`ARE`) to be added to `opecplus.members`
   because "OPEC has 12 full members, not 11". That is out of date: the UAE announced its
   exit on 28 April 2026, effective 1 May 2026, and OPEC now has **11** full members. The
   existing 11-member list is correct and was **not** changed; only the note was rewritten
   so a reader can see why the UAE is missing. (Sources: WAM/wam.ae 28-04-2026; Reuters,
   AP, BBC, CNBC of the same date.)
2. **AU and Seychelles.** The report says the AU list is short by Mauritius and Seychelles.
   That was right — but the reason is not size. Natural Earth files both under continent
   `"Seven seas (open ocean)"`, so the continent-derived AU list skipped them even though
   both polygons exist. They are now added explicitly (`extra` in `BLOCS`) and the AU
   count is 55. The old note claiming Seychelles is "too small to draw" was wrong and has
   been replaced.

---

## 8. Known limitation to hand to whoever owns the boundary layer

`data/india-states.geojson` does not include Gilgit-Baltistan, so every layer clipped to
the India outline loses the Karakoram glaciers there: Baltoro, Biafo, Hispar, Batura,
Gondogoro, Sarpo Laggo and Rupal. They are in `NAMED_GLACIERS` and will attach
automatically if the outline is extended; until then the build logs them as unattached and
writes nothing for them. Siachen, Gangotri, Zemu and the other 14 are placed normally.

---

## 9. Validation

```
python3 scripts/audit-data.py
python3 scripts/audit-counts.py
```

With section 2 and section 3 of this patch applied, both pass with **0 failures**
(11 checks passed, 0 warnings in `audit-data.py`; 4 counts match in `audit-counts.py`).
Without them the four failures are exactly the three provenance counts and the ranges tag,
all in files this agent does not own.
