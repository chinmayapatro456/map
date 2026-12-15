#!/usr/bin/env python3
"""Validate the atlas data. Exit code 0 = everything consistent.

    python3 scripts/audit-data.py            # full report
    python3 scripts/audit-data.py --quiet    # failures only

What it checks
--------------
boundaries   one st_code per state/UT, one globally unique dt_code per district,
             per-state counts matching the files, coordinates inside the India
             window, GeoJSON under the 2 MB budget
notes        every st_code has a complete study-notes record; every district-notes
             key resolves to a district that exists in this build
questions    unique ids, required fields, a resolvable answer_code, and no answer
             keyed on a name instead of a code
provenance   every live layer has a source, licence, retrieval date and vintage, and
             its declared `count` matches the file on disk
derived      the search index covers every state and district, and every entry in it
             points at a layer, a code or a coordinate the atlas can actually use

This is the check that has to fail loudly when a future edit breaks a key, because a
broken key does not throw — it silently shows the wrong notes for a district.
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUIET = "--quiet" in sys.argv

fails, warns, passes = [], [], []


def ok(msg):
    passes.append(msg)
    if not QUIET:
        print(f"  ok    {msg}")


def fail(msg):
    fails.append(msg)
    print(f"  FAIL  {msg}")


def warn(msg):
    warns.append(msg)
    if not QUIET:
        print(f"  warn  {msg}")


def load(rel, default=None):
    path = os.path.join(ROOT, rel)
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def walk_coords(c, out):
    if isinstance(c, (int, float)):
        return
    if c and isinstance(c[0], (int, float)):
        out.append(c)
        return
    for part in c:
        walk_coords(part, out)


def main():
    os.chdir(ROOT)

    # ---------------------------------------------------------------- boundaries
    states = load("data/india-states.geojson")
    index = load("data/districts/_index.json", [])
    notes = load("data/notes/states-notes.json", {})
    indicators = load("data/meta/indicators.json", {})
    registry = load("data/meta/district-codes.json", {})

    if not states or len(states.get("features", [])) != 36:
        fail(f"india-states.geojson should hold 36 state/UT features, found {len(states.get('features', []) if states else 0)}")
    else:
        ok("india-states.geojson holds 36 state/UT features")

    st_codes = [str(f["properties"].get("st_code", "")) for f in states["features"]]
    if len(set(st_codes)) != len(st_codes):
        fail("duplicate st_code in india-states.geojson")
    else:
        ok("st_code unique across the 36 states/UTs")

    if set(st_codes) != set(indicators):
        fail(f"indicators.json st_codes differ from boundaries: {sorted(set(st_codes) ^ set(indicators))}")
    else:
        ok("every st_code has an indicators record")

    # district files
    total_districts = 0
    all_codes = {}
    for entry in index:
        path = os.path.join("data", "districts", entry["file"])
        if not os.path.exists(path):
            fail(f"missing district file {entry['file']}")
            continue
        size_mb = os.path.getsize(path) / 1e6
        if size_mb > 2:
            fail(f"{entry['file']} is {size_mb:.1f} MB, over the 2 MB budget")
        geo = load(path)
        feats = geo.get("features", [])
        total_districts += len(feats)
        if len(feats) != entry["districts"]:
            fail(f"{entry['file']}: _index says {entry['districts']} districts, file has {len(feats)}")
        for f in feats:
            p = f["properties"]
            code = str(p.get("dt_code", ""))
            name = p.get("district")
            if not code or code == "0":
                fail(f"{entry['file']}: district {name!r} has no dt_code")
                continue
            if code in all_codes:
                fail(f"dt_code {code} used twice: {all_codes[code]!r} and {name!r}")
            all_codes[code] = name
            if str(p.get("st_code", "")) != entry["st_code"]:
                fail(f"{entry['file']}: {name!r} carries st_code {p.get('st_code')!r}, expected {entry['st_code']!r}")
            coords = []
            walk_coords(f["geometry"]["coordinates"], coords)
            for lon, lat in coords:
                if not (66.0 <= lon <= 98.5 and 5.0 <= lat <= 38.5):
                    fail(f"{name!r} has a coordinate outside the India window: {lon},{lat}")
                    break
    ok(f"{total_districts} districts in {len(index)} files, all keys unique")
    if registry and set(registry) != set(all_codes):
        fail(f"district-codes.json registry ({len(registry)}) differs from the district files ({len(all_codes)})")
    elif registry:
        ok("district-codes.json registry matches the district files")

    if os.path.getsize("data/india-states.geojson") / 1e6 > 2:
        fail("india-states.geojson is over the 2 MB budget")

    # --------------------------------------------------------------------- notes
    required = ("name", "capital", "zone", "drainage", "forest", "exam_notes", "heritage_sites")
    missing = []
    thin = []
    for code in sorted(indicators):
        rec = notes.get(code)
        if not rec:
            missing.append(code)
            continue
        gaps = [k for k in required if not rec.get(k)]
        if gaps:
            missing.append(f"{code}({','.join(gaps)})")
        elif len(rec.get("exam_notes") or []) < 3:
            thin.append(f"{code}:{len(rec['exam_notes'])}")
    if missing:
        fail(f"states-notes.json incomplete for: {', '.join(missing)}")
    else:
        ok("states-notes.json complete for all 36 states/UTs (7 fields, >=3 exam notes)")
    if thin:
        warn(f"states with fewer than 3 exam_notes: {', '.join(thin)}")

    # ------------------------------------------------------- border neighbours
    # The dossier prints a state's neighbours from these two files, and a
    # published audit of a comparable atlas caught a landlocked state shown as
    # "Island / Coastal" because its border array was empty. So: every unit must
    # carry a derived list, the list must agree with the border file that holds
    # the shared lengths, and `island` must be true only for the two island UTs.
    borders = load("data/meta/borders.json", {}).get("states", {})
    no_border = []
    disagree = []
    for code in sorted(indicators):
        rec = notes.get(code) or {}
        derived = rec.get("border_states")
        if derived is None:
            no_border.append(code)
            continue
        shipped = sorted(n.get("name") for n in (borders.get(code) or {}).get("neighbours") or [])
        if sorted(derived) != shipped:
            disagree.append(f"{code}: notes {sorted(derived)} / borders {shipped}")
        if rec.get("island") and code not in ("35", "31"):
            disagree.append(f"{code}: marked island but it has land neighbours")
    if no_border:
        fail(f"states-notes.json has no border_states for: {', '.join(no_border)} "
             f"(run scripts/build-border-states.py)")
    elif disagree:
        for d in disagree[:6]:
            fail(f"border mismatch {d}")
    else:
        ok("border_states in states-notes.json agrees with borders.json for all 36 states/UTs")

    for code, rec in notes.items():
        if code == "_meta":
            continue
        if rec.get("name") != next((e["name"] for e in index if e["st_code"] == code), None):
            warn(f"notes name for {code} ({rec.get('name')!r}) differs from the boundary name")

    # district notes
    dnotes = load("data/notes/districts-notes.json")
    if dnotes:
        dnotes = {k: v for k, v in dnotes.items() if k != "_meta"}
        unknown = [k for k in dnotes if k not in all_codes]
        if unknown:
            fail(f"districts-notes.json has {len(unknown)} keys that are not districts in this build: {unknown[:5]}")
        else:
            ok(f"districts-notes.json: {len(dnotes)} notes, every key resolves to a district")
        for code, rec in dnotes.items():
            if not rec.get("notes"):
                fail(f"district note {code} has no notes")
            if not rec.get("source"):
                warn(f"district note {code} carries no source")
    else:
        warn("data/notes/districts-notes.json not present")

    # ----------------------------------------------------------------- questions
    questions = load("data/meta/questions.json")
    feature_ids = load("data/meta/feature-ids.json", {})
    iso3 = {f["properties"].get("iso3") for f in (load("data/world/countries.geojson", {}) or {}).get("features", [])}
    if questions:
        qs = questions.get("questions", questions) if isinstance(questions, dict) else questions
        seen = set()
        bad = []
        types = {"map-click", "identify-highlighted", "name-it", "locate-in-region",
                 "order", "pairs"}
        for q in qs:
            qid = q.get("id")
            if not qid:
                bad.append("question without an id")
                continue
            if qid in seen:
                bad.append(f"duplicate question id {qid}")
            seen.add(qid)
            for field in ("type", "question", "answer_code", "level", "explain", "tags", "source"):
                if not q.get(field):
                    bad.append(f"{qid}: missing {field}")
            if q.get("type") and q["type"] not in types:
                bad.append(f"{qid}: unknown type {q['type']!r}")
            code = str(q.get("answer_code") or "")
            if code:
                resolvable = (
                    code in all_codes
                    or code in set(st_codes)
                    or code in iso3
                    or code in feature_ids
                    or re.fullmatch(r"[A-Z]{3}", code) is not None
                )
                if not resolvable:
                    bad.append(f"{qid}: answer_code {code!r} does not resolve to a state, district, country or feature id")
            if q.get("pyq"):
                bad.append(f"{qid}: carries a pyq tag — PYQ links must be verified against upsc.gov.in first")
            # the two multi-feature types carry their own answer key
            if q.get("type") == "order":
                order = q.get("answer_order") or []
                if len(order) < 2:
                    bad.append(f"{qid}: order question without an answer_order of 2+ codes")
                for c in order:
                    if str(c) not in feature_ids and str(c) not in all_codes and str(c) not in set(st_codes):
                        bad.append(f"{qid}: answer_order code {c!r} does not resolve")
                opts = q.get("options") or []
                if len(opts) != len(order):
                    bad.append(f"{qid}: {len(opts)} options for an order of {len(order)}")
            if q.get("type") == "pairs":
                pairs = q.get("pairs") or []
                if len(pairs) < 2:
                    bad.append(f"{qid}: pairs question with {len(pairs)} pairs")
                right = sum(1 for p in pairs if p.get("ok"))
                if q.get("answer_count") != right:
                    bad.append(f"{qid}: answer_count {q.get('answer_count')!r} but {right} pairs are marked ok")
                for p in pairs:
                    c = str(p.get("code"))
                    if c not in feature_ids and c not in all_codes and c not in set(st_codes):
                        bad.append(f"{qid}: pair code {c!r} does not resolve")
        if bad:
            for b in bad[:25]:
                fail(b)
            if len(bad) > 25:
                fail(f"... and {len(bad) - 25} more question problems")
        else:
            ok(f"{len(qs)} questions: ids unique, required fields present, every answer_code resolves, no name-keyed answers")
    else:
        warn("data/meta/questions.json not present")

    # ---------------------------------------------------------------- provenance
    prov = load("data/meta/provenance.json")
    if not prov:
        fail("data/meta/provenance.json missing")
    else:
        layers = prov.get("layers", {})
        live = {k: v for k, v in layers.items() if v.get("status") == "live"}
        for key, rec in layers.items():
            if rec.get("status") == "live":
                for field in ("source", "source_url", "licence", "retrieved", "vintage"):
                    if not rec.get(field):
                        fail(f"provenance[{key}] has no {field}")
            for rel in rec.get("files") or []:
                if "*" in rel:
                    continue
                if not os.path.exists(rel):
                    fail(f"provenance[{key}] points at a missing file: {rel}")
        ok(f"provenance.json: {len(live)} live layers, each with source, licence, retrieval date and vintage")

        # declared counts vs the files on disk
        checks = [
            ("boundaries-states", "data/india-states.geojson", lambda d: len(d["features"])),
            ("rivers", "data/themes/rivers.geojson", lambda d: len(d["features"])),
            ("ranges", "data/themes/ranges.geojson", lambda d: len(d["features"])),
            ("glaciers", "data/themes/glaciers.geojson", lambda d: len(d["features"])),
            ("highways", "data/themes/highways.geojson", lambda d: len(d["features"])),
            ("parks", "data/themes/parks.geojson", lambda d: len(d["features"])),
            ("ramsar", "data/themes/ramsar.geojson", lambda d: len(d["features"])),
            ("world-countries", "data/world/countries.geojson", lambda d: len(d["features"])),
        ]
        for key, path, counter in checks:
            rec = layers.get(key) or {}
            if rec.get("count") is None or not os.path.exists(path):
                continue
            actual = counter(load(path))
            if actual != rec["count"]:
                fail(f"provenance[{key}].count says {rec['count']}, file holds {actual}")
        ok("provenance counts match the feature counts on disk")

        drec = layers.get("boundaries-districts") or {}
        if drec.get("count") not in (None, total_districts):
            fail(f"provenance[boundaries-districts].count says {drec['count']}, files hold {total_districts}")

    # ------------------------------------------------------------------- derived
    # The index is a superset now: states and districts, plus rivers, ranges, parks,
    # Ramsar sites, heritage pins, world countries and blocs (Agent 4's universal
    # search). So the check is "nothing is missing", not "the length is exactly".
    search = load("data/meta/search-index.json", [])
    by_type = {}
    for e in search:
        by_type.setdefault(e.get("type"), []).append(e)

    state_index = load("data/districts/_index.json", [])
    want_states = {e["name"] for e in state_index}
    got_states = {e["name"] for e in by_type.get("state", [])}
    missing_states = want_states - got_states
    if missing_states:
        fail(f"search-index.json is missing {len(missing_states)} states/UTs, e.g. {sorted(missing_states)[:3]}")
    else:
        ok(f"search-index.json carries all {len(want_states)} states/UTs")

    want_districts = set()
    for e in state_index:
        geo = load("data/districts/" + e["file"], {"features": []})
        for f in geo["features"]:
            want_districts.add((e["name"], f["properties"]["district"]))
    got_districts = {(e.get("state"), e["name"]) for e in by_type.get("district", [])}
    missing_districts = want_districts - got_districts
    if missing_districts:
        fail(
            f"search-index.json is missing {len(missing_districts)} districts, e.g. "
            f"{sorted(missing_districts)[:3]}"
        )
    else:
        ok(f"search-index.json carries all {len(want_districts)} districts")

    # an entry with neither a bbox nor a centre cannot be flown to; one with a
    # `layer` that the layer drawer does not have cannot be switched on
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
    # a search result may point at an Explore checkbox or at one of the UPSC
    # overlay rows, which carry data-upsc-layer instead
    layer_keys = set(re.findall(r'data-layer="([a-z-]+)"', html))
    layer_keys |= set(re.findall(r'data-upsc-layer="([a-z-]+)"', html))
    # the World drawer's physical layers are data-world-layer, and the search index
    # names them with a w- prefix so the two spaces cannot collide
    layer_keys |= {'w-' + k for k in re.findall(r'data-world-layer="([a-z-]+)"', html)}
    # the UPSC rows are generated at runtime from the module's own catalog, so
    # its keys count as switches even though index.html does not carry them
    upsc_src = open(os.path.join(ROOT, "assets/js/upsc-layers.js"), encoding="utf-8").read()
    catalog = upsc_src.split("export const UPSC_LAYERS = {", 1)
    if len(catalog) == 2:
        body = catalog[1].split("\n};", 1)[0]
        layer_keys |= set(re.findall(r"\n  '?([a-z-]+)'?: \{", body))
    blind = [e for e in search if not e.get("bbox") and not e.get("center")]
    if blind:
        fail(f"{len(blind)} search entries have no bbox and no centre, e.g. {[e['name'] for e in blind[:3]]}")
    stray = [e for e in search if e.get("layer") and e["layer"] not in layer_keys]
    if stray:
        fail(f"{len(stray)} search entries point at a layer with no checkbox, e.g. {[e['name'] for e in stray[:3]]}")
    else:
        ok("every search entry can be flown to and every layer it names has a checkbox")

    counts = ", ".join(f"{len(v)} {k}" for k, v in sorted(by_type.items(), key=lambda kv: str(kv[0])))
    ok(f"search-index.json holds {len(search)} entries ({counts})")

    # -------------------------------------------------------------------- report
    print()
    print(f"{len(passes)} checks passed, {len(warns)} warnings, {len(fails)} failures")
    if fails:
        print("\nFAILURES")
        for f in fails:
            print("  -", f)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
