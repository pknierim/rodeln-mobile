import type { Conditions, TrackDetail, TrackIndex } from './types';
import { status, type Status } from './conditions';
import { haversineKm } from './format';

export type Detent = 'peek' | 'half' | 'full';
export type StyleId = 'winter' | 'satellite' | 'dark';
export type FilterKey = 'good' | 'light' | 'lift' | 'pt' | 'family' | 'fav';

export interface Row {
  t: TrackIndex;
  s: Status;
  km: number;
}

export const FILTERS: { key: FilterKey; label: string; icon: 'check' | 'moon' | 'lift' | 'bus' | 'family' | 'heart' }[] = [
  { key: 'good', label: 'Befahrbar', icon: 'check' },
  { key: 'light', label: 'Beleuchtet', icon: 'moon' },
  { key: 'lift', label: 'Mit Lift', icon: 'lift' },
  { key: 'pt', label: 'Öffis', icon: 'bus' },
  { key: 'family', label: 'Familie', icon: 'family' },
  { key: 'fav', label: 'Favoriten', icon: 'heart' },
];

const LIFTS = new Set(['Gondel', 'Sessellift', 'Sonstige']);
const PT_OK = new Set(['Sehr gut', 'Gut', 'Mittelmäßig', 'Ja']);
const FAV_KEY = 'rodeln:favs';

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or storage full: favourites just won't persist */
  }
}

const norm = (s: string) =>
  s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');

function parseHash(): { slug: string | null } {
  const m = location.hash.match(/^#\/bahn\/([^/?#]+)/);
  return { slug: m ? decodeURIComponent(m[1]) : null };
}

class AppState {
  tracks = $state<TrackIndex[]>([]);
  cond = $state<Conditions | null>(null);
  generated = $state<string | null>(null);
  loading = $state(true);
  error = $state<string | null>(null);

  user = $state<{ lat: number; lon: number; acc: number } | null>(null);
  locating = $state(false);
  locError = $state<string | null>(null);
  center = $state({ lat: 47.26, lon: 11.39 });

  q = $state('');
  filters = $state<Record<FilterKey, boolean>>({ good: false, light: false, lift: false, pt: false, family: false, fav: false });
  region = $state<string | null>(null);
  favs = $state<number[]>(read<number[]>(FAV_KEY, []));

  detent = $state<Detent>('peek');
  sheetPx = $state(0);
  style = $state<StyleId | null>(null); // null = follow the system colour scheme
  terrain = $state(false); // 3D for the overview (toggle); a focused track is always shown in 3D
  bearing = $state(0); // map rotation in degrees, drives the compass
  route = $state(parseHash());
  online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

  origin = $derived(this.user ?? this.center);
  originLabel = $derived(this.user ? 'deinem Standort' : 'dem Kartenausschnitt');

  rows = $derived.by<Row[]>(() => {
    const now = new Date();
    const o = this.origin;
    return this.tracks
      .map((t) => ({ t, s: status(this.cond?.latest[t.id], now), km: haversineKm(o, t) }))
      .sort((a, b) => a.km - b.km);
  });

  filtered = $derived.by<Row[]>(() => {
    const f = this.filters;
    const q = norm(this.q.trim());
    const favs = new Set(this.favs);
    return this.rows.filter(
      ({ t, s }) =>
        (!f.good || s.rideable) &&
        (!f.light || t.light === 'ja' || t.light === 'teilweise') &&
        (!f.lift || t.lift.some((l) => LIFTS.has(l))) &&
        (!f.pt || (t.pt != null && PT_OK.has(t.pt))) &&
        (!f.family || t.family) &&
        (!f.fav || favs.has(t.id)) &&
        (!this.region || t.region === this.region) &&
        (!q || norm(`${t.name} ${t.hut ?? ''} ${t.region ?? ''}`).includes(q)),
    );
  });

  fresh = $derived(this.rows.filter((r) => r.s.rideable && !r.s.stale).slice(0, 12));
  reportCount = $derived(this.rows.filter((r) => r.s.days != null && r.s.days <= 7).length);
  regions = $derived([...new Set(this.tracks.map((t) => t.region).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'de')));
  activeFilters = $derived(Object.values(this.filters).filter(Boolean).length + (this.region ? 1 : 0) + (this.q.trim() ? 1 : 0));

  selected = $derived(this.route.slug ? (this.tracks.find((t) => t.slug === this.route.slug) ?? null) : null);

  isFav = (id: number) => this.favs.includes(id);
  toggleFav = (id: number) => {
    this.favs = this.isFav(id) ? this.favs.filter((f) => f !== id) : [...this.favs, id];
    write(FAV_KEY, this.favs);
  };
  toggleFilter = (k: FilterKey) => {
    this.filters[k] = !this.filters[k];
  };
  resetFilters = () => {
    for (const k of Object.keys(this.filters) as FilterKey[]) this.filters[k] = false;
    this.region = null;
    this.q = '';
  };
}

export const app = new AppState();

/** Set by MapView once the map exists; lets other components move the camera. */
export const mapApi: { flyTo?: (p: { lat: number; lon: number }, zoom?: number) => void; resetNorth?: () => void } = {};

// ---------- routing ----------
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => (app.route = parseHash()));
  window.addEventListener('online', () => (app.online = true));
  window.addEventListener('offline', () => (app.online = false));
}

