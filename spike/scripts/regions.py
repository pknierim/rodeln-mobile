import json, re, sys, time, urllib.request, urllib.parse
UA = "WinterrodelnMobile-DataSpike/0.1 (prototype PWA research; low-volume)"
API = "https://www.winterrodeln.org/mediawiki/api.php"
D = sys.argv[1]
members = {m['title'] for m in json.load(open(D + 'cat.json'))['query']['categorymembers']}
seen = {}
for page in ['Nordtirol', 'Osttirol', 'Südtirol', 'Vorarlberg', 'Schweiz', 'Steiermark', 'Niederösterreich', 'Oberösterreich', 'Salzburg', 'Kärnten', 'Liechtenstein']:
    q = urllib.parse.urlencode({'action': 'parse', 'page': page, 'prop': 'text|links', 'format': 'json', 'formatversion': 2})
    d = json.load(urllib.request.urlopen(urllib.request.Request(API + '?' + q, headers={'User-Agent': UA})))
    if 'error' in d: print(page, d['error']['code']); continue
    html = d['parse']['text']
    titles = {urllib.parse.unquote(t).replace('_', ' ') for t in re.findall(r'href="/wiki/([^"#?]+)"', html)}
    tracks = titles & members
    for t in tracks: seen.setdefault(t, []).append(page)
    print(f"{page}: {len(tracks)} tracks | tables: {html.count('<table')}")
    time.sleep(1)
print('assigned:', len(seen), 'of', len(members), '| multi-region:', sum(1 for v in seen.values() if len(v) > 1))
print('unassigned sample:', sorted(members - seen.keys())[:15])
json.dump(seen, open(D + 'regions.json', 'w'), ensure_ascii=False)
