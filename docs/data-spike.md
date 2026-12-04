# Data spike — winterrodeln.org (2026-12-04)

Probed with ~45 low-volume requests, User-Agent `WinterrodelnMobile-DataSpike/0.1`.
Raw responses are kept locally in `spike/raw/` (not committed) so development does not need to hit their server again.

## TL;DR

- **No wikitext/infobox parsing needed for tracks.** Every track has structured JSON subpages:
  `<Track>/Rodelbahn.json` (facts) and `<Track>/Landkarte.json` (GeoJSON: run line, walk-up, lifts, huts, stops, parking).
- **Current conditions** come from two non-API endpoints used by `/karte`: a MapServer WFS (latest report per track)
  and Atom feeds with the report texts. **Neither sends CORS headers.**
- **Decision: static build, two cadences.** `tracks.json` + geometry nightly; conditions/reports every ~15–60 min
  via an edge-cached proxy (or an hourly Action). No live browser → winterrodeln.org calls.
- **Contact the maintainers first:** `robots.txt` disallows `/mediawiki/` (which contains `api.php`).

## 1. MediaWiki Action API

| | |
|---|---|
| Endpoint | `https://www.winterrodeln.org/mediawiki/api.php` (`/w/api.php` → 404) |
| Version | MediaWiki 1.43.13, `lang=de-formal` |
| CORS | `origin=*` → `Access-Control-Allow-Origin: *` ✅ |
| Caching | `Cache-Control: private, must-revalidate, max-age=0` → every call hits PHP, no CDN |
| Coordinates | **No GeoData extension** → `prop=coordinates` does not exist. Positions live in the JSON pages. |
| Custom modules | `action=wrjson&table=wrregioncache|wrsledruncache|wrsledrunjsoncache` → only returns `{"status":"success","count":N}` (no rows) |
| Custom extensions | Winterrodeln Geo / JSON / Map / Report / Semantic / Video, DynamicPageList3, MobileFrontend |

Useful calls:

```
# 275 tracks (single page, no continuation)
?action=query&list=categorymembers&cmtitle=Kategorie:Rodelbahn&cmlimit=500&format=json&formatversion=2

# Structured data, 50 titles per request (12 requests for all tracks + maps)
?action=query&titles=A/Rodelbahn.json|B/Rodelbahn.json|…&prop=revisions&rvprop=content|timestamp&rvslots=main&format=json&formatversion=2

# Region membership (rendered <rodelbahntabelle>), 1 request per region page
?action=parse&page=Nordtirol&prop=text&format=json&formatversion=2
```

## 2. What `/karte` loads (`/karte/sledmap-pc.js`, OpenLayers 2)

### a) MapServer WFS — latest condition per track ⭐

```
https://www.winterrodeln.org/cgi-bin/mapserv?map=/home/philipp/etc/winterrodeln.org/sledmap/mapserver_sledmap.map
  &SERVICE=WFS&VERSION=1.0.0&REQUEST=GetFeature&TYPENAME=sledrun
```

- Layers: `sledrun` (point + attributes), `sledrun_point` (hut/parking/stop), `sledrun_path` (lines). EPSG:3857, **GML2 only** (GeoJSON output → exception).
- All 255 `sledrun` features in one request: **316 KB, 0.3 s**. No CORS.
- Attributes: `page_id, page_title, top_elevation, bottom_elevation, length, walkup_time, night_light (0/1), sled_rental (0/1),
  public_transport (1–6), image, forum_id, under_construction, report_id, date_report, condition (0–5), author_name`.
- `condition`/`date_report` = **latest report ever**, not time-boxed (one track still shows a Jan 2026 report) → the app must age it.

### b) Report feeds (Atom + `wr:report` namespace)

| URL | Content |
|---|---|
| `/feed/berichte/alle` | all reports of the last ~7 days (today: 77 reports, 29 tracks, 77 KB) |
| `/feed/berichte/bahnen/{page_id}` | reports for one track (14 entries for Birgitzer Alm) |

