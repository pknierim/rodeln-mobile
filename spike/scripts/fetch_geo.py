import math, os, sys, json, urllib.request, urllib.parse, time
OUT = sys.argv[1]
UA = "RodelMockup/0.1 (design mockup; low-volume)"
def tile_xy(lon, lat, z):
    n = 2 ** z; x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y
def fetch_tiles(z, w, s, e, n, sub):
    os.makedirs(f"{OUT}/dem/{sub}", exist_ok=True)
    x0, y0 = tile_xy(w, n, z); x1, y1 = tile_xy(e, s, z)
    cnt = 0
    for x in range(int(x0), int(x1) + 1):
        for y in range(int(y0), int(y1) + 1):
            p = f"{OUT}/dem/{sub}/{z}_{x}_{y}.png"
            if os.path.exists(p): continue
            url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
            open(p, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA})).read()); cnt += 1
    print(sub, 'tiles', int(x0), int(x1), int(y0), int(y1), 'fetched', cnt)
fetch_tiles(12, 11.18, 46.93, 11.59, 47.47, 'overview')
fetch_tiles(14, 11.20, 47.155, 11.32, 47.25, 'detail')
def overpass(q, name):
    p = f"{OUT}/osm/{name}.json"; os.makedirs(f"{OUT}/osm", exist_ok=True)
    if os.path.exists(p): return
    d = urllib.parse.urlencode({'data': q}).encode()
    for ep in ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]:
        try:
            r = urllib.request.urlopen(urllib.request.Request(ep, data=d, headers={'User-Agent': UA}), timeout=150).read(); break
        except Exception as ex:
            print(name, ep, 'failed:', ex); time.sleep(5)
    else:
        raise SystemExit(name + ': all endpoints failed')
    open(p, 'wb').write(r); print(name, len(r) // 1024, 'KB')
bb = "(46.93,11.18,47.47,11.59)"
overpass(f"""[out:json][timeout:90];(way["waterway"="river"]{bb};way["natural"="water"]{bb};way["highway"~"^(motorway|trunk|primary|secondary)$"]{bb};node["place"~"^(city|town|village)$"]{bb};node["natural"="peak"]["ele"]{bb};);out geom;""", 'overview')
time.sleep(2)
bd = "(47.155,11.20,47.25,11.32)"
overpass(f"""[out:json][timeout:90];(way["waterway"~"^(river|stream)$"]{bd};way["highway"~"^(secondary|tertiary|unclassified|residential|track|service|path)$"]{bd};way["landuse"="forest"]{bd};way["natural"="wood"]{bd};rel["landuse"="forest"]{bd};rel["natural"="wood"]{bd};way["building"]{bd};node["place"]{bd};node["natural"="peak"]["ele"]{bd};);out geom;""", 'detail')
