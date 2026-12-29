/** Dates are plain "2026-05-01" strings in the household's own time zone. */
export const localDate = (now: Date, timeZone: string) => now.toLocaleDateString('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
export const localTime = (now: Date, timeZone: string) => now.toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });

const ms = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const isDate = (s: string | undefined): s is string => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(ms(s!)) && new Date(ms(s!)).toISOString().startsWith(s!);
export const addDays = (date: string, days: number) => new Date(ms(date) + days * 864e5).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((ms(to) - ms(from)) / 864e5);
/** 0 = Sunday */
export const weekday = (date: string) => new Date(ms(date)).getUTCDay();

export const formatDate = (date: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  new Date(ms(date)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });

/** "today", "tomorrow", "3 days ago", "in 5 days", then a date once it is over two weeks away. */
export function relative(date: string, today: string): string {
  const n = daysBetween(today, date);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (Math.abs(n) > 14) return formatDate(date);
  return n < 0 ? `${-n} days ago` : `in ${n} days`;
}
