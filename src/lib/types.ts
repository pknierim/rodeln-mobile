/** Condition codes as used by winterrodeln.org (`REPORTCONDITION_TEXT`). 0 = no assessment. */
export type Cond = 0 | 1 | 2 | 3 | 4 | 5;

export type Light = 'ja' | 'teilweise' | 'nein';
export type Difficulty = 'leicht' | 'mittel' | 'schwer';
export type PublicTransport = 'Sehr gut' | 'Gut' | 'Mittelmäßig' | 'Schlecht' | 'Ja' | 'Nein';

/** One entry of `data/tracks.json`: everything the map, list and filters need. */
export interface TrackIndex {
  id: number; // MediaWiki page_id
  slug: string;
  name: string;
  title: string; // wiki page title (for links)
  lat: number;
  lon: number;
  region: string | null;
  len: number | null; // metres
  drop: number | null; // metres
  top: number | null; // elevation, metres
  bottom: number | null;
  walk: number | null; // minutes
  light: Light | null;
  lift: string[]; // Gondel, Sessellift, Taxi, Linienbus, Sonstige
  pt: PublicTransport | null;
  rent: boolean | null;
  diff: Difficulty | null;
  aval: string | null; // kaum | selten | gelegentlich | häufig
  family: boolean;
  wip: boolean; // wiki entry incomplete
  hut: string | null;
  img: string | null; // 400px thumbnail URL
}

export interface Report {
  id: number;
  date: string; // YYYY-MM-DD
  c: Cond;
  author: string;
  text: string;
}

export interface Latest {
  c: Cond;
  date: string;
  author: string;
}

/** `data/conditions.json`: refreshed often (every 30 min in season). */
export interface Conditions {
  generated: string; // ISO timestamp
  latest: Record<number, Latest>;
  recent: Record<number, Report[]>; // last 7 days, newest first
}

export interface ImageInfo {
  thumb: string;
  url: string;
  author: string | null;
  license: string | null;
  page: string;
}

export interface Hut {
  title: string; // wiki page title, '' if the hut has no page of its own
  name: string;
  note: string | null; // e.g. "an der Bergstation"
  elevation: number | null;
  lat: number | null;
  lon: number | null;
  overnight: string | null;
  smokefree: boolean | null;
  rental: boolean | null;
  phone: string[];
  homepage: string | null;
  image: ImageInfo | null;
}

export interface Stop {
  name: string;
  walkMin: number | null;
  walkM: number | null;
  lines: string[];
}

export interface Point3 {
  lat: number;
  lon: number;
  ele: number | null;
}

/** `data/tracks/<id>.json`: loaded when a track is opened. */
export interface TrackDetail {
  id: number;
  title: string;
  description: string[]; // plain-text paragraphs
  image: ImageInfo | null;
  operator: string | null;
  phone: { phone: string; name: string | null }[];
  web: string[];
  webcams: string[];
  walkSeparate: string | null;
  walkNote: string | null;
  nightDays: string[];
  nightNote: string | null;
  ptDescription: string[];
  stops: Stop[];
  rental: { name: string; note: string | null }[];
  huts: Hut[];
  parking: Point3[];
  start: Point3 | null;
  finish: Point3 | null;
  cachet: boolean;
  map: GeoJSON.FeatureCollection | null;
  reports: Report[]; // latest reports of the season (newest first)
  revision: string; // wiki timestamp of Rodelbahn.json
}
