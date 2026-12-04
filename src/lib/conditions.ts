import type { Cond, Latest } from './types';
import { ICON } from './icons';

export interface CondStyle {
  label: string;
  solid: string; // map lines, pins
  fg: string; // icon colour on `solid`
  icon: string; // 24×24 stroke path
  rank: number; // higher = better, used for cluster colouring
}

export const COND: Record<Cond, CondStyle> = {
  1: { label: 'Sehr gut', solid: '#0E9F6E', fg: '#FFFFFF', icon: ICON.star, rank: 5 },
  2: { label: 'Gut', solid: '#5DB33B', fg: '#123604', icon: ICON.check, rank: 4 },
  3: { label: 'Mittel', solid: '#F2B705', fg: '#3A2A00', icon: ICON.wave, rank: 3 },
  4: { label: 'Schlecht', solid: '#F07A1A', fg: '#3D1A00', icon: ICON.alert, rank: 2 },
  5: { label: 'Geht nicht', solid: '#D93448', fg: '#FFFFFF', icon: ICON.cross, rank: 1 },
  0: { label: 'Kein Bericht', solid: '#8C9BB0', fg: '#FFFFFF', icon: ICON.dash, rank: 0 },
};

/** Reports older than this many days are shown as outdated (dimmed, with their age). */
export const STALE_DAYS = 3;
/** "Befahrbar" needs a good/medium report at most this many days old. */
export const RIDEABLE_DAYS = 7;

function localISO(d = new Date()): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function daysSince(date: string, now = new Date()): number {
  const a = Date.parse(date + 'T00:00:00Z');
  const b = Date.parse(localISO(now) + 'T00:00:00Z');
  return Math.max(0, Math.round((b - a) / 864e5));
}

const MONTHS = ['Jän', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function relDay(date: string, now = new Date()): string {
  const n = daysSince(date, now);
  if (n === 0) return 'heute';
  if (n === 1) return 'gestern';
  if (n < 14) return `vor ${n} Tagen`;
  const d = new Date(date + 'T12:00:00');
  return `${d.getDate()}. ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}

export function longDay(date: string): string {
  const d = new Date(date + 'T12:00:00');
  return `${DAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]}`;
}

export interface Status {
  c: Cond;
  date: string | null;
  when: string | null;
  stale: boolean;
  rideable: boolean;
  days: number | null;
}

export function status(latest: Latest | undefined, now = new Date()): Status {
  if (!latest) return { c: 0, date: null, when: null, stale: false, rideable: false, days: null };
  const days = daysSince(latest.date, now);
  return {
    c: latest.c,
    date: latest.date,
    when: relDay(latest.date, now),
    stale: days > STALE_DAYS,
    rideable: latest.c >= 1 && latest.c <= 3 && days <= RIDEABLE_DAYS,
    days,
  };
}
