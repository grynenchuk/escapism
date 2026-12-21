/** Periods of the analytics, counted in Kyiv days like the server does. */

export const PERIODS = [
  ['today', 'Сьогодні'],
  ['yesterday', 'Вчора'],
  ['7', '7 днів'],
  ['30', '30 днів'],
  ['90', '90 днів'],
  ['month', 'Цей місяць'],
  ['prev_month', 'Минулий місяць'],
  ['year', 'Цей рік'],
  ['custom', 'Свій період'],
] as const;

export type PeriodId = (typeof PERIODS)[number][0];

export interface Range {
  start: string;
  end: string;
}

const iso = (date: Date) => date.toISOString().slice(0, 10);
const utc = (year: number, month: number, date: number) => new Date(Date.UTC(year, month, date));

export function kyivToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(now);
}

export function rangeOf(id: PeriodId, from = '', to = '', today = kyivToday()): Range {
  const [year = 0, month = 1, date = 1] = today.split('-').map(Number);
  const ago = (days: number) => iso(utc(year, month - 1, date - days));
  switch (id) {
    case 'today':
      return { start: today, end: today };
    case 'yesterday':
      return { start: ago(1), end: ago(1) };
    case '7':
      return { start: ago(6), end: today };
    case '90':
      return { start: ago(89), end: today };
    case 'month':
      return { start: iso(utc(year, month - 1, 1)), end: today };
    case 'prev_month':
      return { start: iso(utc(year, month - 2, 1)), end: iso(utc(year, month - 1, 0)) };
    case 'year':
      return { start: iso(utc(year, 0, 1)), end: today };
    case 'custom':
      // An unfinished or reversed choice falls back to the default, so no request is refused.
      return from && to && from <= to ? { start: from, end: to } : rangeOf('30', '', '', today);
    default:
      return { start: ago(29), end: today };
  }
}

export function periodFrom(params: URLSearchParams): { id: PeriodId; from: string; to: string } {
  const wanted = params.get('period');
  const id = PERIODS.find(([known]) => known === wanted)?.[0] ?? '30';
  return { id, from: params.get('from') ?? '', to: params.get('to') ?? '' };
}
