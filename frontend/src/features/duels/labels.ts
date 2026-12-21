import type { Duel } from './api';

export const PHASES: Record<Duel['phase'], string> = {
  pending: 'Чекає на відповідь',
  expired: 'Без відповіді',
  declined: 'Відхилено',
  cancelled: 'Скасовано',
  writing: 'Пишуть',
  voting: 'Голосування',
  finished: 'Завершено',
};

export const when = (value: string) =>
  new Date(value).toLocaleString('uk-UA', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

export function resultOf(duel: Duel): string {
  if (duel.outcome === 'win') {
    const winner = [duel.challenger, duel.opponent].find((p) => p.slug === duel.winner);
    return `Перемога: ${winner?.alias ?? ''}`;
  }
  if (duel.outcome === 'draw') return 'Нічия';
  if (duel.outcome === 'few_votes')
    return `Переможця немає: потрібно щонайменше ${String(duel.min_votes)} голоси`;
  return 'Переможця немає: не всі подали текст';
}

export function deadlineOf(duel: Duel): string {
  if (duel.phase === 'pending') return `Відповісти до ${when(duel.respond_by)}`;
  if (duel.phase === 'writing' && duel.writing_close_at)
    return `Писати до ${when(duel.writing_close_at)}`;
  if (duel.phase === 'voting' && duel.voting_close_at)
    return `Голосувати до ${when(duel.voting_close_at)}`;
  return duel.phase === 'finished' ? resultOf(duel) : '';
}
