import json, sys, re, math
d = json.load(open(sys.argv[1]))
def dp(pts, eps):
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]; dx, dy = b[0]-a[0], b[1]-a[1]; L = math.hypot(dx, dy) or 1e-9
    i, m = 0, -1
    for k, p in enumerate(pts[1:-1], 1):
        dd = abs(dy*p[0] - dx*p[1] + b[0]*a[1] - b[1]*a[0]) / L
        if dd > m: i, m = k, dd
    return dp(pts[:i+1], eps)[:-1] + dp(pts[i:], eps) if m > eps else [a, b]
out = []
for l in d['lines']:
    pts = [tuple(map(float, s.split())) for s in l['d'][1:].split('L')]
    pts = dp(pts, 0.9)
    out.append(dict(c=l['c'], d='M' + 'L'.join(f"{x:.0f} {y:.0f}" for x, y in pts)))
print('lines chars', sum(len(x['d']) for x in out))
# cluster pins within 26px
pins = sorted(d['pins'], key=lambda p: -p['c'])
cl = []
for p in pins:
    for c in cl:
        if math.hypot(c['x'] - p['x'], c['y'] - p['y']) < 26: c['m'].append(p); break
    else: cl.append(dict(x=p['x'], y=p['y'], m=[p]))
for c in cl:
    print(len(c['m']), round(c['x']), round(c['y']), [(m['t'], m['c']) for m in c['m']])
json.dump(out, open(sys.argv[2], 'w'))
