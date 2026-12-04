"""Render winter basemaps (overview + pitched-detail ground) from Terrarium DEM + OSM, and overlay coordinates."""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

DL, RAW, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

def gX(lon, z): return (lon + 180) / 360 * 256 * 2 ** z
def gY(lat, z): return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 256 * 2 ** z
def hexc(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float32)

# ---------- DEM ----------
def load_dem(sub, z):
    files = [f for f in os.listdir(f"{DL}/dem/{sub}") if f.endswith('.png')]
    xs = sorted({int(f.split('_')[1]) for f in files}); ys = sorted({int(f.split('_')[2][:-4]) for f in files})
    A = np.zeros((len(ys) * 256, len(xs) * 256), np.float32)
    for f in files:
        _, x, y = f[:-4].split('_'); x, y = int(x), int(y)
        im = np.asarray(Image.open(f"{DL}/dem/{sub}/{f}").convert('RGB')).astype(np.float32)
        A[(y - ys[0]) * 256:(y - ys[0] + 1) * 256, (x - xs[0]) * 256:(x - xs[0] + 1) * 256] = im[..., 0] * 256 + im[..., 1] + im[..., 2] / 256 - 32768
    return A, xs[0] * 256, ys[0] * 256

def sample(A, ox, oy, gx, gy):
    x = np.clip(gx - ox, 0, A.shape[1] - 1.001); y = np.clip(gy - oy, 0, A.shape[0] - 1.001)
    x0 = x.astype(int); y0 = y.astype(int); fx = x - x0; fy = y - y0
    return (A[y0, x0] * (1 - fx) * (1 - fy) + A[y0, x0 + 1] * fx * (1 - fy) + A[y0 + 1, x0] * (1 - fx) * fy + A[y0 + 1, x0 + 1] * fx * fy)

def blur(a, r):
    if r < 1: return a
    k = np.ones(2 * r + 1, np.float32) / (2 * r + 1)
    a = np.apply_along_axis(lambda m: np.convolve(m, k, 'same'), 0, a)
    return np.apply_along_axis(lambda m: np.convolve(m, k, 'same'), 1, a)

def hillshade(E, mpx, zf):
    dy, dx = np.gradient(E * zf, mpx)
    slope = np.arctan(np.hypot(dx, dy)); aspect = np.arctan2(dy, -dx)
    def hs(az, alt):
        azr = math.radians(360 - az + 90); zen = math.radians(90 - alt)
        return np.clip(math.cos(zen) * np.cos(slope) + math.sin(zen) * np.sin(slope) * np.cos(azr - aspect), 0, 1)
    return 0.6 * hs(315, 42) + 0.2 * hs(270, 50) + 0.2 * hs(0, 50), np.degrees(np.arctan(np.hypot(dx, dy) / zf * 1.0))

# ---------- views ----------
class Overview:
    z = 10.7; W, H = 390, 844; S = 2
    me = (11.3933, 47.2683); me_px = (205, 310)
    def __init__(self):
        self.X0 = gX(self.me[0], self.z) - self.me_px[0]; self.Y0 = gY(self.me[1], self.z) - self.me_px[1]
    def px(self, lon, lat):  # 1x frame px
        return gX(lon, self.z) - self.X0, gY(lat, self.z) - self.Y0
    def grid_global(self, zt):
        yy, xx = np.mgrid[0:self.H * self.S, 0:self.W * self.S].astype(np.float32) / self.S
        f = 2 ** (zt - self.z); return (self.X0 + xx) * f, (self.Y0 + yy) * f
    mpx = 156543.03 * math.cos(math.radians(47.25)) / 2 ** (10.7 + 1)

class Detail:
    W, H = 720, 900; S = 2
    def __init__(self, bottom, top, mid_lon):
        # choose zoom so track (bottom->top) spans 690 px vertically, rotated 180deg (south up)
        z = 14.0; span = gY(top[1], z) - gY(bottom[1], z)
        self.z = z + math.log2(690 / span)
        self.Xc = gX(mid_lon, self.z); self.Yc = gY(bottom[1], self.z) + (820 - self.H / 2)
        self.mpx = 156543.03 * math.cos(math.radians(47.2)) / 2 ** (self.z + 1)
    def px(self, lon, lat):
        return self.W / 2 - (gX(lon, self.z) - self.Xc), self.H / 2 - (gY(lat, self.z) - self.Yc)
    def grid_global(self, zt):
        yy, xx = np.mgrid[0:self.H * self.S, 0:self.W * self.S].astype(np.float32) / self.S
        f = 2 ** (zt - self.z); return (self.Xc - (xx - self.W / 2)) * f, (self.Yc - (yy - self.H / 2)) * f

