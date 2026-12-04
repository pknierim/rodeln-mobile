import json, re, math, sys
R = sys.argv[1]  # spike/raw dir
b = json.load(open(R + 'bulk.json')); reg = json.load(open(R + 'regions.json'))
wfs = open(R + 'wfs-sledrun.xml', encoding='utf-8').read()
g = lambda x, t: (re.search(f'<ms:{t}>(.*?)</ms:{t}>', x, re.S) or [None, None])[1]
cond = {g(x, 'page_title'): (int(g(x, 'condition') or 0), g(x, 'date_report'), g(x, 'author_name'), g(x, 'page_id')) for x in re.findall(r'<ms:sledrun fid.*?</ms:sledrun>', wfs, re.S)}
feed = open(R + 'feed_feed_berichte_alle.xml', encoding='utf-8').read()
reps = {}
for m in re.finditer(r'<wr:report ([^>]*)>(.*?)</wr:report>', feed, re.S):
    a = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1))); reps.setdefault(a['page_title'], []).append((a['date_report'], a['condition'], a['author_name'], m.group(2)[:140]))
me = (11.3933, 47.2683)  # Innsbruck centre
def dist(p): 
    dx = (p[0]-me[0]) * 111.32 * math.cos(math.radians(47.27)); dy = (p[1]-me[1]) * 110.57; return math.hypot(dx, dy)
rows = []
for k, v in b.items():
    if not v or not k.endswith('/Rodelbahn.json'): continue
    t = k[:-15]; d = json.loads(v['content'])
    if not d.get('position') or d.get('show_in_overview') is False: continue
    p = (d['position']['longitude'], d['position']['latitude'])
    if not (11.15 < p[0] < 11.62 and 47.05 < p[1] < 47.42): continue
    c = cond.get(t, (0, None, None, None))
    top, bot = (d.get('top') or {}).get('elevation'), (d.get('bottom') or {}).get('elevation')
    rows.append(dict(t=t, km=round(dist(p), 1), p=p, c=c[0], date=c[1], len=d.get('length'), drop=(top - bot) if top and bot else None, walk=d.get('walkup_time'),
        light=d.get('nightlight_possible'), pt=d.get('public_transport'), lift=[s['type'] for s in d.get('walkup_supports') or []], rent=d.get('sled_rental_direct'),
        diff=d.get('difficulty'), aval=d.get('avalanches'), wip=d.get('entry_under_construction'), reg=reg.get(t), nrep=len(reps.get(t, []))))
rows.sort(key=lambda r: r['km'])
for r in rows: print(json.dumps(r, ensure_ascii=False))
print(len(rows), 'tracks in box')
print('--- reports for tracks in box:')
for t in [r['t'] for r in rows if r['t'] in reps]:
    for x in reps[t][:3]: print(' ', t, x)
