/**
 * Builds the static data files the app reads, from winterrodeln.org:
 *   public/data/tracks.json        index for map, list and filters
 *   public/data/geo.json           all sled-run lines (for the map)
 *   public/data/tracks/<id>.json   details, loaded when a track is opened
 *   public/data/conditions.json    latest condition per track + last 7 days of reports
 *
 * Usage: tsx scripts/build-data.ts all|conditions
 * Sources: MediaWiki API (Rodelbahn.json / Landkarte.json subpages, region pages, Gasthaus pages, file pages),
 * the MapServer WFS behind /karte (latest report per track) and the Atom report feeds.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import type { Conditions, Cond, Hut, ImageInfo, Latest, Light, Point3, Report, Stop, TrackDetail, TrackIndex } from '../src/lib/types.ts';

const BASE = 'https://www.winterrodeln.org';
const API = `${BASE}/mediawiki/api.php`;
const WFS = `${BASE}/cgi-bin/mapserv?map=/home/philipp/etc/winterrodeln.org/sledmap/mapserver_sledmap.map&SERVICE=WFS&VERSION=1.0.0&REQUEST=GetFeature&TYPENAME=sledrun`;
const UA = `RodelnMobile-DataBuild/0.1 (${process.env.DATA_CONTACT_URL ?? 'static PWA companion; nightly build'})`;
const OUT = new URL('../public/data/', import.meta.url);
const REGIONS = ['Nordtirol', 'Osttirol', 'Südtirol', 'Vorarlberg', 'Schweiz', 'Steiermark', 'Niederösterreich', 'Oberösterreich', 'Salzburg', 'Kärnten', 'Liechtenstein'];
const DELAY_MS = 250;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let requests = 0;

async function get(url: string, init?: RequestInit, attempt = 1): Promise<string> {
  requests++;
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init?.headers ?? {}) } });
  if (!res.ok) {
    if (attempt < 3 && res.status >= 500) {
      await sleep(2000 * attempt);
      return get(url, init, attempt + 1);
    }
    throw new Error(`${res.status} ${res.statusText} for ${url}`);
  }
  await sleep(DELAY_MS);
  return res.text();
}

async function api<T = any>(params: Record<string, string>): Promise<T> {
  const body = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  return JSON.parse(await get(API, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }));
}

/** Fetch main-slot content for many titles, 50 per request. */
async function contents(titles: string[], extra: Record<string, string> = {}): Promise<Map<string, any>> {
  const out = new Map<string, any>();
  for (let i = 0; i < titles.length; i += 50) {
    const d = await api({ action: 'query', titles: titles.slice(i, i + 50).join('|'), prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main', ...extra });
    const norm = new Map<string, string>((d.query.normalized ?? []).map((n: any) => [n.to, n.from]));
    for (const p of d.query.pages) {
      if (p.missing || !p.revisions) continue;
      out.set(norm.get(p.title) ?? p.title, { ...p, content: p.revisions[0].slots.main.content, ts: p.revisions[0].timestamp });
    }
  }
  return out;
}

// ---------- text helpers ----------
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m);

/** Very small wikitext → plain text conversion for descriptions. Returns paragraphs. */
export function wikiText(src: string | null | undefined): string[] {
  if (!src) return [];
  let s = src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/\[\[(?:Datei|File|Bild|Kategorie|Category):[^\]]*\]\]/gi, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_, t: string) => t.replace(/^.*\//, ''))
    .replace(/\[(https?:\/\/\S+) ([^\]]+)\]/g, '$2')
    .replace(/\[(https?:\/\/\S+)\]/g, '')
    .replace(/'''?/g, '')
    .replace(/^=+\s*(.*?)\s*=+$/gm, '$1')
    .replace(/^\*+\s*/gm, '• ');
  s = decode(s);
  return s.split(/\n\s*\n/).map((p) => p.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim()).filter(Boolean);
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
const today = () => new Date().toISOString().slice(0, 10);

function light(v: unknown): Light | null {
  if (typeof v !== 'string') return null;
  const s = v.toLowerCase();
  return s === 'ja' ? 'ja' : s === 'teilweise' ? 'teilweise' : s === 'nein' ? 'nein' : null;
}

function point3(p: any): Point3 | null {
  const pos = p?.position?.position ?? p?.position ?? null;
  if (!pos || typeof pos.latitude !== 'number') return null;
  return { lat: r5(pos.latitude), lon: r5(pos.longitude), ele: p?.elevation ?? p?.position?.elevation ?? null };
}

// ---------- conditions (WFS + feed) ----------
interface WfsRow { id: number; title: string; latest: Latest | null }

async function wfs(): Promise<WfsRow[]> {
  const xml = await get(WFS);
  const rows: WfsRow[] = [];
  for (const m of xml.matchAll(/<ms:sledrun fid[\s\S]*?<\/ms:sledrun>/g)) {
    const f = (t: string) => decode((m[0].match(new RegExp(`<ms:${t}>([\\s\\S]*?)</ms:${t}>`)) ?? [])[1] ?? '').trim();
    const date = f('date_report');
    rows.push({ id: Number(f('page_id')), title: f('page_title'), latest: date ? { c: Number(f('condition') || 0) as Cond, date, author: f('author_name') } : null });
  }
  if (rows.length < 100) throw new Error(`WFS returned only ${rows.length} sledruns`);
  return rows;
}

function parseFeed(xml: string): Report[] {
  const out: Report[] = [];
  for (const m of xml.matchAll(/<wr:report ([^>]*)>([\s\S]*?)<\/wr:report>/g)) {
    const a = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], decode(x[2])]));
    out.push({ id: Number(a.page_id), date: a.date_report, c: Number(a.condition || 0) as Cond, author: (a.author_name || '').trim(), text: decode(m[2]).trim() });
  }
  return out;
}

async function buildConditions(): Promise<{ cond: Conditions; wfsRows: WfsRow[] }> {
  const wfsRows = await wfs();
  const feed = parseFeed(await get(`${BASE}/feed/berichte/alle`));
  const latest: Record<number, Latest> = {};
  for (const r of wfsRows) if (r.latest) latest[r.id] = r.latest;
  const recent: Record<number, Report[]> = {};
  for (const r of feed) (recent[r.id] ??= []).push(r);
  for (const list of Object.values(recent)) list.sort((a, b) => b.date.localeCompare(a.date));
  // the feed can be newer than the WFS cache
  for (const [id, list] of Object.entries(recent)) {
    const top = list[0];
    const cur = latest[Number(id)];
    if (!cur || top.date > cur.date) latest[Number(id)] = { c: top.c, date: top.date, author: top.author };
  }
  const cond: Conditions = { generated: new Date().toISOString(), latest, recent };
  await writeFile(new URL('conditions.json', OUT), JSON.stringify(cond));
  console.log(`conditions.json: ${Object.keys(latest).length} tracks with a report, ${feed.length} reports in the last 7 days`);
  return { cond, wfsRows };
}

// ---------- full build ----------
function gasthausbox(src: string): Record<string, string> {
  const box = src.match(/\{\{Gasthausbox([\s\S]*?)\n\}\}/);
  if (!box) return {};
  return Object.fromEntries([...box[1].matchAll(/^\|[ \t]*([^=\n]+?)[ \t]*=[ \t]*(.*)$/gm)].map((m) => [m[1].trim(), m[2].trim()]));
}

function parsePos(s: string | undefined): { lat: number; lon: number } | null {
  const m = s?.match(/([\d.]+)\s*N\s+([\d.]+)\s*E/);
  return m ? { lat: Number(m[1]), lon: Number(m[2]) } : null;
}

/** A gastronomy entry names its hut via a wiki page, a plain name, or only a web link with the name as link text. */
function gastroName(g: any): string | null {
  const t: string | undefined = g?.wr_page?.title;
  return (t ? t.replace(/\s*\(Gasthaus\)$/, '') : null) ?? g?.name ?? g?.weblink?.text ?? null;
}

const yesNo = (v: string | undefined) => (v ? /^ja/i.test(v) ? true : /^nein/i.test(v) ? false : null : null);

async function images(files: string[]): Promise<Map<string, ImageInfo>> {
  const out = new Map<string, ImageInfo>();
  const titles = [...new Set(files.filter((f) => f && !/[|[\]{}<>]/.test(f)).map((f) => `Datei:${f.replace(/^(Datei|File|Bild):/i, '').replace(/_/g, ' ').trim()}`))];
  const batches: string[][] = [];
  for (let i = 0; i < titles.length; i += 25) batches.push(titles.slice(i, i + 25));
  while (batches.length) {
    const batch = batches.shift()!;
    const d = await api({ action: 'query', titles: batch.join('|'), prop: 'imageinfo|revisions', iiprop: 'url', iiurlwidth: '640', rvprop: 'content', rvslots: 'main' });
    if (!d.query) {
      console.warn(`imageinfo error for ${batch.length} files: ${d.error?.code} ${d.error?.info ?? ''}`.trim());
      if (batch.length > 1) batches.unshift(batch.slice(0, batch.length / 2), batch.slice(batch.length / 2));
      continue;
    }
    const norm = new Map<string, string>((d.query.normalized ?? []).map((n: any) => [n.to, n.from]));
    for (const p of d.query.pages) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const text: string = p.revisions?.[0]?.slots?.main?.content ?? '';
      const author = text.match(/(?:Fotograf|Autor|Urheber|Foto)\s*:\s*(?:\[\[[^|\]]*\|)?([^\]\n]+)/i)?.[1]?.replace(/\]\]$/, '').trim() ?? null;
      const lic = text.match(/==\s*Lizenz[^=]*==\s*\{\{([^}|]+)/i)?.[1]?.trim() ?? text.match(/\{\{(GFDL|cc-[^}|]+|PD[^}|]*|Bild-[^}|]+)/i)?.[1] ?? null;
      const info: ImageInfo = { thumb: ii.thumburl ?? ii.url, url: ii.url, author, license: lic, page: `${BASE}/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}` };
      out.set((norm.get(p.title) ?? p.title).replace(/^Datei:/, '').replace(/_/g, ' '), info);
    }
  }
  return out;
}

async function regionMembership(titles: Set<string>): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const page of REGIONS) {
    const d = await api({ action: 'parse', page, prop: 'text' });
    if (d.error) continue;
    for (const m of (d.parse.text as string).matchAll(/href="\/wiki\/([^"#?]+)"/g)) {
      const t = decodeURIComponent(m[1]).replace(/_/g, ' ');
      if (titles.has(t) && !map.has(t)) map.set(t, page);
    }
  }
  return map;
}

function stops(rb: any): Stop[] {
  return (rb.public_transport_stops ?? []).map((s: any) => ({
    name: s.name ?? [s.municipality, s.name_local].filter(Boolean).join(' '),
    walkMin: s.walk_time ?? null,
    walkM: s.walk_distance ?? null,
    lines: [...new Set<string>((s.lines ?? []).map((l: any) => [l.category, l.line].filter(Boolean).join(' ')))],
  }));
}

function cleanMap(lk: any): GeoJSON.FeatureCollection | null {
  if (!lk?.features?.length) return null;
  const rc = (c: any): any => (typeof c[0] === 'number' ? [r5(c[0]), r5(c[1])] : c.map(rc));
  return { type: 'FeatureCollection', features: lk.features.map((f: any) => ({ type: 'Feature', properties: f.properties ?? {}, geometry: { type: f.geometry.type, coordinates: rc(f.geometry.coordinates) } })) };
}

async function buildAll() {
  await mkdir(new URL('tracks/', OUT), { recursive: true });
  const cat = await api({ action: 'query', list: 'categorymembers', cmtitle: 'Kategorie:Rodelbahn', cmlimit: '500', cmprop: 'ids|title', cmnamespace: '0' });
  const members: { pageid: number; title: string }[] = cat.query.categorymembers;
  console.log(`${members.length} tracks in Kategorie:Rodelbahn`);

  const rbPages = await contents(members.map((m) => `${m.title}/Rodelbahn.json`));
  const lkPages = await contents(members.map((m) => `${m.title}/Landkarte.json`));
  const regions = await regionMembership(new Set(members.map((m) => m.title)));
  const { cond } = await buildConditions();

  const rbs = new Map<string, any>();
  for (const m of members) {
    const p = rbPages.get(`${m.title}/Rodelbahn.json`);
    if (p) rbs.set(m.title, JSON.parse(p.content));
  }

  // huts
  const hutTitles = [...new Set([...rbs.values()].flatMap((rb) => (rb.gastronomy ?? []).map((g: any) => g.wr_page?.title).filter(Boolean)))] as string[];
  const hutPages = await contents(hutTitles);
  const hutBoxes = new Map<string, Record<string, string>>([...hutPages].map(([t, p]) => [t, gasthausbox(p.content)]));

  const imgs = await images([...[...rbs.values()].map((rb) => rb.image), ...[...hutBoxes.values()].map((b) => b.Bild)]);
  const img = (f: string | undefined) => (f ? imgs.get(f.replace(/_/g, ' ')) ?? null : null);

  // reports of the season for tracks reported since 1 September
  const seasonStart = `${new Date().getMonth() >= 8 ? new Date().getFullYear() : new Date().getFullYear() - 1}-09-01`;
  const seasonReports = new Map<number, Report[]>();
  for (const [id, l] of Object.entries(cond.latest)) {
    if (l.date < seasonStart) continue;
    seasonReports.set(Number(id), parseFeed(await get(`${BASE}/feed/berichte/bahnen/${id}`)).slice(0, 8));
  }

  const index: TrackIndex[] = [];
  const geo: GeoJSON.Feature[] = [];
  const slugs = new Set<string>();
  for (const m of members) {
    const rb = rbs.get(m.title);
    if (!rb || !rb.position || rb.show_in_overview === false) continue;
    const top = rb.top?.elevation ?? null;
    const bottom = rb.bottom?.elevation ?? null;
    let slug = slugify(m.title);
    while (slugs.has(slug)) slug += '-2';
    slugs.add(slug);
    const lift = [...new Set<string>((rb.walkup_supports ?? []).map((s: any) => s.type).filter(Boolean))];
    const diff = rb.difficulty ?? null;
    const aval = rb.avalanches ?? null;
    const hutName = (rb.gastronomy ?? []).map(gastroName).find(Boolean) ?? null;
    const entry: TrackIndex = {
      id: m.pageid, slug, name: rb.name ?? m.title, title: m.title,
      lat: r5(rb.position.latitude), lon: r5(rb.position.longitude),
      region: regions.get(m.title) ?? null,
      len: rb.length ?? null, drop: top != null && bottom != null ? top - bottom : null, top, bottom,
      walk: rb.walkup_time ?? null, light: light(rb.nightlight_possible), lift,
      pt: rb.public_transport ?? null, rent: rb.sled_rental_direct ?? null,
      diff, aval,
      // "family friendly" is not in the data; derived: easy and (almost) no avalanche risk, short walk or uplift
      family: diff === 'leicht' && (aval == null || aval === 'kaum') && ((rb.walkup_time ?? 999) <= 75 || lift.length > 0),
      wip: !!rb.entry_under_construction, hut: hutName, img: img(rb.image)?.thumb ?? null,
    };
    index.push(entry);

    const lk = lkPages.get(`${m.title}/Landkarte.json`);
    const map = lk ? cleanMap(JSON.parse(lk.content)) : null;
    for (const f of map?.features ?? []) {
      const t = (f.properties as any)?.type;
      // runs, lifts and separate uphill walking paths ("gehweg") for the overview map
      if (f.geometry.type === 'LineString' && (t === 'rodelbahn' || t === 'lift' || t === 'gehweg')) geo.push({ type: 'Feature', properties: { id: m.pageid, t }, geometry: f.geometry });
    }

    const huts: Hut[] = (rb.gastronomy ?? []).map((g: any) => {
      const title: string | undefined = g.wr_page?.title;
      const b = title ? hutBoxes.get(title) ?? {} : {};
      const pos = parsePos(b.Position);
      const web = [b.Homepage, g.weblink?.url, g.url].find((u) => typeof u === 'string' && /^https?:/.test(u)) ?? null;
      return {
        title: title ?? '', name: gastroName(g) ?? '', note: g.note ?? null,
        elevation: b['Höhe'] ? Number(b['Höhe']) || null : null, lat: pos?.lat ?? null, lon: pos?.lon ?? null,
        overnight: b['Übernachtung'] && !/^nein/i.test(b['Übernachtung']) ? b['Übernachtung'] : null,
        smokefree: yesNo(b.Rauchfrei), rental: yesNo(b.Rodelverleih),
        phone: (b.Telefon ?? '').split(/;\s*/).filter(Boolean), homepage: web,
        image: img(b.Bild),
      };
    }).filter((h: Hut) => h.name);
    const detail: TrackDetail = {
      id: m.pageid, title: m.title, description: wikiText(rb.description), image: img(rb.image),
      operator: rb.operator ?? null, phone: (rb.info_phone ?? []).map((p: any) => ({ phone: p.phone, name: p.name ?? null })),
      web: (rb.info_web ?? []).map((w: any) => w.url).filter(Boolean), webcams: (rb.webcams ?? []).map((w: any) => w.url).filter(Boolean),
      walkSeparate: rb.walkup_separate ?? null, walkNote: rb.walkup_time_note ?? rb.walkup_note ?? null,
      nightDays: rb.nightlight_weekdays ?? [], nightNote: rb.nightlight_description ?? rb.nightlight_weekdays_note ?? null,
      ptDescription: wikiText(rb.public_transport_description), stops: stops(rb),
      rental: (rb.sled_rental ?? []).map((s: any) => ({ name: s.name, note: s.note ?? null })),
      huts, parking: (rb.car_parking ?? []).map(point3).filter(Boolean) as Point3[],
      start: point3(rb.top), finish: point3(rb.bottom),
      cachet: !!rb.tiroler_naturrodelbahn_gütesiegel || !!rb.cachet,
      map, reports: seasonReports.get(m.pageid) ?? cond.recent[m.pageid] ?? [],
      revision: rbPages.get(`${m.title}/Rodelbahn.json`).ts,
    };
    await writeFile(new URL(`tracks/${m.pageid}.json`, OUT), JSON.stringify(detail));
  }

  index.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  await writeFile(new URL('tracks.json', OUT), JSON.stringify({ generated: new Date().toISOString(), tracks: index }));
  await writeFile(new URL('geo.json', OUT), JSON.stringify({ type: 'FeatureCollection', features: geo }));
  console.log(`tracks.json: ${index.length} tracks · geo.json: ${geo.length} lines · ${seasonReports.size} season feeds · ${requests} requests`);
}

const mode = process.argv[2] ?? 'all';
await mkdir(OUT, { recursive: true });
if (mode === 'conditions') await buildConditions();
else await buildAll();
console.log(`done ${today()} (${requests} requests)`);
