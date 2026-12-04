<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { AttributionControl, LngLatBounds, Map as MapLibre, setWorkerUrl, type GeoJSONSource, type IControl, type Map as MLMap } from 'maplibre-gl';
  // MapLibre v6 resolves its worker relative to its own module, which bundlers move; let Vite bundle it instead.
  import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
  import 'maplibre-gl/dist/maplibre-gl.css';
  import { app, geoJsonUrl, loadDetail, mapApi, openTrack } from '../lib/state.svelte';
  import { addOverlay, DATA_CREDIT, disableMapTiler, EMPTY, PROVIDER, registerImages, resolveStyle, sky, terrainSource, usesMapTiler, type Provider } from '../lib/map';
  import { COND } from '../lib/conditions';
  import { bearing } from '../lib/format';
  import type { TrackDetail } from '../lib/types';

  setWorkerUrl(workerUrl);

  let el: HTMLDivElement;
  let map: MLMap | undefined;
  let ready = $state(false);
  let lines: GeoJSON.FeatureCollection | null = null;
  let detail: TrackDetail | null = null;
  let lastSel: number | null = null;
  let appliedStyle: string | null = null;

  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  let systemDark = $state(mq.matches);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const styleId = $derived(app.style ?? (systemDark ? 'dark' : 'winter'));
  const darkOverlay = $derived(styleId !== 'winter');

  const src = (id: string) => map?.getSource(id) as GeoJSONSource | undefined;

  /** Provider logo, required by MapTiler (free plan) and Maptoolkit (community licence). */
  class LogoControl implements IControl {
    el = document.createElement('div');
    onAdd() {
      this.el.className = 'maplibregl-ctrl wr-logo';
      return this.el;
    }
    onRemove() {
      this.el.remove();
    }
    set(p: Provider) {
      const { logo, logoWidth, logoHeight, href, name } = PROVIDER[p];
      this.el.replaceChildren();
      this.el.hidden = !logo;
      if (!logo) return;
      const a = Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener' });
      a.setAttribute('aria-label', `Karte von ${name}`);
      const img = Object.assign(document.createElement('img'), { src: logo, alt: name, width: logoWidth, height: logoHeight });
      img.style.height = `${logoHeight}px`;
      img.style.width = `${logoWidth}px`;
      a.append(img);
      this.el.append(a);
    }
  }
  const logo = new LogoControl();

  let lastPush = '';
  function pushData(force = false) {
    if (!map || !src('wr-tracks')) return;
    const sel = app.selected?.id ?? null;
    // distances change on every pan but the map does not need them: only re-upload when what is drawn changes
    const key = `${lines ? 'L' : '-'}|${app.cond?.generated}|${sel}|${app.filtered.map((r) => r.t.id).join(',')}`;
    if (!force && key === lastPush) return;
    lastPush = key;
    const visible = new Set(app.filtered.map((r) => r.t.id));
    src('wr-tracks')!.setData({
      type: 'FeatureCollection',
      features: app.rows
        .filter((r) => visible.has(r.t.id))
        .map((r) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [r.t.lon, r.t.lat] },
          properties: { id: r.t.id, slug: r.t.slug, name: r.t.name, c: r.s.c, stale: r.s.stale, rank: r.s.stale ? 0 : COND[r.s.c].rank },
        })),
    });
    if (lines) {
      const st = new Map(app.rows.map((r) => [r.t.id, r.s]));
      src('wr-lines')!.setData({
        type: 'FeatureCollection',
        features: lines.features.map((f: GeoJSON.Feature) => {
          const id = (f.properties as { id: number }).id;
          const s = st.get(id);
          return { ...f, properties: { ...f.properties, c: s?.c ?? 0, stale: s?.stale ?? false, hidden: !visible.has(id) && id !== sel, sel: id === sel } };
        }),
      });
    }
  }

  function pushUser() {
    const u = app.user;
    src('wr-user')?.setData(u ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [u.lon, u.lat] }, properties: {} }] } : EMPTY);
  }

  function pushDetail() {
    const t = app.selected;
    if (!t) return src('wr-detail')?.setData(EMPTY);
    const s = app.rows.find((r) => r.t.id === t.id)?.s;
    const f: GeoJSON.Feature[] = [{ type: 'Feature', geometry: { type: 'Point', coordinates: [t.lon, t.lat] }, properties: { kind: 'selected', c: s?.c ?? 0 } }];
    const pt = (lon: number, lat: number, kind: string, label = '') => f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { kind, label } });
    if (detail?.id === t.id) {
      for (const x of detail.map?.features ?? []) {
        if (x.geometry.type !== 'Point') continue;
        const [lon, lat] = x.geometry.coordinates;
        const p = (x.properties ?? {}) as { type?: string; name?: string };
        if (p.type === 'gasthaus') pt(lon, lat, 'hut', p.name ?? '');
        else if (p.type === 'parkplatz') pt(lon, lat, 'parking');
        else if (p.type === 'haltestelle') pt(lon, lat, 'bus');
      }
      if (detail.start) pt(detail.start.lon, detail.start.lat, 'start', detail.start.ele ? `Start ${detail.start.ele} m` : 'Start');
      if (detail.finish) pt(detail.finish.lon, detail.finish.lat, 'finish', detail.finish.ele ? `Ziel ${detail.finish.ele} m` : 'Ziel');
    }
    src('wr-detail')?.setData({ type: 'FeatureCollection', features: f });
  }

  function applyTerrain() {
    if (!map) return;
    const source = terrainSource(map);
    try {
      map.setTerrain(app.terrain || app.selected ? { source, exaggeration: 1.35 } : null);
    } catch {
      /* style without DEM support */
    }
  }

  function onStyle() {
    if (!map) return;
    addOverlay(map, darkOverlay);
    try {
      (map as unknown as { setSky?: (s: unknown) => void }).setSky?.(sky(darkOverlay));
    } catch {
      /* older style spec */
    }
    applyTerrain();
    pushData(true);
    pushUser();
    pushDetail();
    // ready as soon as our layers exist: no need to wait for every initial tile ('load') before flying to a track
    ready = true;
  }

  async function applyStyle(id: typeof styleId) {
    if (!map || appliedStyle === id) return;
    appliedStyle = id;
    const r = await resolveStyle(id).catch(() => resolveStyle('winter'));
    if (appliedStyle !== id) return;
    logo.set(r.provider);
    map.setStyle(r.style, { diff: false });
  }

  async function focus() {
    if (!map) return;
    const t = app.selected;
    if (!t) {
      if (lastSel != null) {
        lastSel = null;
        detail = null;
        pushDetail();
        pushData();
        applyTerrain();
        map.easeTo({ pitch: app.terrain ? 50 : 0, bearing: 0, duration: reduce ? 0 : 900 });
      }
      return;
    }
    if (t.id === lastSel) return;
    lastSel = t.id;
    applyTerrain();
    pushData();
    pushDetail();
    const d = await loadDetail(t.id).catch(() => null);
    if (app.selected?.id !== t.id || !map) return;
    detail = d;
    pushDetail();
    const b = new LngLatBounds([t.lon, t.lat], [t.lon, t.lat]);
    for (const f of d?.map?.features ?? []) {
      // frame the run and its separate uphill path
      const kind = (f.properties as { type?: string })?.type;
      if (f.geometry.type === 'LineString' && (kind === 'rodelbahn' || kind === 'gehweg')) for (const c of f.geometry.coordinates) b.extend(c as [number, number]);
    }
    for (const p of [d?.start, d?.finish]) if (p) b.extend([p.lon, p.lat]);
    const brg = d?.start && d?.finish ? bearing(d.finish, d.start) : map.getBearing();
    // frame for the final tilt, inside the area above the sheet (absolutePadding returns that padding with the camera)
    const cam = map.cameraForBounds(b, {
      padding: { top: 120, bottom: Math.round(window.innerHeight * 0.5) + 20, left: 48, right: 48 },
      absolutePadding: true,
      bearing: brg,
      pitch: 50,
      maxZoom: 15,
    });
    if (!cam) return;
    const opts = { ...cam, pitch: 50, duration: reduce ? 0 : 1800, essential: true };
    // afterwards make the visible area above the sheet the rotation pivot, so the compass reset keeps the track in view.
    // Only react to the moveend of this flight (tagged via event data): other camera events must not cut it short.
    const m = map;
    const tag = { wrFocus: t.id };
    const settle = (e: object) => {
      if ((e as { wrFocus?: number }).wrFocus !== t.id) return;
      m.off('moveend', settle);
      if (app.selected?.id !== t.id) return;
      const P = { top: 120, bottom: Math.round(window.innerHeight * 0.5) + 20, left: 0, right: 0 };
      const { clientWidth: w, clientHeight: h } = m.getContainer();
      m.jumpTo({ center: m.unproject([w / 2, (P.top + h - P.bottom) / 2]), padding: P });
    };
    m.on('moveend', settle);
    if (reduce) map.jumpTo(opts, tag);
    else map.flyTo(opts, tag);
  }

  onMount(() => {
    let cancelled = false;
    const onMq = (e: MediaQueryListEvent) => (systemDark = e.matches);
    mq.addEventListener('change', onMq);

    (async () => {
      // let the list paint first; the map is heavy and not needed for the first contentful frame
      await new Promise<void>((r) => ('requestIdleCallback' in window ? requestIdleCallback(() => r(), { timeout: 1500 }) : setTimeout(r, 400)));
      if (cancelled) return;
      const first = styleId;
      const resolved = await resolveStyle(first).catch(() => resolveStyle('winter'));
      if (cancelled) return;
      appliedStyle = first;
      const m = new MapLibre({
        container: el,
        style: resolved.style,
        center: [app.center.lon, app.center.lat],
        zoom: 8.4,
        maxPitch: 70,
        attributionControl: false,
        renderWorldCopies: false,
        fadeDuration: 0, // label fades cost a repaint per frame while the first tiles arrive
        pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
      });
      map = m;
      // `?debug` exposes the map for inspection in the browser console
      if (location.search.includes('debug')) Object.assign(window, { __rodeln: { map: m, ready: () => ready, app, lines: () => lines, push: () => pushData(true) } });
      // credits must stay visible (Maptoolkit community licence, MapTiler terms): no collapsed "i" button
      m.addControl(new AttributionControl({ compact: false, customAttribution: DATA_CREDIT }), 'bottom-right');
      m.addControl(logo, 'bottom-left');
      logo.set(resolved.provider);
      registerImages(m);
      // a key that loads the style but is refused for tiles (origin restriction, quota) would leave a blank map;
      // a single refused tile is not enough, but a refused tileset description or repeated refusals are
      let refusals = 0;
      m.on('error', (e) => {
        const err = (e as { error?: { status?: number; url?: string } }).error;
        const refused = usesMapTiler() && (err?.status === 401 || err?.status === 403) && !!err.url?.includes('api.maptiler.com');
        if (refused && (/tiles\.json|style\.json/.test(err!.url!) || ++refusals >= 5)) {
          console.warn(`MapTiler refused ${err!.url!.replace(/key=[^&]+/, 'key=…')} (${err!.status}); using the keyless map styles.`);
          disableMapTiler();
          const id = appliedStyle as typeof styleId;
          appliedStyle = null;
          void applyStyle(id);
        }
      });
      let raf = 0;
      m.on('rotate', () => {
        if (!raf) raf = requestAnimationFrame(() => ((raf = 0), (app.bearing = m.getBearing())));
      });
      m.on('moveend', () => (app.bearing = m.getBearing()));
      m.on('style.load', onStyle);
      m.on('moveend', (e) => {
        // only user pans re-sort the list; programmatic camera moves (padding, track focus) must not
        if (!(e as { originalEvent?: Event }).originalEvent || app.selected) return;
        const c = m.getCenter();
        app.center = { lat: c.lat, lon: c.lng };
      });
      m.on('click', 'wr-pins', (e) => {
        const slug = e.features?.[0]?.properties?.slug;
        if (slug) openTrack(slug);
      });
      m.on('click', 'wr-clusters', async (e) => {
        const f = e.features?.[0];
        if (!f) return;
        const zoom = await src('wr-tracks')!.getClusterExpansionZoom(f.properties!.cluster_id);
        m.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: zoom + 0.4, duration: reduce ? 0 : 600 });
      });
      for (const l of ['wr-pins', 'wr-clusters']) {
        m.on('mouseenter', l, () => (m.getCanvas().style.cursor = 'pointer'));
        m.on('mouseleave', l, () => (m.getCanvas().style.cursor = ''));
      }
      mapApi.flyTo = (p, zoom = 11) => m.flyTo({ center: [p.lon, p.lat], zoom, pitch: 0, bearing: 0, duration: reduce ? 0 : 1200, essential: true });
      mapApi.resetNorth = () => m.easeTo({ bearing: 0, duration: reduce ? 0 : 500 });

      lines = await fetch(geoJsonUrl())
        .then((r) => r.json())
        .catch(() => null);
      if (cancelled) return;
      // the lines usually arrive after the style: push them as soon as our sources exist (pushData checks that)
      pushData(true);
    })();

    return () => {
      cancelled = true;
      mq.removeEventListener('change', onMq);
      mapApi.flyTo = undefined;
      mapApi.resetNorth = undefined;
      map?.remove();
    };
  });

  $effect(() => {
    const id = styleId;
    if (ready) void applyStyle(id);
  });
  $effect(() => {
    void app.filtered;
    void app.rows;
    if (ready) pushData();
  });
  $effect(() => {
    void app.user;
    if (ready) pushUser();
  });
  $effect(() => {
    void app.selected;
    if (ready) void focus();
  });
  // keep the map's visual centre above the sheet in list mode
  let paddedOnce = false;
  $effect(() => {
    const d = app.detent;
    if (!ready || !map || app.selected || d === 'full') return;
    const bottom = untrack(() => Math.min(app.sheetPx, Math.round(window.innerHeight * 0.55)));
    map.easeTo({ padding: { top: 110, bottom, left: 0, right: 0 }, duration: reduce || !paddedOnce ? 0 : 400 });
    paddedOnce = true;
  });

  let prevTerrain = app.terrain;
  $effect(() => {
    const on = app.terrain;
    if (!ready || !map || on === prevTerrain) return;
    prevTerrain = on;
    applyTerrain();
    if (!app.selected) map.easeTo({ pitch: on ? 50 : 0, duration: reduce ? 0 : 800 });
  });
</script>

<div class="absolute inset-0">
  <div bind:this={el} class="h-full w-full" role="region" aria-label="Karte der Rodelbahnen"></div>
</div>