Each entry has `<wr:report report_id page_id page_title date_report date_entry condition author_name author_username>text</wr:report>`
plus `georss:point`. No CORS, no cache headers. (`/feed/berichte/` and `/feed/` → 404.)

### Condition scale (from `REPORTCONDITION_TEXT`)

| code | label | proposed chip |
|---|---|---|
| 1 | Sehr gut | deep green |
| 2 | Gut | green |
| 3 | Mittelmäßig | amber |
| 4 | Schlecht | orange-red |
| 5 | Geht nicht | red, "nicht befahrbar" (closest to *gesperrt*; there is no separate closed state) |
| 0 | Keine Beurteilung | neutral grey |
| — | report older than N days | grey "veraltet" + date (app-side rule) |

`under_construction` (icon suffix `_1`) means the **wiki entry** is incomplete, not that the track is closed.

## 3. Track data model (`<Track>/Rodelbahn.json`)

Coverage across all 275 tracks. Field → app feature:

| App need | Field(s) | Coverage | Notes |
|---|---|---|---|
| Position | `position {longitude, latitude}` | 260 | also `top.position`, `bottom.position` |
| Length | `length` (m) | 250 | |
| Drop | `top.elevation − bottom.elevation` | 255 | slope % derivable |
| Walking time | `walkup_time` (min) | 218 | + `walkup_time_note`, `walkup_separate` Ja/Teilweise/Nein |
| Lift / uplift | `walkup_supports[].type` | 108 | Gondel 56, Sonstige 23, Sessellift 20, Taxi 6, Linienbus 3; plus `lift` lines in Landkarte.json (110) |
| Lighting | `nightlight_possible` | 252 | Ja 76 / Teilweise 4 / Nein 172; `nightlight_weekdays`, `nightlight_description` |
| Public transport | `public_transport` | 232 | Sehr gut / Gut / Mittelmäßig / Schlecht / Ja / Nein (WFS codes 1–6 in this order); `public_transport_stops[]` with lines, walk distance/time, VAO ids |
| Guesthouse | `gastronomy[].wr_page.title` | 228 | → `<Name> (Gasthaus)` page uses a **wikitext template `{{Gasthausbox}}`** (position, height, phone, homepage, image, rental, overnight) — the only template we need to parse |
| Difficulty | `difficulty` | 164 | leicht 62 / mittel 84 / schwer 18 |
| Avalanches | `avalanches` | 196 | kaum / selten / gelegentlich / häufig |
| Sled rental | `sled_rental_direct`, `sled_rental[]` | 237 | |
| Other | `description` (wikitext!), `image`, `info_phone[]`, `info_web[]`, `webcams[]`, `car_parking[]`, `car_distances[]`, `operator`, `tiroler_naturrodelbahn_gütesiegel` (58), `forum_id`, `sledrun_list` (nearby tracks) | | |
| Visibility | `show_in_overview` false for 3; `entry_under_construction` true for 71 | | |

`<Track>/Landkarte.json` (250 tracks): GeoJSON FeatureCollection + `wr_properties {lat, lon, zoom}`.
Lines: `rodelbahn` 294, `gehweg` 134, `lift` 110, `alternative` 86. Points: `gasthaus` 322, `parkplatz` 280, `haltestelle` 272,
`punkt` 62, `achtung` 18, `foto` 5, `verleih` 5. Total ≈ 21k vertices.

### Regions

Not stored on the track. Region pages render `<rodelbahntabelle><region>…</region></rodelbahntabelle>` from server-side
region polygons that are not exposed. Parsing the 11 top-level region pages assigns **258 / 275** tracks
(the remaining 17 are all `entry_under_construction` stubs, 15 of them without position):

