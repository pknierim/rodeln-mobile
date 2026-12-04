import type { ExpressionSpecification, Map as MLMap, SourceSpecification, StyleSpecification } from 'maplibre-gl';
import { COND } from './conditions';
import { ICON } from './icons';
import type { Cond } from './types';
import type { StyleId } from './state.svelte';

let KEY = (import.meta.env.VITE_MAPTILER_KEY as string | undefined) || undefined;

/** Called when MapTiler refuses requests (e.g. key not allowed for this origin): use the keyless styles from now on. */
export function disableMapTiler() {
  KEY = undefined;
  cache.clear();
}
const MTK: Record<'winter' | 'dark', string> = {
  winter: 'https://styles.maptoolkit.org/winter.json', // hillshaded; 3D terrain is added on demand
  dark: 'https://styles.maptoolkit.org/dark.json',
};
export const FONT = ['Noto Sans Bold'];
const GLYPHS = 'https://fonts.maptoolkit.org/{fontstack}/{range}.pbf';

// ---------- styles ----------
async function fetchStyle(url: string): Promise<StyleSpecification> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}

function satelliteStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      s2: {
        type: 'raster',
        tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg'],
        tileSize: 256,
        maxzoom: 15,
        attribution:
          '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)',
      },
    },
    layers: [{ id: 's2', type: 'raster', source: 's2' }],
  };
}

/**
 * Maptoolkit's styles stack several ambient-occlusion hillshades, each with its own DEM source. One soft
 * hillshade looks nearly the same on a phone and costs far less per frame, so drop the rest.
 */
function lighten(style: StyleSpecification): StyleSpecification {
  const drop = new Set(['relief_hillshade_ao_min', 'relief_hillshade_ao_max', 'rocks']);
  const layers = style.layers.filter((l) => !drop.has(l.id) && !('source' in l && l.source === 'rocks'));
  const used = new Set(layers.map((l) => ('source' in l ? l.source : null)).filter(Boolean));
  const sources = Object.fromEntries(Object.entries(style.sources).filter(([k]) => used.has(k) || k === 'rgb-tiles'));
  return { ...style, layers, sources };
}

/** Whose map is on screen: decides the logo and attribution we must show. */
export type Provider = 'maptiler' | 'maptoolkit' | 'eox';
export interface ResolvedStyle {
  style: StyleSpecification;
  provider: Provider;
}

const cache = new Map<StyleId, Promise<ResolvedStyle>>();

