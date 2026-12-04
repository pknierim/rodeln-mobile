import json, time, urllib.request, urllib.parse, sys
UA = "WinterrodelnMobile-DataSpike/0.1 (prototype PWA research; low-volume)"
API = "https://www.winterrodeln.org/mediawiki/api.php"
D = sys.argv[1]
members = [m['title'] for m in json.load(open(D + 'cat.json'))['query']['categorymembers']]
out = {}
for suffix in ['Rodelbahn.json', 'Landkarte.json']:
    titles = [f"{t}/{suffix}" for t in members]
    for i in range(0, len(titles), 50):
        q = urllib.parse.urlencode({'action': 'query', 'titles': '|'.join(titles[i:i+50]), 'prop': 'revisions|info',
             'rvprop': 'content|timestamp', 'rvslots': 'main', 'format': 'json', 'formatversion': 2})
        req = urllib.request.Request(API, data=q.encode(), headers={'User-Agent': UA})
        d = json.load(urllib.request.urlopen(req))
        for p in d['query']['pages']:
            out[p['title']] = None if p.get('missing') else {'ts': p['revisions'][0]['timestamp'], 'content': p['revisions'][0]['slots']['main']['content']}
        print(suffix, i, len(d['query']['pages']), file=sys.stderr)
        time.sleep(1.0)
json.dump(out, open(D + 'bulk.json', 'w'), ensure_ascii=False)