let openedInApp = false;
export function openTrack(slug: string) {
  openedInApp = !app.route.slug || openedInApp;
  location.hash = `#/bahn/${encodeURIComponent(slug)}`;
}
export function closeTrack() {
  if (openedInApp) {
    openedInApp = false;
    history.back();
  } else {
    history.replaceState(null, '', '#/');
    app.route = parseHash();
  }
}

// ---------- data ----------
async function json<T>(path: string): Promise<T> {
  const res = await fetch(new URL(path, document.baseURI));
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  return res.json() as Promise<T>;
}

export async function loadData() {
  try {
    const [idx, cond] = await Promise.all([
      json<{ generated: string; tracks: TrackIndex[] }>('data/tracks.json'),
      json<Conditions>('data/conditions.json').catch(() => null),
    ]);
    app.tracks = idx.tracks;
    app.generated = idx.generated;
    app.cond = cond;
  } catch {
    app.error = 'Die Rodelbahnen konnten nicht geladen werden. Bitte prüfe die Verbindung.';
  } finally {
    app.loading = false;
  }
}

export async function refreshConditions() {
  try {
    app.cond = await json<Conditions>('data/conditions.json');
  } catch {
    /* keep the cached conditions */
  }
}

const details = new Map<number, Promise<TrackDetail>>();
export function loadDetail(id: number): Promise<TrackDetail> {
  if (!details.has(id)) {
    const p = json<TrackDetail>(`data/tracks/${id}.json`);
    p.catch(() => details.delete(id));
    details.set(id, p);
  }
  return details.get(id)!;
}

export function geoJsonUrl() {
  return new URL('data/geo.json', document.baseURI).href;
}

// ---------- location ----------
const LOC_KEY = 'rodeln:loc';

export function locate(): Promise<void> {
  if (!('geolocation' in navigator)) {
    app.locError = 'Standort wird von diesem Gerät nicht unterstützt.';
    return Promise.resolve();
  }
  app.locating = true;
  app.locError = null;
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => {
        app.user = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy };
        app.locating = false;
        write(LOC_KEY, true);
        resolve();
      },
      (e) => {
        app.locating = false;
        app.locError = e.code === e.PERMISSION_DENIED ? 'Standortfreigabe abgelehnt. Sortiert nach Kartenausschnitt.' : 'Standort nicht verfügbar.';
        resolve();
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
    );
  });
}

/** Locate silently on start if the user allowed it before. */
export async function autoLocate() {
  try {
    const perm = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    if (perm?.state === 'granted' || (perm == null && read(LOC_KEY, false))) await locate();
  } catch {
    /* permissions API missing: wait for the user to tap locate */
  }
}