/** MapTiler when a key is configured, otherwise the keyless Maptoolkit styles / EOX imagery. Falls back on any error. */
export function resolveStyle(id: StyleId): Promise<ResolvedStyle> {
  if (!cache.has(id)) {
    const p = (async (): Promise<ResolvedStyle> => {
      if (KEY) {
        const ids = id === 'winter' ? ['winter-v2'] : id === 'dark' ? ['winter-v2-dark', 'streets-v2-dark'] : ['hybrid'];
        for (const m of ids) {
          try {
            return { style: await fetchStyle(`https://api.maptiler.com/maps/${m}/style.json?key=${KEY}`), provider: 'maptiler' };
          } catch {
            /* key missing for this origin, or style unavailable: try the next one */
          }
        }
      }
      if (id === 'satellite') return { style: satelliteStyle(), provider: 'eox' };
      return { style: lighten(await fetchStyle(MTK[id])), provider: 'maptoolkit' };
    })();
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return cache.get(id)!;
}

export const usesMapTiler = () => !!KEY;

export function demSource(): SourceSpecification {
  return KEY
    ? { type: 'raster-dem', url: `https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json?key=${KEY}`, tileSize: 256 }
    : {
        type: 'raster-dem',
        tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'],
        encoding: 'terrarium',
        tileSize: 512,
        maxzoom: 15,
        // Mapterhorn lists every underlying elevation source and licence on its attribution page
        attribution: 'Gelände: <a href="https://mapterhorn.com/attribution/" target="_blank" rel="noopener">Mapterhorn und Quellen</a>',
      };
}

/** Prefer a DEM the style already loads (MapTiler `terrain-rgb`, Maptoolkit `rgb-tiles`) over a second one. */
export function terrainSource(map: MLMap): string {
  return ['terrain-rgb', 'rgb-tiles'].find((id) => map.getSource(id)) ?? 'wr-dem';
}

/**
 * Provider logos the terms require next to the map (MapTiler free plan; Maptoolkit community licence, min. 24 px).
 * The "© … © OpenStreetMap" credit lines come from the providers' TileJSON and are shown by MapLibre's attribution.
 */
export const PROVIDER: Record<Provider, { logo: string | null; logoWidth: number; logoHeight: number; href: string; name: string }> = {
  maptiler: { logo: 'attribution/maptiler.svg', logoWidth: 67, logoHeight: 20, href: 'https://www.maptiler.com/', name: 'MapTiler' },
  maptoolkit: { logo: 'attribution/maptoolkit.svg', logoWidth: 74, logoHeight: 24, href: 'https://www.maptoolkit.com/', name: 'Maptoolkit' },
  eox: { logo: null, logoWidth: 0, logoHeight: 0, href: 'https://cloudless.eox.at', name: 'EOX' },
};
/** The sled runs and pins on top of the base map are winterrodeln.org data (GNU FDL). */
export const DATA_CREDIT = 'Rodelbahnen: <a href="https://www.winterrodeln.org" target="_blank" rel="noopener">winterrodeln.org</a>';

// ---------- images (drawn on demand, so they survive style switches) ----------
const DPR = 2;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w * DPR;
  c.height = h * DPR;
  const ctx = c.getContext('2d')!;
  ctx.scale(DPR, DPR);
  return { c, ctx };
}

function icon(ctx: CanvasRenderingContext2D, path: string, cx: number, cy: number, size: number, color: string, width = 2.6) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(path));
  ctx.restore();
}