# ---------- palettes ----------
PAL = {
 'winter': dict(low='#EDF1F5', mid='#F6F8FB', high='#FFFFFF', forest='#D5E5DE', forest_a=.75, shadow='#5F82A8', shadow_k=.5, light=1.0,
                contour='#5A7DA3', ca=.16, cia=.30, water='#86BDE6', lake='#CDE4F5', casing='#BFCBD8', road='#FFFFFF', motor='#FFFFFF',
                track='#B3C0CE', building='#D3DBE4', label='#33465C', halo='#F7FAFC', peak='#6A7F96'),
 'night':  dict(low='#0C1626', mid='#101C2F', high='#1A2A42', forest='#0A1524', forest_a=.7, shadow='#03060C', shadow_k=.7, light=.9,
                contour='#5A79A3', ca=.16, cia=.30, water='#2E6CA6', lake='#12304F', casing='#07101C', road='#2B3C57', motor='#3C5174',
                track='#22324A', building='#1E2D44', label='#A8BCD7', halo='#0B1628', peak='#7F95B3'),
 'sat':    dict(low='#E4E9EC', mid='#EEF1F3', high='#F7F9FB', forest='#2E4537', forest_a=.92, shadow='#141C24', shadow_k=.78, light=1.0,
                contour='#000000', ca=0, cia=0, water='#3E5D6E', lake='#3F5B6A', casing='#5C6670', road='#D9DCDF', motor='#E8E2D6',
                track='#9AA3AA', building='#8F969C', label='#FFFFFF', halo='#1A232C', peak='#FFFFFF', rock='#8A8178'),
}

def compose(view, E, slope_deg, hs, forest_mask, pal, contour_int):
    p = PAL[pal]
    lo, mi, hi = hexc(p['low']), hexc(p['mid']), hexc(p['high'])
    t1 = np.clip((E - 600) / 600, 0, 1)[..., None]; t2 = np.clip((E - 1500) / 600, 0, 1)[..., None]
    base = lo * (1 - t1) + mi * t1; base = base * (1 - t2) + hi * t2
    if pal == 'sat':
        rock = np.clip((slope_deg - 34) / 8, 0, 1) * np.clip((E - 1700) / 300, 0, 1)
        base = base * (1 - rock[..., None]) + hexc(p['rock']) * rock[..., None]
        noise = rng.normal(0, 6, E.shape)[..., None]; base = base + noise
    fm = (forest_mask * p['forest_a'])[..., None]
    fcol = hexc(p['forest'])
    if pal == 'sat': fcol = fcol + rng.normal(0, 10, E.shape)[..., None]
    base = base * (1 - fm) + fcol * fm
    shade = (1 - hs)[..., None]
    out = base * (1 - shade * p['shadow_k']) + hexc(p['shadow']) * shade * p['shadow_k'] * .5
    if pal == 'night':  # moonlit snow on high, lit slopes
        glow = np.clip((E - 1900) / 500, 0, 1) * np.clip(hs - .45, 0, 1) * 1.6
        out = out + hexc('#3B5274') * glow[..., None]
    if p['ca'] > 0:
        c = np.floor(E / contour_int)
        edge = (np.abs(np.diff(c, axis=1, append=c[:, -1:])) > 0) | (np.abs(np.diff(c, axis=0, append=c[-1:, :])) > 0)
        idx = (np.abs(np.diff(np.floor(E / (contour_int * 5)), axis=1, append=0)) > 0) | (np.abs(np.diff(np.floor(E / (contour_int * 5)), axis=0, append=0)) > 0)
        a = (edge * p['ca'] + idx * (p['cia'] - p['ca']))[..., None] * np.clip((slope_deg[..., None] + 2) / 6, 0, 1)
        out = out * (1 - a) + hexc(p['contour']) * a
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGB')

