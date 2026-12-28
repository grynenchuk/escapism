import '@/features/duels/duels.css';

import { Swords } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { useDuels } from '@/features/duels/api';
import { ChallengeForm } from '@/features/duels/ChallengeForm';
import { DuelCard } from '@/features/duels/DuelParts';
import { closedDuels, liveDuels } from '@/features/duels/groups';
import { OpenCalls } from '@/features/duels/OpenCalls';
import { Ranking } from '@/features/duels/Ranking';
import { Themes } from '@/features/duels/Themes';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

const RITE = [
  {
    title: 'Виклик',
    text: 'Назви тему й кинь виклик усім: перший, хто прийме, стане суперником. Або поклич когось одного чи цілу команду.',
  },
  {
    title: 'Чисті аркуші',
    text: 'Усі пишуть наосліп: чужі рядки відкриються лише разом із твоїми.',
  },
  { title: 'Голоси', text: 'Читачі обирають, чиї слова влучили глибше. Голос один.' },
];

const TABS = [
  ['duels', 'Дуелі'],
  ['themes', 'Теми тижня'],
  ['ranking', 'Рейтинг'],
] as const;

const SHOWN = [
  ['all', 'Усі'],
  ['mine', 'Мої'],
  ['voted', 'Я голосував'],
] as const;

/** Literary duels: the ones going on, one's own, and the form that calls somebody out. */
export function DuelsPage() {
  const me = useMe().data;
  const [params] = useSearchParams();
  const opponent = params.get('opponent') ?? '';
  const [shown, setShown] = useState<(typeof SHOWN)[number][0]>('all');
  const mine = shown === 'mine';
  const [asked, setAsked] = useState<boolean>();
  const open = asked ?? opponent !== '';
  const duels = useDuels(mine);
  const found = duels.data?.items ?? [];
  const items = shown === 'voted' ? found.filter((duel) => duel.my_vote) : found;
  const tab = TABS.find(([id]) => id === params.get('tab'))?.[0] ?? 'duels';

  return (
    <div className="duels mx-auto grid w-full min-w-0 gap-8 wrap-anywhere">
      <title>Дуелі — Escapism</title>
      <Masthead
        kicker="Літературний двобій"
        title="Дуелі"
        lead="Двоє або дві команди пишуть на одну тему, читачі обирають."
        actions={
          !me ? (
            <p>
              <Link to="/sign-in" className="underline">
                Увійди
              </Link>
              , щоб кинути чи прийняти виклик або проголосувати.
            </p>
          ) : open || tab !== 'duels' ? null : (
            <Button
              onClick={() => {
                setAsked(true);
              }}
            >
              <Swords aria-hidden="true" size={16} /> Кинути виклик
            </Button>
          )
        }
      />
      <nav aria-label="Розділи дуелей" className="duel-tabs">
        {TABS.map(([id, label]) => (
          <Link
            key={id}
            to={id === 'duels' ? '/duels' : `/duels?tab=${id}`}
            preventScrollReset
            aria-current={tab === id ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {tab === 'themes' ? <Themes /> : null}
      {tab === 'ranking' ? <Ranking /> : null}
      {tab === 'duels' ? (
        <>
          {me && open ? (
            <ChallengeForm
              key={opponent}
              opponent={opponent}
              onClose={() => {
                setAsked(false);
              }}
            />
          ) : (
            <ol className="duel-rite" aria-label="Як відбувається дуель">
              {RITE.map((step) => (
                <li key={step.title}>
                  <h2>{step.title}</h2>
                  <p>{step.text}</p>
                </li>
              ))}
            </ol>
          )}
          <OpenCalls />
          {me ? (
            <div className="segmented flex" role="group" aria-label="Які дуелі показати">
              {SHOWN.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={shown === id}
                  onClick={() => {
                    setShown(id);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          {duels.isPending ? (
            <Skeleton count={3} />
          ) : duels.isError ? (
            <ErrorState
              compact
              title="Дуелі не завантажились"
              onRetry={() => void duels.refetch()}
            />
          ) : items.length ? (
            <>
              {[
                { title: 'Тривають зараз', live: true, items: liveDuels(items) },
                { title: 'Завершені', live: false, items: closedDuels(items) },
              ]
                .filter((group) => group.items.length)
                .map((group) => (
                  <section
                    key={group.title}
                    className="duel-group"
                    data-live={group.live || undefined}
                  >
                    <h2>
                      {group.title} <span>{group.items.length}</span>
                    </h2>
                    <ul aria-label={group.title} className="duel-grid">
                      {group.items.map((duel) => (
                        <li key={duel.id}>
                          <DuelCard duel={duel} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
            </>
          ) : (
            <div className="duel-empty">
              <span aria-hidden="true">❦</span>
              <p>
                {shown === 'voted'
                  ? 'Ти ще ніде не голосував'
                  : mine
                    ? 'Твої аркуші ще чисті'
                    : 'Дуелей ще немає'}
              </p>
              <p>Назви тему, і нехай вона прозвучить двома голосами.</p>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
