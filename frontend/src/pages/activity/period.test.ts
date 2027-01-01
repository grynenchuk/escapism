import { describe, expect, it } from 'vitest';

import { bounds, dayName } from './period';

const now = new Date(2027, 0, 1, 15, 30);
const day = (month: number, date: number, year = 2027) =>
  new Date(year, month - 1, date).toISOString();

describe('the period of the activity page', () => {
  it('counts whole days of the reader’s own clock', () => {
    expect(bounds('today', '', '', now)).toEqual({ after: day(1, 1) });
    expect(bounds('week', '', '', now)).toEqual({ after: day(12, 26, 2026) });
    expect(bounds('dates', '2027-01-01', '2027-01-01', now)).toEqual({
      after: day(1, 1),
      before: day(1, 2),
    });
    expect(bounds('dates', '', '', now)).toEqual({});
  });

  it('names the near days in words', () => {
    expect(dayName(new Date(2027, 0, 1, 0, 5).toISOString(), now)).toBe('Сьогодні');
    expect(dayName(new Date(2026, 11, 31, 23, 55).toISOString(), now)).toBe('Вчора');
    expect(dayName(new Date(2026, 11, 20).toISOString(), now)).toContain('2026');
  });
});