# ---------- OSM ----------
def stitch(segs):
    segs = [list(s) for s in segs if len(s) > 1]; rings = []
    while segs:
        ring = segs.pop(0); changed = True
        while changed and ring[0] != ring[-1]:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == ring[-1]: ring += s[1:]; segs.pop(i); changed = True; break
                if s[-1] == ring[-1]: ring += s[::-1][1:]; segs.pop(i); changed = True; break
        if ring[0] == ring[-1] and len(ring) > 3: rings.append(ring)
    return rings

def osm(name):
    d = json.load(open(f"{DL}/osm/{name}.json"))['elements']
    ways, polys, nodes = [], [], []
    for e in d:
        tags = e.get('tags', {})
        if e['type'] == 'node': nodes.append((e['lon'], e['lat'], tags)); continue
        if e['type'] == 'way' and 'geometry' in e:
            g = [(p['lon'], p['lat']) for p in e['geometry']]
            if tags.get('landuse') == 'forest' or tags.get('natural') in ('wood', 'water') or 'building' in tags:
                if g[0] == g[-1]: polys.append((g, tags, False))
            else: ways.append((g, tags))
        if e['type'] == 'relation':
            outer = [[(p['lon'], p['lat']) for p in m['geometry']] for m in e.get('members', []) if m.get('role') == 'outer' and 'geometry' in m]
            inner = [[(p['lon'], p['lat']) for p in m['geometry']] for m in e.get('members', []) if m.get('role') == 'inner' and 'geometry' in m]
            for r in stitch(outer): polys.append((r, tags, False))
            for r in stitch(inner): polys.append((r, tags, True))
    return ways, polys, nodes

def poly_mask(view, polys, pred):
    SS = view.S * 2; m = Image.new('L', (view.W * SS, view.H * SS), 0); dr = ImageDraw.Draw(m)
    for inner in (False, True):
        for g, tags, is_inner in polys:
            if is_inner != inner or not pred(tags): continue
            pts = [tuple(v * SS for v in view.px(lo, la)) for lo, la in g]
            dr.polygon(pts, fill=0 if inner else 255)
    return np.asarray(m.resize((view.W * view.S, view.H * view.S), Image.LANCZOS)).astype(np.float32) / 255

ROAD = {'motorway': (7, 4.6, 'motor'), 'trunk': (6.4, 4.2, 'motor'), 'primary': (5.2, 3.4, 'road'), 'secondary': (4.2, 2.6, 'road'),
        'tertiary': (6, 4, 'road'), 'unclassified': (4.6, 3, 'road'), 'residential': (3.6, 2.4, 'road'), 'service': (2.4, 1.4, 'road')}

