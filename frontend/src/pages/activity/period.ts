export const PERIODS = [
  ['all', 'Увесь час'],
  ['today', 'Сьогодні'],
  ['week', '7 днів'],
  ['month', '30 днів'],
  ['dates', 'Обрати дати'],
] as const;

export type Period = (typeof PERIODS)[number][0];

/** The start of a day by the reader's own clock; `day` is `YYYY-MM-DD`, as a date field gives it. */
function midnight(day: string, later = 0): Date | null {
  const [year, month, date] = day.split('-').map(Number);
  return year && month && date ? new Date(year, month - 1, date + later) : null;
}

/** The edges of the period as the API takes them: from `after` on and earlier than `before`. */
export function bounds(period: Period, from: string, to: string, now = new Date()) {
  const ago = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toISOString();
  if (period === 'today') return { after: ago(0) };
  if (period === 'week') return { after: ago(6) };
  if (period === 'month') return { after: ago(29) };
  if (period === 'all') return {};
  const after = midnight(from)?.toISOString();
  // The last day counts whole.
  const before = midnight(to, 1)?.toISOString();
  return { ...(after ? { after } : {}), ...(before ? { before } : {}) };
}

/** The heading a day's events stand under. */
export function dayName(moment: string, now = new Date()): string {
  const at = new Date(moment);
  const days = Math.round(
    (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() -
      new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()) /
      86_400_000,
  );
  if (days === 0) return 'Сьогодні';
  if (days === 1) return 'Вчора';
  return at.toLocaleDateString('uk-UA', {
    day: 'numeric',
    month: 'long',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
