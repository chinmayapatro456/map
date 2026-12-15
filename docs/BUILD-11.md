# Build 11 — the subcontinent's physical features, and the physical world

**Date:** 15 December 2026
**Scope:** the physical layers now cover the whole South Asian subcontinent instead
of India's outline; the World atlas gains seven physical layers; and the one thing
that could not be sourced — named ocean trenches — is shipped as what it is.

---

## Part A — the subcontinent, not just India

Every physical layer used to be cut to India's national outline, which meant the
Indus stopped at the border, the Ganga and Brahmaputra arrived from nowhere, and
Everest was outside the frame. The clip is now the subcontinent window — 60–99°E,
5–40°N — so the basin, the Himalayan arc and Tibet are inside one frame.

| Layer | Before | Now | What changed |
|---|---|---|---|
| Rivers | 43 features, India only | **89**, one per river | Indus (2,719 km in the window), Ganga (3,608), Brahmaputra (1,948), Sutlej (1,364), and the Tibetan headwaters |
| Ranges & plateaus | 17 | **29** | Himalaya, Karakoram, Pamir, Hindu Kush, Kunlun, Tibetan plateau, Sulaiman, Arakan Yoma |
| Glaciers & icefields | 131 | **344** | Karakoram and the Tibetan ice fields are now inside the clip |
| Peaks | 49, India only | **88** | Everest 8,848, K2 8,611, Kangchenjunga 8,586, Dhaulagiri, Nanga Parbat, Namcha Barwa, Tirich Mir |
| Physiographic zones | 10 | **12** | Thar, Ganga plain, Indus and Ganga deltas, Deccan, Chota Nagpur, Kathiawar, Malabar, Coromandel, Rigestan, Sundarbans, Vale of Kashmir |
| Seas, gulfs & straits | 10 | **11** | the Gulf of Oman joins the list |
| **Lakes** | — | **56** | new layer |

Three decisions worth stating:

* **A window, not a curated country list.** The window is the honest unit here: a
  river does not stop at a border, and a range is a range whether or not it is
  inside one. The cost is that the eastern edge also reaches the Irrawaddy and the
  Salween, which are drawn because they are inside the window, and the provenance
  record says so.
* **Physiographic zones are whitelisted by name.** The window also reaches the
  Taklimakan, the Malay peninsula and the Turan lowland. Those are *inside* the
  window and *outside* South Asia, so the layer keeps a named list of South Asian
  zones rather than drawing whatever overlaps.
* **Lakes needed a curated supplement.** Natural Earth carries only the largest
  water bodies and does not carry Wular, Chilika, Sambhar, Loktak or Vembanad at
  all. The layer ships 32 Natural Earth polygons (Tibet included) plus 24 lakes a
  syllabus names, as points from their published locations, flagged `approx` —
  a point marks the lake, not its shore.

## Part B — the physical world

Seven new layers in a **Physical features** group in the World drawer. Each is
lazy, appears in World mode only, and is fetched the first time its box is ticked.

| Layer | Features | Source |
|---|---|---|
| Rivers | 449 | Natural Earth 1:50m, rank 1–8 |
| Lakes | 420 | Natural Earth 1:10m, the 420 largest named |
| Peaks | 644 | Natural Earth 1:10m elevation points; labels above 6,000 m |
| **Volcanoes** | 1,215 | Smithsonian Global Volcanism Program, Holocene catalogue (snapshot 3 May 2026) |
| Seas, gulfs & bays | 199 | Natural Earth 1:10m marine polygons |
| Straits & channels | 73 | Natural Earth 1:10m marine polygons |
| **Ocean deeps (7,000 m+)** | 59 | Natural Earth 1:10m bathymetry |

The volcano popup prints the type, the height and the last eruption, with a
negative year read as BCE. The World legend now merges these layers with the
choropleth card, so a reader who has rivers and volcanoes on gets one key, not two.

### On trenches

Natural Earth names seas, gulfs, bays and straits — and names no trench anywhere.
What it does carry is bathymetry, so the deepest layer is **everything below
7,000 m**, which is where the Mariana, Tonga, Kermadec, Puerto Rico and Java
trenches lie. The layer is labelled as a depth band, not as a list of trenches,
because a depth contour is not a trench boundary and this atlas does not draw what
it cannot cite.

## Search

The index grew to 5,205 entries and is still fetched after first paint. Added:
56 lakes, 1,215 volcanoes, 199 seas and gulfs, 73 straits — plus the subcontinent
rivers, ranges and peaks, which grew with the layers. World peaks are **not**
indexed: 644 entries of a boot-time file for names the map already labels above
6,000 m was a poor trade, and Everest and K2 are indexed as subcontinent peaks.

Try: "Everest" → `Mount Everest · Peak · 8,848 m`; "Chilika" → the lake and the
Ramsar site; "Vesuvius" → `Volcano · Italy · Stratovolcano · 1,281 m`.

## Checks

```
python3 scripts/audit-data.py     14 checks passed, 0 failures
python3 scripts/audit-counts.py   20 counts match the data
```

`audit-data.py` now accepts a search entry that points at a World-drawer layer
(those rows are `data-world-layer`, and the index names them with a `w-` prefix so
the two spaces cannot collide).

Headless-browser pass (local static server, stub basemap style), no console errors:

* the Physical preset turns rivers, lakes and peaks on and the group counts follow;
* the legend reads "Rivers … clipped to the subcontinent" and carries the lakes key;
* "Everest" finds the peak with its height; "Chilika" finds the curated lake point;
* the World drawer carries seven physical rows; volcanoes, rivers and deeps paint,
  and the World legend merges their keys with the choropleth card;
* "Vesuvius" finds the volcano; returning to Explore hides the world layers.

## Rebuilding

```
# the subcontinent clip
python3 scripts/build-rivers.py /path/ne_10m_rivers_lake_centerlines.geojson --extent subcontinent
python3 scripts/build-extra-layers.py --src /tmp/ne --only ranges,glaciers --extent subcontinent
python3 scripts/build-parity-layers.py --src /tmp/ne --only peaks,physiography,maritime --extent subcontinent

# the world, and the subcontinent's lakes
python3 scripts/build-world-physical.py --src /tmp/ne
```

`--extent india` is still the default, so the India-only build remains
reproducible with the same scripts.