def vector_layer(view, ways, polys, pal, detail):
    p = PAL[pal]; SS = view.S * 2
    L = Image.new('RGBA', (view.W * SS, view.H * SS), (0, 0, 0, 0)); dr = ImageDraw.Draw(L)
    P = lambda g: [tuple(v * SS for v in view.px(lo, la)) for lo, la in g]
    for g, tags, inner in polys:
        if tags.get('natural') == 'water' and not inner: dr.polygon(P(g), fill=p['lake'])
        if 'building' in tags and detail: dr.polygon(P(g), fill=p['building'])
    for g, tags in ways:
        w = tags.get('waterway')
        if w: dr.line(P(g), fill=p['water'], width=int((4 if w == 'river' else 2.2) * (1 if detail else .8) * SS / 2 + .5), joint='curve')
    hw = lambda t: tags.get('highway')
    for g, tags in ways:
        h = tags.get('highway')
        if h in ('track', 'path') and detail:
            dr.line(P(g), fill=p['track'], width=int(1.6 * SS / 2 + .5), joint='curve')
    order = ['service', 'residential', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway']
    for stage in ('casing', 'fill'):
        for cls in order:
            for g, tags in ways:
                if tags.get('highway', '').replace('_link', '') != cls: continue
                cw, fw, col = ROAD[cls]; k = (1.0 if detail else .62) * SS / 2
                if stage == 'casing': dr.line(P(g), fill=p['casing'], width=int(cw * k + .5), joint='curve')
                else: dr.line(P(g), fill=p[col], width=max(1, int(fw * k + .5)), joint='curve')
    return L.resize((view.W * view.S, view.H * view.S), Image.LANCZOS)

FONT_B = '/System/Library/Fonts/Supplemental/Arial Bold.ttf'; FONT = '/System/Library/Fonts/Supplemental/Arial.ttf'
def labels(img, view, nodes, pal, places_ok, peaks_ok):
    p = PAL[pal]; dr = ImageDraw.Draw(img); S = view.S; placed = []
    def free(x, y, w, h):
        for a in placed:
            if not (x + w < a[0] or a[0] + a[2] < x or y + h < a[1] or a[1] + a[3] < y): return False
        if x < 4 or x + w > view.W * view.S - 4: return False
        placed.append((x - 8, y - 6, w + 16, h + 12)); return True
    items = []
    for lo, la, t in nodes:
        n = t.get('name'); x, y = view.px(lo, la)
        if not n or not (0 < x < view.W and 120 < y < view.H - 240): continue
        if t.get('place') and n in places_ok: items.append((0 if n == 'Innsbruck' else 1, n, x, y, None))
        if t.get('natural') == 'peak' and n in peaks_ok: items.append((2, n, x, y, t.get('ele', '').split('.')[0]))
    for rank, n, x, y, ele in sorted(items):
        if rank == 0: f = ImageFont.truetype(FONT_B, 15 * S); txt = n; y -= 20
        elif rank == 1: f = ImageFont.truetype(FONT_B, 10 * S); txt = n
        else: f = ImageFont.truetype(FONT, 9 * S); txt = f"{n}  {int(ele):,}".replace(',', '.') if ele else n
        bb = dr.textbbox((0, 0), txt, font=f); w, h = bb[2] - bb[0], bb[3] - bb[1]
        tx, ty = x * S - w / 2, y * S + (6 * S if rank == 2 else -h / 2)
        if rank == 1: tx, ty = x * S - w / 2, y * S - h / 2
        if not free(tx, ty, w, h): continue
        if rank == 2: dr.polygon([(x * S, y * S - 4 * S), (x * S - 4 * S, y * S + 3 * S), (x * S + 4 * S, y * S + 3 * S)], fill=p['peak'])
        dr.text((tx, ty), txt, font=f, fill=p['label'], stroke_width=int(2.2 * S), stroke_fill=p['halo'])
    return img

# ---------- run ----------
bulk = json.load(open(RAW + 'bulk.json'))
ov = Overview()
A12, ox, oy = load_dem('overview', 12)
gx, gy = ov.grid_global(12); E = blur(sample(A12, ox, oy, gx, gy), 1)
hs, sl = hillshade(E, ov.mpx, 1.5)
forest = blur(((E > 640) & (E < 1880) & (sl > 11)).astype(np.float32), 3)
forest = np.clip(forest * (0.85 + rng.random(E.shape) * 0.3), 0, 1)
ways, polys, nodes = osm('overview')
PLACES = {'Innsbruck', 'Hall in Tirol', 'Axams', 'Götzens', 'Mutters', 'Igls', 'Rum', 'Thaur', 'Zirl', 'Kematen in Tirol', 'Grinzens', 'Fulpmes',
          'Schönberg im Stubaital', 'Natters', 'Sistrans', 'Tulfes', 'Absam', 'Völs', 'Aldrans', 'Rinn', 'Birgitz', 'Telfes im Stubai', 'Mieders'}
PEAKS = {'Hafelekarspitze', 'Patscherkofel', 'Glungezer', 'Nockspitze', 'Serles', 'Hoadl', 'Großer Solstein', 'Brandjochspitze', 'Rumer Spitze',
         'Kleiner Bettelwurf', 'Birgitzköpfl', 'Pfriemeskopf', 'Hohe Warte'}
for pal in ('winter', 'night', 'sat'):
    img = compose(ov, E, sl, hs, forest, pal, 200)
    img = Image.alpha_composite(img.convert('RGBA'), vector_layer(ov, ways, polys, pal, False)).convert('RGB')
    img = labels(img, ov, nodes, pal, PLACES, PEAKS)
    img.save(f"{OUT}/overview-{pal}.jpg", quality=86, optimize=True, progressive=True)

# overview overlay data
wfs = open(RAW + 'wfs-sledrun.xml', encoding='utf-8').read()
import re
gw = lambda x, t: (re.search(f'<ms:{t}>(.*?)</ms:{t}>', x, re.S) or [None, None])[1]
cond = {gw(x, 'page_title'): int(gw(x, 'condition') or 0) for x in re.findall(r'<ms:sledrun fid.*?</ms:sledrun>', wfs, re.S)}
pins, lines = [], []
for k, v in bulk.items():
    if not v or not k.endswith('/Rodelbahn.json'): continue
    t = k[:-15]; d = json.loads(v['content'])
    if not d.get('position') or d.get('show_in_overview') is False: continue
    x, y = ov.px(d['position']['longitude'], d['position']['latitude'])
    if not (8 < x < ov.W - 8 and 150 < y < 600): continue
    pins.append(dict(t=t, x=round(x, 1), y=round(y, 1), c=cond.get(t, 0)))
    lk = bulk.get(t + '/Landkarte.json')
    if lk:
        for f in json.loads(lk['content'])['features']:
            if f['properties'].get('type') == 'rodelbahn':
                pts = [ov.px(*c) for c in f['geometry']['coordinates']]
                lines.append(dict(c=cond.get(t, 0), d='M' + 'L'.join(f"{a:.1f} {b:.1f}" for a, b in pts)))
json.dump(dict(pins=pins, lines=lines, me=ov.me_px), open(f"{OUT}/overview-overlay.json", 'w'), ensure_ascii=False)

# ---------- detail (Kemater Alm, rotated 180, for CSS pitch) ----------
rb = json.loads(bulk['Kemater Alm/Rodelbahn.json']['content']); lk = json.loads(bulk['Kemater Alm/Landkarte.json']['content'])
top = (rb['top']['position']['longitude'], rb['top']['position']['latitude']); bot = (rb['bottom']['position']['longitude'], rb['bottom']['position']['latitude'])
dv = Detail(bot, top, (top[0] + bot[0]) / 2)
A14, ox, oy = load_dem('detail', 14)
gx, gy = dv.grid_global(14); E = blur(sample(A14, ox, oy, gx, gy), 1)
hs, sl = hillshade(E, dv.mpx, 1.25)
ways, polys, nodes = osm('detail')
forest = poly_mask(dv, polys, lambda t: t.get('landuse') == 'forest' or t.get('natural') == 'wood')
for pal in ('winter', 'night'):
    img = compose(dv, E, sl, hs, forest, pal, 50)
    img = Image.alpha_composite(img.convert('RGBA'), vector_layer(dv, ways, polys, pal, True)).convert('RGB')
    img.save(f"{OUT}/detail-{pal}.jpg", quality=84, optimize=True, progressive=True)
feat = {}
for f in lk['features']:
    t = f['properties'].get('type')
    if f['geometry']['type'] == 'Point': feat[t] = [round(v, 1) for v in dv.px(*f['geometry']['coordinates'])]
    elif t == 'rodelbahn': feat['line'] = 'M' + 'L'.join(f"{a:.1f} {b:.1f}" for a, b in (dv.px(*c) for c in f['geometry']['coordinates']))
feat['top'] = [round(v, 1) for v in dv.px(*top)]; feat['bottom'] = [round(v, 1) for v in dv.px(*bot)]
# project container coords -> screen for CSS: container W x H, left = (390-W)/2, bottom at screen y=Yb, origin bottom-center, perspective P, rotateX(T)
P, T, Yb = 800, math.radians(45), 430
def scr(u, v):
    dx, dy = u - dv.W / 2, v - dv.H
    z = dy * math.sin(T); s = P / (P - z)
    return round(195 + dx * s, 1), round(Yb + dy * math.cos(T) * s, 1)
feat['screen'] = {k: scr(*feat[k]) for k in ('top', 'bottom', 'gasthaus', 'parkplatz', 'haltestelle') if k in feat}
feat['zoom'] = round(dv.z, 3)
json.dump(feat, open(f"{OUT}/detail-overlay.json", 'w'))
print('pins', len(pins), 'lines', len(lines)); print(json.dumps(feat)[:900])