function disc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string, ring: string, ringW: number) {
  ctx.save();
  ctx.shadowColor = 'rgba(11,22,40,0.32)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = ring;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r - ringW, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawPin(c: Cond, stale: boolean, selected: boolean) {
  const st = COND[c];
  if (c === 0 && !selected) {
    const { c: cv, ctx } = canvas(18, 18);
    disc(ctx, 9, 9, 7, st.solid, '#FFFFFF', 2);
    return cv;
  }
  const size = selected ? 44 : stale ? 26 : 32;
  const { c: cv, ctx } = canvas(size + 8, size + 8);
  const m = (size + 8) / 2;
  if (selected) {
    ctx.beginPath();
    ctx.arc(m, m, size / 2 + 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(22,104,176,0.25)';
    ctx.fill();
  }
  disc(ctx, m, m, size / 2, st.solid, '#FFFFFF', selected ? 3.5 : 2.5);
  if (stale) {
    ctx.beginPath();
    ctx.arc(m, m, size / 2 - 2.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fill();
  }
  icon(ctx, st.icon, m, m, size * 0.5, st.fg, 2.8);
  return cv;
}

function drawCluster(best: number, count: number, dark: boolean) {
  const label = count > 99 ? '99+' : String(count);
  const size = label.length > 2 ? 46 : label.length > 1 ? 40 : 36;
  const { c: cv, ctx } = canvas(size + 8, size + 8);
  const m = (size + 8) / 2;
  const cond = (Object.keys(COND) as unknown as Cond[]).find((k) => COND[k].rank === best) ?? 0;
  disc(ctx, m, m, size / 2, dark ? '#EAF1FA' : '#0B1628', best > 0 ? COND[cond].solid : '#FFFFFF', 3.5);
  ctx.fillStyle = dark ? '#0B1628' : '#FFFFFF';
  ctx.font = '800 14px Inter, -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, m, m + 0.5);
  return cv;
}

function drawPoi(kind: string) {
  const { c: cv, ctx } = canvas(34, 34);
  const colors: Record<string, string> = { hut: '#1668B0', parking: '#0B1628', bus: '#0B1628', start: '#0E9F6E', finish: '#0B1628' };
  const r = 13;
  ctx.save();
  ctx.shadowColor = 'rgba(11,22,40,0.3)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.roundRect(17 - r, 17 - r, r * 2, r * 2, 9);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(17 - r + 2, 17 - r + 2, r * 2 - 4, r * 2 - 4, 7);
  ctx.fillStyle = colors[kind] ?? '#0B1628';
  ctx.fill();
  if (kind === 'parking') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 14px Inter, -apple-system, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', 17, 17.5);
  } else {
    const p = kind === 'hut' ? ICON.hut : kind === 'bus' ? ICON.bus : kind === 'start' ? ICON.mountain : ICON.flag;
    icon(ctx, p, 17, 17, 15, '#FFFFFF', 2.4);
  }
  return cv;
}

export function registerImages(map: MLMap) {
  // MapLibre 6: only a resolver can supply an image for the current request (event listeners are too late)
  map.setMissingStyleImageResolver((id: string) => {
    let cv: HTMLCanvasElement | null = null;
    let m: RegExpMatchArray | null;
    if ((m = id.match(/^pin-(\d)(-s)?(-sel)?$/))) cv = drawPin(Number(m[1]) as Cond, !!m[2], !!m[3]);
    else if ((m = id.match(/^cl-(\d)-(\d+)-(d|l)$/))) cv = drawCluster(Number(m[1]), Number(m[2]), m[3] === 'd');
    else if ((m = id.match(/^poi-(\w+)$/))) cv = drawPoi(m[1]);
    if (!cv || map.hasImage(id)) return;
    const ctx = cv.getContext('2d')!;
    map.addImage(id, ctx.getImageData(0, 0, cv.width, cv.height), { pixelRatio: DPR });
  });
}

// ---------- overlay ----------
export const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const condColor: ExpressionSpecification = [
  'match', ['get', 'c'],
  1, COND[1].solid, 2, COND[2].solid, 3, COND[3].solid, 4, COND[4].solid, 5, COND[5].solid,
  COND[0].solid,
];

export function addOverlay(map: MLMap, dark: boolean) {
  const ink = dark ? '#EAF1FA' : '#0B1628';
  const halo = dark ? '#0B1628' : '#FFFFFF';

  if (!map.getSource('wr-dem')) map.addSource('wr-dem', demSource());
  for (const id of ['wr-lines', 'wr-tracks', 'wr-user', 'wr-detail']) {
    if (!map.getSource(id)) {
      map.addSource(
        id,
        id === 'wr-tracks'
          ? { type: 'geojson', data: EMPTY, cluster: true, clusterRadius: 44, clusterMaxZoom: 10, clusterProperties: { best: ['max', ['get', 'rank']] } }
          : { type: 'geojson', data: EMPTY },
      );
    }
  }

  // hillshade for imagery without relief
  if (map.getLayer('s2') && !map.getLayer('wr-hillshade')) {
    map.addLayer({ id: 'wr-hillshade', type: 'hillshade', source: 'wr-dem', paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#0B1628' } });
  }

  const lineFilter = (t: string): ExpressionSpecification => ['all', ['==', ['get', 't'], t], ['!=', ['get', 'hidden'], true]];
  map.addLayer({
    id: 'wr-lift', type: 'line', source: 'wr-lines', minzoom: 11, filter: lineFilter('lift'),
    paint: { 'line-color': ink, 'line-opacity': 0.55, 'line-width': 1.5, 'line-dasharray': [2, 2] },
  });

  // separate uphill walking paths ("gehweg"): neutral dashed line, so it never reads as a condition colour.
  // All tracks from zoom 12; the open track's path at any zoom and a little bolder.
  const walk: ExpressionSpecification = ['==', ['get', 't'], 'gehweg'];
  const sel: ExpressionSpecification = ['==', ['get', 'sel'], true];
  const walkLayers = (id: string, filter: ExpressionSpecification, minzoom: number, w: number) => {
    map.addLayer({
      id: `${id}-case`, type: 'line', source: 'wr-lines', minzoom, filter,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': halo, 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3 * w, 15, 6 * w] },
    });
    map.addLayer({
      id, type: 'line', source: 'wr-lines', minzoom, filter,
      layout: { 'line-join': 'round' },
      paint: { 'line-color': ink, 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4 * w, 15, 2.6 * w], 'line-dasharray': [1.6, 1.2] },
    });
  };
  walkLayers('wr-walk', ['all', walk, ['!=', ['get', 'hidden'], true], ['!', sel]], 12, 1);
  walkLayers('wr-walk-sel', ['all', walk, sel], 0, 1.25);

  map.addLayer({
    id: 'wr-lines-case', type: 'line', source: 'wr-lines', filter: lineFilter('rodelbahn'),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': halo, 'line-opacity': 0.9, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 2, 11, 5.5, 15, 11] },
  });
  map.addLayer({
    id: 'wr-lines', type: 'line', source: 'wr-lines', filter: lineFilter('rodelbahn'),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': condColor,
      'line-opacity': ['case', ['get', 'stale'], 0.6, 1],
      'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1, 11, 3, 15, 6.5],
    },
  });
  map.addLayer({
    id: 'wr-lines-sel', type: 'line', source: 'wr-lines', filter: ['all', ['==', ['get', 't'], 'rodelbahn'], ['==', ['get', 'sel'], true]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': condColor, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 3, 11, 6, 15, 10] },
  });

  map.addLayer({
    id: 'wr-clusters', type: 'symbol', source: 'wr-tracks', filter: ['has', 'point_count'],
    layout: {
      'icon-image': ['concat', 'cl-', ['to-string', ['get', 'best']], '-', ['to-string', ['get', 'point_count']], dark ? '-d' : '-l'],
      'icon-allow-overlap': true,
    },
  });
  map.addLayer({
    id: 'wr-pins', type: 'symbol', source: 'wr-tracks', filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': ['concat', 'pin-', ['to-string', ['get', 'c']], ['case', ['get', 'stale'], '-s', '']],
      'icon-allow-overlap': true,
      'symbol-sort-key': ['-', 10, ['get', 'rank']],
      'text-field': ['step', ['zoom'], '', 10.5, ['get', 'name']],
      'text-font': FONT,
      'text-size': 12,
      'text-offset': [0, 1.3],
      'text-anchor': 'top',
      'text-optional': true,
      'text-max-width': 9,
    },
    paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.6 },
  });

  map.addLayer({ id: 'wr-user-halo', type: 'circle', source: 'wr-user', paint: { 'circle-radius': 20, 'circle-color': '#1E7FE0', 'circle-opacity': 0.16, 'circle-pitch-alignment': 'map' } });
  map.addLayer({ id: 'wr-user', type: 'circle', source: 'wr-user', paint: { 'circle-radius': 7, 'circle-color': '#1E7FE0', 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 } });

  map.addLayer({
    id: 'wr-detail', type: 'symbol', source: 'wr-detail', filter: ['!=', ['get', 'kind'], 'selected'],
    layout: {
      'icon-image': ['concat', 'poi-', ['get', 'kind']],
      'icon-allow-overlap': true,
      'text-field': ['get', 'label'],
      'text-font': FONT,
      'text-size': 12,
      'text-offset': [0, 1.5],
      'text-anchor': 'top',
      'text-optional': true,
    },
    paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.6 },
  });
  map.addLayer({
    id: 'wr-pin-sel', type: 'symbol', source: 'wr-detail', filter: ['==', ['get', 'kind'], 'selected'],
    layout: { 'icon-image': ['concat', 'pin-', ['to-string', ['get', 'c']], '-sel'], 'icon-allow-overlap': true },
  });
}

export function sky(dark: boolean) {
  return dark
    ? { 'sky-color': '#04091A', 'horizon-color': '#16294A', 'fog-color': '#0B1628', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8 }
    : { 'sky-color': '#9CC6EB', 'horizon-color': '#E6F0FA', 'fog-color': '#F2F6FA', 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.85 };
}
