import json, gzip, sys
D = sys.argv[1]
b = json.load(open(D + 'bulk.json')); reg = json.load(open(D + 'regions.json'))
idx, geo = [], {}
r5 = lambda c: [round(c[0], 5), round(c[1], 5)]
for k, v in b.items():
    if not v: continue
    t, kind = k.rsplit('/', 1); d = json.loads(v['content'])
    if kind == 'Rodelbahn.json':
        if not d.get('position') or d.get('show_in_overview') is False: continue
        top, bot = (d.get('top') or {}), (d.get('bottom') or {})
        idx.append({'t': t, 'p': r5([d['position']['longitude'], d['position']['latitude']]), 'r': reg.get(t, []),
            'len': d.get('length'), 'top': top.get('elevation'), 'bot': bot.get('elevation'), 'walk': d.get('walkup_time'),
            'light': d.get('nightlight_possible'), 'pt': d.get('public_transport'), 'lift': sorted({s['type'] for s in d.get('walkup_supports') or []}),
            'rent': d.get('sled_rental_direct'), 'diff': d.get('difficulty'), 'img': d.get('image'), 'wip': d.get('entry_under_construction')})
    else:
        geo[t] = {'type': 'FeatureCollection', 'features': [
            {'type': 'Feature', 'properties': f['properties'], 'geometry': {'type': f['geometry']['type'],
             'coordinates': r5(f['geometry']['coordinates']) if f['geometry']['type'] == 'Point' else [r5(c) for c in f['geometry']['coordinates']]}}
            for f in d['features']]}
def sz(o):
    s = json.dumps(o, ensure_ascii=False, separators=(',', ':')).encode(); return f"{len(s)//1024} KB raw / {len(gzip.compress(s, 9))//1024} KB gzip"
print('tracks index (', len(idx), 'tracks):', sz(idx))
print('all geometry (', len(geo), 'maps):', sz(geo))
print('full Rodelbahn.json bodies:', sz({k: json.loads(v['content']) for k, v in b.items() if v and k.endswith('Rodelbahn.json')}))
