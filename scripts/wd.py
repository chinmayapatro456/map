"""Shared fetch helpers for the build scripts: Wikidata SPARQL and the Wikipedia
API, both with an on-disk cache so a re-run is cheap and repeatable."""
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

EP = 'https://query.wikidata.org/sparql'
WIKI = 'https://en.wikipedia.org/w/api.php'
UA = 'bharat-map-atlas/1.0 (build script)'
CACHE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                     'data', '.cache')


def _cache_path(url):
    key = re.sub(r'[^A-Za-z0-9]+', '_', url)[-160:]
    os.makedirs(CACHE, exist_ok=True)
    return os.path.join(CACHE, key)


def get(url, tries=5, pause=1.2):
    path = _cache_path(url)
    if os.path.exists(path):
        with open(path, encoding='utf-8') as fh:
            return fh.read()
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    for i in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                body = r.read().decode('utf-8')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write(body)
            time.sleep(pause)
            return body
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 502, 503) or i == tries - 1:
                raise
            time.sleep(8 * (i + 1))
    raise SystemExit('gave up on ' + url)


def sparql(q, tries=4):
    data = urllib.parse.urlencode({'query': q, 'format': 'json'}).encode()
    for i in range(tries):
        req = urllib.request.Request(EP, data=data, headers={
            'Accept': 'application/sparql-results+json',
            'User-Agent': UA,
            'Content-Type': 'application/x-www-form-urlencoded',
        })
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)['results']['bindings']
        except Exception as e:  # noqa: BLE001
            print('  sparql retry', i + 1, e)
            time.sleep(5 * (i + 1))
    raise SystemExit('SPARQL failed')


def val(row, key, default=None):
    cell = row.get(key)
    return cell['value'] if cell else default


def wiki_coords(titles):
    """titles: {key: [candidate article titles]} -> {key: (lon, lat, title)}."""
    out, pending = {}, {k: list(v) for k, v in titles.items()}
    while pending:
        batch = list(pending)[:40]
        query = '|'.join(pending[k][0] for k in batch)
        data = json.loads(get(WIKI + '?action=query&format=json&redirects=1'
                              '&prop=coordinates&colimit=max&titles=' +
                              urllib.parse.quote(query)))
        q = data.get('query') or {}
        norm = {n['from']: n['to'] for n in q.get('normalized', [])}
        redir = {n['from']: n['to'] for n in q.get('redirects', [])}
        by_title = {}
        for pg in (q.get('pages') or {}).values():
            if 'coordinates' in pg:
                c = pg['coordinates'][0]
                by_title[pg['title']] = (float(c['lon']), float(c['lat']), pg['title'])
        for key in batch:
            want = pending[key][0]
            for hop in (want, norm.get(want), redir.get(norm.get(want, want))):
                if hop and hop in by_title:
                    out[key] = by_title[hop]
                    break
            if key in out:
                pending.pop(key)
                continue
            pending[key].pop(0)
            if not pending[key]:
                pending.pop(key)
    return out


def wiki_field(titles, pattern):
    """titles: {key: article title} -> {key: float} for the first regex match."""
    out = {}
    keys = list(titles)
    for i in range(0, len(keys), 20):
        batch = keys[i:i + 20]
        query = '|'.join(titles[k] for k in batch)
        data = json.loads(get(WIKI + '?action=query&format=json&redirects=1'
                              '&prop=revisions&rvslots=main&rvprop=content&titles=' +
                              urllib.parse.quote(query)))
        for pg in ((data.get('query') or {}).get('pages') or {}).values():
            txt = (((pg.get('revisions') or [{}])[0].get('slots') or {})
                   .get('main', {}).get('*', ''))
            m = re.search(pattern, txt, re.I)
            if not m:
                continue
            for key in batch:
                if titles[key].replace('_', ' ') == pg.get('title'):
                    try:
                        out[key] = float(m.group(1).replace(',', ''))
                    except ValueError:
                        pass
    return out


def wiki_tables(page):
    import io
    import pandas as pd
    return pd.read_html(io.StringIO(get('https://en.wikipedia.org/wiki/' + page)))