Nordtirol 133 · Schweiz 45 · Vorarlberg 30 · Südtirol 25 · Osttirol 18 · Steiermark 6 · Niederösterreich 6 · Oberösterreich 2 · Salzburg 1 · Liechtenstein 1 · Kärnten 0.
Sub-regions (Innsbruck, Stubaital, Wipptal, Ötztal, …) are available the same way if we want finer filters.

### Images & licensing

- Thumbs: `/mediawiki/images/thumb/<h>/<hh>/<File>/800px-<File>` (allowed by robots.txt; URL via `prop=imageinfo&iiurlwidth=800`).
- `extmetadata` is empty → license + photographer are in the **file page wikitext** (`{{GFDL}}`, "Fotograf: …").
  Fetch per image in the build (batched) and show per-image credit.
- Text content is GNU FDL → attribution + link to each source page in the detail view.

## 4. Decision

**Static build, no live calls from the browser.**

Why not live: WFS and feeds have no CORS; the API has CORS but no HTTP caching (every user = PHP hits on a volunteer server);
`robots.txt` disallows `/mediawiki/`; offline would be impossible.

| Artifact | Source | Cadence | Upstream cost | Size |
|---|---|---|---|---|
| `tracks.json` (index for map/list/filters) | Rodelbahn.json ×275 + region pages + WFS | nightly | ~30 requests | **10 KB gzip** (257 tracks) |
| `geo.json` (all lines/POIs, 5-decimal coords) | Landkarte.json ×250 | nightly | (same batch) | **127 KB gzip** |
| `tracks/<id>.json` (detail, lazy) | Rodelbahn.json + Gasthausbox + image credits | nightly | ~10 requests | 1–6 KB each (345 KB all) |
| `conditions.json` (latest condition + last 7 days of reports) | WFS `sledrun` + `/feed/berichte/alle` | **15–60 min in season** | 2 requests per refresh | ~20–40 KB |

Nightly build can be incremental (`prop=info` → `lastrevid`, refetch only changed pages), but a full run is already only ~30 requests.

Conditions are the only freshness-sensitive data. Two options:

1. **Edge-cached proxy (recommended if hosting on Cloudflare Pages):** one Pages Function `/api/conditions` fetches WFS + feed,
   converts to compact JSON, caches 15 min (`stale-while-revalidate`). Upstream load is capped at ≤8 requests/hour regardless of user count. Fresh, still gentle.
2. **Hourly GitHub Action:** same transform, deploys `conditions.json` as a static file. No server code, but up to ~1 h stale and Actions cron can lag.

Per-track report history older than 7 days (`/feed/berichte/bahnen/{id}`) is not needed for the MVP; the detail view can link out to the wiki for older reports.

## 5. Gaps and open questions

- **Family-friendly** has no field. Proposal: `difficulty == leicht` AND `avalanches ∈ {kaum, null}` AND (`walkup_time ≤ 60` OR lift support). Needs sign-off.
- **"Lift" filter** = `walkup_supports` contains Gondel/Sessellift (Taxi/Linienbus count as "Aufstiegshilfe"?).
- **Stub entries** (71 `entry_under_construction`): show with an "Eintrag unvollständig" hint, or hide those without length/walk time?
- `description` and `public_transport_description` are wikitext (`''italic''`, `[[links]]`, `[url text]`, `*` lists) → small converter in the build.
- Duplicates exist (`Hinterriss` / `Hinterriß`, both stubs) → dedupe by `show_in_overview` / position.
- Reports are German free text written by users; show as-is with author + date.

## 6. Etiquette / next steps with maintainers

- The `Winterrodeln:Impressum` page lists the project lead and contact address. Ask **before** running the scheduled build, because robots.txt disallows `/mediawiki/`.
- Things worth asking for: permission for ~30 API requests/night + 2 requests/15 min;
  `Access-Control-Allow-Origin` on `/feed/…` and the WFS (would remove the need for a proxy); whether `wrjson` could return rows.
- Use a descriptive User-Agent with a contact URL once the project has one.
