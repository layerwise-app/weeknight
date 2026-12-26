import { config } from '~/weeknight.config';

/** A calendar day like "2026-05-14". No time and no time zone. */
export type Day = string;

const at = (d: Day) => new Date(`${d}T12:00:00Z`);

export const isDay = (v: unknown): v is Day =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(at(v).getTime());

export function today(now = new Date(), timeZone?: string): Day {
  try {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    return p.slice(0, 10);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function addDays(d: Day, n: number): Day {
  const t = at(d);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export const daysBetween = (a: Day, b: Day) => Math.round((at(b).getTime() - at(a).getTime()) / 86_400_000);
export const weekday = (d: Day) => at(d).getUTCDay();
export const weekStart = (d: Day) => addDays(d, -((weekday(d) - config.defaults.weekStartsOn + 7) % 7));
export const weekDays = (start: Day) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

const format = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' });
  return (d: Day) => f.format(at(d));
};
export const dayName = format({ weekday: 'long' });
export const dayShort = format({ weekday: 'short' });
export const monthDay = format({ month: 'long', day: 'numeric' });
export const monthDayShort = format({ month: 'short', day: 'numeric' });
export const fullDate = format({ month: 'long', day: 'numeric', year: 'numeric' });

export function clock(d: Date): string {
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}
export const amPm = (d: Date) => (d.getHours() < 12 ? 'AM' : 'PM');
/** "18:30" becomes "6:30". */
export function clockText(hhmm: string): string {
  const [h, m] = hhmm.split(':');
  return `${+h! % 12 || 12}:${m}`;
}
export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** The next time the clock shows this, from a day in the visitor's own time. */
export function onDay(d: Day, hhmm: string): Date {
  const [y, mo, da] = d.split('-').map(Number);
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(y!, mo! - 1, da!, h!, m!);
}

export function ago(d: Day, now: Day): string {
  const n = daysBetween(d, now);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 14) return `${n} days ago`;
  return `${Math.floor(n / 7)} weeks ago`;
}
