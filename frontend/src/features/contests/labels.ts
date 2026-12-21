import { plural } from '@/shared/lib/plural';

import type { Contest, ContestPhase, ContestScope, Qualification } from './types';

export const PHASE_LABELS: Record<ContestPhase, string> = {
  upcoming: 'Скоро',
  submissions: 'Прийом віршів',
  voting: 'Голосування',
  finished: 'Завершено',
};

export const PLACES = ['1 місце', '2 місце', '3 місце'];

/** What a contest is doing now, its state before its stage. */
export function stateOf(contest: Contest): string {
  if (contest.status === 'draft') return 'Чернетка';
  if (contest.status === 'cancelled') return 'Скасовано';
  if (contest.judging === 'jury' && contest.phase === 'voting') return 'Суддівство';
  return PHASE_LABELS[contest.phase];
}

export function entriesLabel(count: number): string {
  return `${String(count)} ${plural(count, 'вірш', 'вірші', 'віршів')}`;
}

export function formatDate(iso: string | null): string {
  if (!iso) return 'не призначено';
  return new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** How long until the current stage ends, or nothing when there is nothing to wait for. */
export function timeLeft(contest: Contest, now = Date.now()): string {
  if (contest.status !== 'published' || contest.phase === 'finished') return '';
  const until = {
    upcoming: contest.submissions_open_at,
    submissions: contest.submissions_close_at,
    voting: contest.voting_close_at,
  }[contest.phase];
  if (!until) return '';
  const minutes = Math.max(1, Math.ceil((Date.parse(until) - now) / 60_000));
  // "Через" takes the accusative, which differs from the nominative in the singular.
  const later = contest.phase === 'upcoming';
  const [count, one, few, many] =
    minutes >= 2880
      ? [Math.floor(minutes / 1440), 'день', 'дні', 'днів']
      : minutes >= 60
        ? [Math.floor(minutes / 60), later ? 'годину' : 'година', 'години', 'годин']
        : [minutes, later ? 'хвилину' : 'хвилина', 'хвилини', 'хвилин'];
  return `${later ? 'Почнеться через' : 'Ще'} ${String(count)} ${plural(count, one, few, many)}`;
}

export const SCOPE_LABELS: Record<ContestScope, string> = {
  community: 'Спільноти',
  followers: 'Для підписників',
  official: 'Офіційний',
  public: 'Відкритий',
};

export const LEVEL_LABELS = { basic: 'Організатор', senior: 'Досвідчений організатор' };

export const QUALIFICATION_STATES: Record<Qualification['status'], string> = {
  pending: 'Розглядається',
  active: 'Чинна',
  rejected: 'Відхилено',
  revoked: 'Відкликано',
};

export function qualificationName(row: Qualification): string {
  if (row.kind === 'organizer') return row.level ? LEVEL_LABELS[row.level] : 'Організатор';
  return `Суддя · ${row.category?.label ?? 'усі категорії'}`;
}
