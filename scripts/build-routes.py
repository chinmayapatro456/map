#!/usr/bin/env python3
"""Generate the real paths the atlas answers on, one stub page per view.

    python3 scripts/build-routes.py            # write the stubs
    python3 scripts/build-routes.py --dry-run  # list them, write nothing

Why
---
GitHub Pages serves files, not routes, so `#/economy?map=rice_production` was
the only shareable address a thematic map had. A hash is invisible to search
engines and it looks like a state, not a place.

This writes a real page per view — `/economy/rice-production/index.html` — with
the map's own title and blurb in the markup, a canonical link and a redirect
into the atlas. Two things come out of that:

  * a link a person can read and send: /economy/rice-production
  * something for a crawler to index, with the description in the HTML rather
    than in a script

The pages are generated, never edited by hand. `router.fromPath()` is the
reader; `404.html` is the fallback for a path that has no stub (a state slug
that changed, say), so the two must stay in step.
"""

import argparse
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRY = "--dry-run" in sys.argv

SITE = "Bharat Map"

PAGE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{title}</title>
<meta name="description" content="{description}" />
<link rel="canonical" href="{canonical}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="{site}" />
<meta property="og:title" content="{title}" />
<meta property="og:description" content="{description}" />
<meta name="robots" content="index,follow" />
<link rel="icon" href="{up}assets/icons/icon-192.png" />
<style>
  :root {{ color-scheme: light dark; }}
  body {{ margin:0; min-height:100vh; display:grid; place-items:center; background:#fdf8ee;
         color:#2a2119; font:16px/1.65 "DM Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }}
  main {{ max-width: 34rem; padding: 28px; }}
  h1 {{ font-size: 1.6rem; margin: 0 0 6px; letter-spacing: -.01em; }}
  .eyebrow {{ margin:0 0 4px; font-size:.72rem; letter-spacing:.1em; text-transform:uppercase; color:#9a5b18; font-weight:700; }}
  p {{ margin: 0 0 14px; }}
  a.go {{ display:inline-block; background:#9a5b18; color:#fff; text-decoration:none;
         padding:10px 16px; border-radius:10px; font-weight:600; }}
  small {{ color:#7b6a52; display:block; margin-top:18px; }}
</style>
<meta http-equiv="refresh" content="0; url={target}" />
</head>
<body>
<main>
  <p class="eyebrow">{eyebrow}</p>
  <h1>{heading}</h1>
  <p>{description}</p>
  <a class="go" href="{target}">Open it in the atlas</a>
  <small>You are being taken to the interactive map. If nothing happens,
  <a href="{target}">follow this link</a>.</small>
</main>
</body>
</html>
"""


def esc(text):
    return (
        str(text or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def slugify(value):
    return re.sub(r"[^a-z0-9]+", "-", str(value or "").lower()).strip("-")


def write(rel_path, html):
    path = os.path.join(ROOT, rel_path)
    if DRY:
        print("  would write " + rel_path)
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(html)


def depth(rel_path):
    return "../" * rel_path.count("/")


def main():
    catalog = json.load(open(os.path.join(ROOT, "data/meta/catalog.json"), encoding="utf-8"))
    index = json.load(open(os.path.join(ROOT, "data/districts/_index.json"), encoding="utf-8"))

    pages = 0

    # one page per thematic map: /economy/rice-production
    for m in catalog.get("maps", []):
        if m.get("kind") == "unavailable":
            continue
        slug = slugify(m["id"])
        rel = f"{m['mode']}/{slug}/index.html"
        hash_target = f"#/{m['mode']}?map={m['id']}"
        description = m.get("blurb") or m.get("note") or ""
        description = " ".join(description.split())[:300]
        write(
            rel,
            PAGE.format(
                title=f"{esc(m['title'])} — {SITE}",
                description=esc(description),
                canonical=f"/{m['mode']}/{slug}/",
                site=SITE,
                up=depth(rel),
                eyebrow=f"{m['mode']} · thematic map",
                heading=esc(m["title"]),
                target=depth(rel) + hash_target,
            ),
        )
        pages += 1

    # one page per state / UT: /explore/kerala
    notes_path = os.path.join(ROOT, "data/notes/states-notes.json")
    notes = json.load(open(notes_path, encoding="utf-8")) if os.path.exists(notes_path) else {}
    for entry in index:
        slug = entry.get("slug") or slugify(entry["name"])
        rel = f"explore/{slug}/index.html"
        rec = notes.get(entry.get("st_code")) or {}
        capital = rec.get("capital") or ""
        districts = rec.get("districts") or entry.get("districts") or ""
        bits = [f"{entry['name']} in the Bharat Map atlas: boundaries, districts"]
        if capital:
            bits.append(f"capital {capital}")
        if districts:
            bits.append(f"{districts} districts")
        bits.append("drainage, physiography and exam notes")
        description = ", ".join(bits) + "."
        write(
            rel,
            PAGE.format(
                title=f"{esc(entry['name'])} — {SITE}",
                description=esc(description),
                canonical=f"/explore/{slug}/",
                site=SITE,
                up=depth(rel),
                eyebrow="Explore · state / UT",
                heading=esc(entry["name"]),
                target=depth(rel) + f"#/explore?s={slug}",
            ),
        )
        pages += 1

    print(f"  {pages} route pages {'listed' if DRY else 'written'}")


if __name__ == "__main__":
    main()
