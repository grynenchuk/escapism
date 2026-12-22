import { fromWallTime, localZone, toWallTime } from '@/features/events/time';

import { hasBallots, hasJury } from './judging';
import type { Contest, ContestChange, ContestInput, ContestScope } from './types';

export interface CriterionDraft {
  name: string;
  max: string;
  weight: string;
}

export interface Draft {
  scope: ContestScope;
  community_slug: string;
  category_id: string;
  title: string;
  description: string;
  rules: string;
  requirements: string;
  submissions_open_at: string;
  submissions_close_at: string;
  voting_close_at: string;
  held_at: string;
  results_announce_at: string;
  judging: 'readers' | 'jury' | 'mixed';
  criteria: CriterionDraft[];
  judges_per_entry: string;
  anonymous: boolean;
  /** Asked with a new contest; afterwards the jury is changed on the contest's page. */
  judges: { slug: string; alias: string }[];
  nominations: string;
  results_visibility: 'public' | 'participants';
  points_first: string;
  points_second: string;
  points_third: string;
  max_entries_per_author: string;
  max_participants: string;
}

export type Problems = Partial<Record<keyof Draft, string>>;

export function draftOf(contest?: Contest, scope: ContestScope = 'followers'): Draft {
  const zone = localZone();
  const wall = (value: string | null | undefined) => toWallTime(value ?? null, zone);
  return {
    scope: contest?.scope ?? scope,
    community_slug: contest?.community?.slug ?? '',
    category_id: contest?.category?.id ?? '',
    title: contest?.title ?? '',
    description: contest?.description ?? '',
    rules: contest?.rules ?? '',
    requirements: contest?.requirements ?? '',
    submissions_open_at: wall(contest?.submissions_open_at),
    submissions_close_at: wall(contest?.submissions_close_at),
    voting_close_at: wall(contest?.voting_close_at),
    held_at: wall(contest?.held_at),
    results_announce_at: wall(contest?.results_announce_at),
    judging: contest?.judging ?? 'readers',
    criteria: (contest?.criteria ?? []).map((item) => ({
      name: item.name,
      max: String(item.max),
      weight: String(item.weight),
    })),
    judges_per_entry: contest?.judges_per_entry ? String(contest.judges_per_entry) : '',
    anonymous: contest?.anonymous ?? true,
    judges: [],
    nominations: (contest?.nominations ?? []).join('\n'),
    results_visibility: contest?.results_visibility ?? 'public',
    points_first: String(contest?.points_first ?? 3),
    points_second: String(contest?.points_second ?? 2),
    points_third: String(contest?.points_third ?? 1),
    max_entries_per_author: String(contest?.max_entries_per_author ?? 1),
    max_participants: contest?.max_participants ? String(contest.max_participants) : '',
  };
}

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export function problems(draft: Draft): Problems {
  const found: Problems = {};
  if (draft.scope === 'community' && !draft.community_slug)
    found.community_slug = 'Обери спільноту.';
  if (!draft.title.trim()) found.title = 'Напиши назву.';
  const points = [draft.points_first, draft.points_second, draft.points_third].map(Number);
  const [first = 0, second = 0, third = 0] = points;
  if (hasBallots(draft.judging)) {
    if (points.some((value) => !Number.isInteger(value) || value < 1 || value > 100))
      found.points_first = 'Бали — цілі числа від 1 до 100.';
    else if (!(first > second && second > third))
      found.points_first = 'Бали мають спадати: за перше місце найбільше.';
  }
  if (
    hasJury(draft.judging) &&
    draft.criteria.some(
      (item) =>
        !item.name.trim() ||
        [item.max, item.weight].some(
          (text) => !Number.isInteger(Number(text)) || Number(text) < 1 || Number(text) > 100,
        ),
    )
  )
    found.criteria = 'Кожен критерій має назву, максимум і вагу від 1 до 100.';
  const limit = Number(draft.max_participants);
  if (draft.max_participants && (!Number.isInteger(limit) || limit < 1))
    found.max_participants = 'Ціле число від 1.';
  const { submissions_open_at: open, submissions_close_at: close, voting_close_at: vote } = draft;
  if (open && close && close <= open)
    found.submissions_close_at = 'Прийом має закінчитися після початку.';
  if (close && vote && vote <= close)
    found.voting_close_at = 'Голосування має закінчитися після прийому.';
  if (vote && draft.results_announce_at && draft.results_announce_at < vote)
    found.results_announce_at = 'Результати оголошують після завершення оцінювання.';
  return found;
}

export function inputOf(draft: Draft): ContestInput {
  const zone = localZone();
  return {
    // A contest from before the scopes stays 'public'; the server accepts no new one.
    scope: draft.scope as ContestInput['scope'],
    community_slug: draft.scope === 'community' ? draft.community_slug || null : null,
    category_id: draft.category_id || null,
    title: draft.title.trim(),
    description: draft.description.trim(),
    rules: draft.rules.trim(),
    requirements: draft.requirements.trim(),
    submissions_open_at: fromWallTime(draft.submissions_open_at, zone),
    submissions_close_at: fromWallTime(draft.submissions_close_at, zone),
    voting_close_at: fromWallTime(draft.voting_close_at, zone),
    held_at: fromWallTime(draft.held_at, zone),
    results_announce_at: fromWallTime(draft.results_announce_at, zone),
    judging: draft.judging,
    criteria: draft.criteria.map((item) => ({
      name: item.name.trim(),
      max: Number(item.max),
      weight: Number(item.weight),
    })),
    judges_per_entry: draft.judges_per_entry ? Number(draft.judges_per_entry) : null,
    anonymous: draft.anonymous,
    judges: hasJury(draft.judging) ? draft.judges.map((item) => item.slug) : [],
    nominations: lines(draft.nominations),
    results_visibility: draft.results_visibility,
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
      return JSON.stringify(previous[key]) !== JSON.stringify(value);
    }),
  );
}
