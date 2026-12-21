// An event keeps its own time zone: its hours are written and read as people there see them.

const PARTS: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
};

export function localZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Kyiv';
}

/** An instant as the value of a datetime-local field, in the given zone. */
export function toWallTime(iso: string | null, zone: string): string {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { ...PARTS, timeZone: zone }).formatToParts(
    new Date(iso),
  );
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

/** The value of a datetime-local field, read as the clock of the given zone. */
export function fromWallTime(value: string, zone: string): string | null {
  if (!value) return null;
  const wall = Date.parse(`${value}:00Z`);
  if (Number.isNaN(wall)) return null;
  const offset = (at: number) =>
    Date.parse(`${toWallTime(new Date(at).toISOString(), zone)}:00Z`) - at;
  // Twice, because the offset at the first guess can differ from the one at the answer (summer time).
  const guess = wall - offset(wall);
  return new Date(wall - offset(guess)).toISOString();
}

export function formatWhen(startsAt: string | null, endsAt: string | null, zone: string): string {
  if (!startsAt) return 'Дату ще не призначено';
  const format = new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  });
  const start = new Date(startsAt);
  return endsAt ? format.formatRange(start, new Date(endsAt)) : format.format(start);
}

export function dayAndMonth(startsAt: string | null, zone: string) {
  if (!startsAt) return { day: '—', month: '' };
  const start = new Date(startsAt);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('uk-UA', { ...options, timeZone: zone }).format(start);
  return { day: part({ day: 'numeric' }), month: part({ month: 'short' }).replace('.', '') };
}
