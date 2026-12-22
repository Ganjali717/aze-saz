#!/usr/bin/env python3
"""Snapshots of every public API endpoint on the sample seed (audit, EM
2026-12-22). Usage: snapshot_api.py BASE_URL OUT_DIR. The API must run in
memory mode (no database): `APP_ENV=development api serve`.

Each answer is stored as pretty JSON with sorted keys, so a later run can
be compared with `diff -r`. Volatile parts (signed URL expiries, build
version) are masked."""
import json, os, re, sys, urllib.request, urllib.error

base, out = sys.argv[1].rstrip('/'), sys.argv[2]
os.makedirs(out, exist_ok=True)

def get(path):
    try:
        with urllib.request.urlopen(base + '/api/v1' + path, timeout=20) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()

def mask(v):
    if isinstance(v, dict):
        return {k: ('***' if k in ('version', 'commit', 'builtAt') else mask(x)) for k, x in v.items()}
    if isinstance(v, list):
        return [mask(x) for x in v]
    if isinstance(v, str):
        return re.sub(r'([?&](exp|sig|token)=)[^&"]+', r'\1***', v)
    return v

def save(path, status, body):
    name = re.sub(r'[^a-z0-9]+', '_', path.lower()).strip('_') or 'root'
    try:
        data = mask(json.loads(body))
    except Exception:
        data = {'_raw_bytes': len(body)}
    with open(os.path.join(out, name + '.json'), 'w', encoding='utf-8') as f:
        json.dump({'status': status, 'body': data}, f, ensure_ascii=False, indent=1, sort_keys=True)
    return data

lists = {
    'ashiqs': ['poems', 'havas', 'media', 'publications', 'sources'],
    'havas': ['recordings', 'notations', 'poems', 'publications', 'sources'],
    'poems': [], 'publications': [], 'media': [], 'places': [], 'archive': [],
    'lessons': [], 'news': [], 'instruments': [],
}
for p in ['/health', '/meta', '/site', '/home', '/lineage', '/notations', '/glossary', '/images',
          '/search?q=g%C3%B6y%C3%A7%C9%99', '/search?q=a', '/search?q=', '/publications/export',
          '/pages/teqdim', '/pages/elaqe', '/ashiqs/does-not-exist', '/ashiqs?limit=1000', '/ashiqs?cursor=bad']:
    st, b = get(p)
    save(p, st, b)
for coll, subs in lists.items():
    st, b = get('/' + coll)
    data = save('/' + coll, st, b)
    items = data.get('items', data) if isinstance(data, dict) else data
    slugs = []
    if isinstance(items, list):
        for it in items[:3]:
            if isinstance(it, dict) and (it.get('slug') or it.get('id')):
                slugs.append(it.get('slug') or it.get('id'))
    for s in slugs:
        st, b = get(f'/{coll}/{s}')
        save(f'/{coll}/{s}', st, b)
        for sub in subs:
            st, b = get(f'/{coll}/{s}/{sub}')
            save(f'/{coll}/{s}/{sub}', st, b)
print(len(os.listdir(out)), 'snapshots in', out)
