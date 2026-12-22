const NUMBER = new Intl.NumberFormat('uk-UA');
const DAY = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const LONG_DAY = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});
const MOMENT = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Kyiv',
});

/** A dash stands for "cannot be known"; zero is a number like any other. */
export function count(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : NUMBER.format(value);
}

export const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : `${NUMBER.format(value)}%`;

/** A calendar day sent as YYYY-MM-DD: read as UTC so no time zone can move it. */
export const day = (value: string) => DAY.format(new Date(`${value}T00:00:00Z`));
export const longDay = (value: string) => LONG_DAY.format(new Date(`${value}T00:00:00Z`));

/** The day of a moment, where the hour would only take room. */
export const date = (value: string | null | undefined) =>
  value ? LONG_DAY.format(new Date(value)) : '—';

export const moment = (value: string | null | undefined) =>
  value ? MOMENT.format(new Date(value)) : '—';

/** The change against the previous period; null when there is nothing to compare with. */
export function change(
  value: number | null,
  previous: number | null,
): { percent: number | null; direction: 'up' | 'down' | 'same' } | null {
  if (value === null || previous === null) return null;
  const direction = value > previous ? 'up' : value < previous ? 'down' : 'same';
  // From zero there is no percentage to speak of.
  const share = previous === 0 ? null : Math.round(((value - previous) / previous) * 1000) / 10;
  return { percent: value === previous ? 0 : share, direction };
}
