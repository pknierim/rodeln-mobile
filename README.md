# Rodeln – mobile companion for winterrodeln.org

**Live: https://www.pascalknierim.de/rodeln-mobile/**

A map-first PWA for finding sledding tracks (Rodelbahnen) nearby, checking current conditions and opening track details.
Read-only; all content comes from [winterrodeln.org](https://www.winterrodeln.org) (GNU FDL) and links back to each source page.

Stack: Vite 8 · Svelte 5 · TypeScript · Tailwind 4 · MapLibre GL 6 · vite-plugin-pwa (Workbox).

## Quick start

```bash
npm install
npm run data        # fetches tracks, maps, huts, conditions into public/data (~70 requests, ~40 s)
npm run dev         # http://localhost:5173
```

`npm run data:conditions` refreshes only `conditions.json` (2 requests). `npm run build && npm run preview` serves the production build with the service worker.

Optional: copy `.env.example` to `.env` and set `VITE_MAPTILER_KEY`. With a key the app uses MapTiler Winter, Winter Dark, Hybrid (satellite) and MapTiler terrain; without one it uses the keyless Maptoolkit winter and dark styles, Mapterhorn terrain and EOX Sentinel-2 imagery. If MapTiler refuses the style or a tileset (wrong key, origin not allowed, quota), the app switches to the keyless styles for the session.

The key ends up in the public JavaScript bundle, so restrict it in MapTiler Cloud (Account → Keys → Allowed HTTP origins) to the domains that serve the app, e.g. `www.pascalknierim.de` and `localhost`.

## Map attribution

| Provider | What the app shows | Rule |
|---|---|---|
| MapTiler (free plan) | MapTiler logo bottom-left + "© MapTiler © OpenStreetMap contributors" | logo required on the free plan; credit visible at all times |
| Maptoolkit (keyless fallback) | Maptoolkit logo (24 px) bottom-left + "© Maptoolkit © Openstreetmap" bottom-right | community licence: always visible, never collapsed |
| EOX (satellite fallback) | "EOxCloudless by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)" | CC BY-NC-SA 4.0, non-commercial |
| Mapterhorn (terrain fallback) | "Gelände: Mapterhorn und Quellen" → mapterhorn.com/attribution (lists all elevation sources) | credit the sources |
| winterrodeln.org | "Rodelbahnen: winterrodeln.org" on the map, full GFDL credit in each track view | GNU FDL |

Credit lines come from the providers' TileJSON; the logo control (`PROVIDER` in `src/lib/map.ts`) switches with the active provider. The attribution is not collapsible, because Maptoolkit's licence forbids hiding it.

## Data

`scripts/build-data.ts` (see [docs/data-spike.md](docs/data-spike.md) for the investigation) writes:

| File | Content | Size (gzip) |
|---|---|---|
| `data/tracks.json` | index of 257 tracks: position, region, length, drop, walk time, lighting, lift, public transport, family flag, thumbnail | ~19 KB |
| `data/geo.json` | all sled-run and lift lines | ~85 KB |
| `data/tracks/<id>.json` | details: description, stops and lines, huts (Gasthausbox), parking, start/finish, map features, season reports, photo credit | 1–6 KB each |
| `data/conditions.json` | latest condition per track (WFS) + last 7 days of reports (feed) | ~6 KB |

Sources: MediaWiki API (`<Track>/Rodelbahn.json`, `<Track>/Landkarte.json`, region pages, Gasthaus pages, file pages), the MapServer WFS behind `/karte`, and the Atom feeds `/feed/berichte/…`. The WFS and feeds send no CORS headers, so the browser never calls winterrodeln.org directly; everything is prebuilt.

### Product rules (adjust in `src/lib/conditions.ts` / `scripts/build-data.ts`)

- **Condition scale**: 1 Sehr gut · 2 Gut · 3 Mittel · 4 Schlecht · 5 Geht nicht · 0 Kein Bericht. Always shown as colour + icon + label.
- **Outdated**: reports older than 3 days are dimmed and show their age.
- **Befahrbar** filter: condition 1–3 reported within the last 7 days.
- **Familie** (not in the source data): difficulty "leicht", avalanche risk none/"kaum", and ≤ 75 min walk or an uplift.
- **Mit Lift**: Gondel, Sessellift or Sonstige uplift (taxi and regular bus excluded).

## Deployment

`.github/workflows/deploy.yml` builds the data and deploys `dist/` to GitHub Pages:

- on push to `main` and nightly at 02:17 UTC: full data build;
- every 30 minutes, 05:00–21:30 UTC, November–April: conditions only (reuses the last full build from the Actions cache).

Pages is set to "GitHub Actions" as the source; optionally add the `MAPTILER_KEY` repository secret. The app uses relative paths and hash routes (`#/bahn/<slug>`), so it works under any sub-path.

Note: GitHub pauses scheduled workflows in public repositories after 60 days without repository activity. Push a commit or re-enable the workflow under Actions before each season starts.

## PWA and offline

The service worker precaches the app shell (including MapLibre and its worker) and caches at runtime:
conditions network-first; the track index stale-while-revalidate; opened track details (60 most recent, 30 days); map styles and glyphs; recently viewed map tiles (max 1,500 tiles, 7 days); photos (80, 30 days).
Tiles are only cached as the user views them, per device and for a limited time. That is the temporary personal cache MapTiler's terms allow (§5.7); there is no bulk pre-download, which MapTiler and Maptoolkit both forbid.
After one online visit the app starts offline with the last data. Icons and iOS splash screens are generated by `npm run icons` (`scripts/make-icons.py`, Pillow).

## Lighthouse (mobile, production build, gzip)

Accessibility 100 · Best Practices 100 · SEO 100 · Performance 83–88 (GPU-backed run; LCP 1.7 s, CLS 0).
The remaining blocking time is MapLibre rendering its first tiles. Headless runs without GPU score lower because WebGL is emulated in software.
Lighthouse 13 no longer has a PWA category; installability was checked manually (manifest, maskable icon, active service worker, offline start).

## Project layout

```
scripts/build-data.ts      data pipeline (Node, no dependencies)
scripts/make-icons.py      app icons + iOS splash screens
src/lib/state.svelte.ts    app state (runes): data, location, filters, favourites, routing
src/lib/map.ts             map styles, overlay layers, canvas-drawn pins/clusters
src/lib/conditions.ts      condition palette and freshness rules
src/components/            MapView, Sheet (draggable detents), TrackList, TrackDetail, MapOverlay, …
design/mockups/            approved design canvas source + rendered base maps
spike/                     data-spike raw responses and probe scripts
```
