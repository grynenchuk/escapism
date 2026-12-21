import { fromWallTime, localZone, toWallTime } from '@/features/events/time';

import type { Contest, ContestChange, ContestInput } from './types';

export interface Draft {
  title: string;
  description: string;
  submissions_open_at: string;
  submissions_close_at: string;
  voting_close_at: string;
  points_first: string;
  points_second: string;
  points_third: string;
  max_entries_per_author: string;
  max_participants: string;
}

export function draftOf(contest?: Contest): Draft {
  const zone = localZone();
  return {
    title: contest?.title ?? '',
    description: contest?.description ?? '',
    submissions_open_at: toWallTime(contest?.submissions_open_at ?? null, zone),
    submissions_close_at: toWallTime(contest?.submissions_close_at ?? null, zone),
    voting_close_at: toWallTime(contest?.voting_close_at ?? null, zone),
    points_first: String(contest?.points_first ?? 3),
    points_second: String(contest?.points_second ?? 2),
    points_third: String(contest?.points_third ?? 1),
    max_entries_per_author: String(contest?.max_entries_per_author ?? 1),
    max_participants: contest?.max_participants ? String(contest.max_participants) : '',
  };
}

export function problems(draft: Draft): Partial<Record<keyof Draft, string>> {
  const found: Partial<Record<keyof Draft, string>> = {};
  if (!draft.title.trim()) found.title = 'Напиши назву.';
  const points = [draft.points_first, draft.points_second, draft.points_third].map(Number);
  const [first = 0, second = 0, third = 0] = points;
  if (points.some((value) => !Number.isInteger(value) || value < 1 || value > 100))
    found.points_first = 'Бали — цілі числа від 1 до 100.';
  else if (!(first > second && second > third))
    found.points_first = 'Бали мають спадати: за перше місце найбільше.';
  const limit = Number(draft.max_participants);
  if (draft.max_participants && (!Number.isInteger(limit) || limit < 1))
    found.max_participants = 'Ціле число від 1.';
  const { submissions_open_at: open, submissions_close_at: close, voting_close_at: vote } = draft;
  if (open && close && close <= open)
    found.submissions_close_at = 'Прийом має закінчитися після початку.';
  if (close && vote && vote <= close)
    found.voting_close_at = 'Голосування має закінчитися після прийому.';
  return found;
}

export function inputOf(draft: Draft): ContestInput {
  const zone = localZone();
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    submissions_open_at: fromWallTime(draft.submissions_open_at, zone),
    submissions_close_at: fromWallTime(draft.submissions_close_at, zone),
    voting_close_at: fromWallTime(draft.voting_close_at, zone),
    points_first: Number(draft.points_first),
    points_second: Number(draft.points_second),
    points_third: Number(draft.points_third),
    max_entries_per_author: Number(draft.max_entries_per_author),
    max_participants: draft.max_participants ? Number(draft.max_participants) : null,
  };
}

/** Only what was changed: an untouched date must not be sent back rounded to the minute. */
export function changesOf(before: Draft, after: Draft): ContestChange {
  const previous = inputOf(before);
  const next = inputOf(after);
  return Object.fromEntries(
    Object.entries(next).filter(([name, value]) => {
      const key = name as keyof ContestInput;
      return previous[key] !== value;
    }),
  );
}
