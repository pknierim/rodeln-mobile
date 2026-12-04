const nf1 = new Intl.NumberFormat('de-AT', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('de-AT', { maximumFractionDigits: 0 });

/** 5700 → "5,7 km", 850 → "850 m" */
export function length(m: number | null | undefined): string {
  if (m == null) return '–';
  return m >= 1000 ? `${nf1.format(m / 1000)} km` : `${nf0.format(m)} m`;
}

/** Distance in km → "4,1 km" / "38 km" */
export function distance(km: number | null | undefined): string {
  if (km == null) return '';
  return km < 10 ? `${nf1.format(km)} km` : `${nf0.format(km)} km`;
}

/** 1673 → "1.673 m" */
export function metres(m: number | null | undefined): string {
  return m == null ? '–' : `${nf0.format(m)} m`;
}

/** 90 → "1:30 h", 35 → "35 min" */
export function duration(min: number | null | undefined): string {
  if (min == null) return '–';
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
}

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Initial bearing in degrees from a to b. */
export function bearing(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const φ1 = (a.lat * Math.PI) / 180;
  const φ2 = (b.lat * Math.PI) / 180;
  const Δλ = ((b.lon - a.lon) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export const isApple = () => /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document;

export function directionsUrl(to: { lat: number; lon: number }, mode: 'car' | 'transit' = 'car'): string {
  const ll = `${to.lat},${to.lon}`;
  if (isApple()) return `https://maps.apple.com/?daddr=${ll}&dirflg=${mode === 'transit' ? 'r' : 'd'}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=${mode === 'transit' ? 'transit' : 'driving'}`;
}

export const wikiUrl = (title: string) => `https://www.winterrodeln.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
