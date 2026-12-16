import '@/features/economy/economy.css';

import { useEffect, useRef, useState } from 'react';

import {
  plural,
  type Rewards,
  sparks,
  useClaimAchievement,
  useClaimDaily,
  useLottery,
  useRefresh,
  useRewards,
  type Win,
} from '@/features/economy/api';
import { Amount } from '@/features/economy/Spark';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

const SPIN_MS = 1800;

/** Every way to get Sparks: the daily visit, the free lottery, achievements and everyday actions. */
export function RewardsPage() {
  const query = useRewards();
  return (
    <div className="eco-page">
      <title>Нагороди · Escapism</title>
      <header className="eco-head">
        <div>
          <h1>Нагороди</h1>
          <p>Іскорки за візити, удачу, досягнення та все, що ти робиш на Escapism.</p>
        </div>
        <div className="eco-row">
          {query.data ? (
            <ButtonLink to="/wallet" look="secondary">
              <Amount value={query.data.balance} />
            </ButtonLink>
          ) : null}
          <ButtonLink to="/shop">До магазину</ButtonLink>
        </div>
      </header>
      {query.isPending ? <Loader label="Рахуємо Іскорки…" /> : null}
      {query.isError ? (
        <ErrorState title="Нагороди не завантажились" onRetry={() => void query.refetch()} />
      ) : null}
      {query.data ? (
        <>
          <section className="eco-wheel-teaser">
            <div>
              <h2>Колесо фортуни</h2>
              <p>
                Оберт за {sparks(query.data.wheel.cost)}: до 500 Іскорок і предмети, яких немає в
                продажу.
              </p>
            </div>
            <ButtonLink to="/wheel" className="whl-teaser-button">
              Крутити колесо
            </ButtonLink>
          </section>
          <div className="eco-columns">
            <Daily rewards={query.data} />
            <Lottery rewards={query.data} />
          </div>
          <Achievements rewards={query.data} />
          <Rules rewards={query.data} />
        </>
      ) : null}
    </div>
  );
}

function Daily({ rewards }: { rewards: Rewards }) {
  const claim = useClaimDaily();
  const { streak, streak_goal: goal, daily_available: available } = rewards;
  // The days of the current week of the streak; a full week stays lit until the next visit.
  const done = streak === 0 ? 0 : ((streak - 1) % goal) + 1;
  const lit = available && done === goal ? 0 : done;
  return (
    <section className="eco-panel eco-balance">
      <h2>Щоденний подарунок</h2>
      <p>
        Серія: {streak} {plural(streak, 'день', 'дні', 'днів')} поспіль. За кожен сьомий —{' '}
        {sparks(rewards.streak_amount)} зверху та особлива тема й значок.
      </p>
      <ol className="eco-streak" aria-label={`Пройдено ${String(lit)} з ${String(goal)} днів`}>
        {Array.from({ length: goal }, (_, at) => (
          <li key={at} className={at < lit ? 'is-done' : ''}>
            {at + 1}
          </li>
        ))}
      </ol>
      <Button
        busy={claim.isPending}
        disabled={!available}
        onClick={() => {
          claim.mutate();
        }}
      >
        {available ? `Забрати ${sparks(rewards.daily_amount)}` : 'Сьогодні вже забрано'}
      </Button>
      {claim.data?.paid ? <p role="status">Отримано {sparks(claim.data.paid)}!</p> : null}
      {claim.isError ? <Notice tone="error" title={claim.error.message} /> : null}
    </section>
  );
}

function Lottery({ rewards }: { rewards: Rewards }) {
  const play = useLottery();
  const refresh = useRefresh();
  const [spinning, setSpinning] = useState(false);
  const [face, setFace] = useState(0);
  const [won, setWon] = useState<Win | null>(null);
  const timers = useRef<number[]>([]);
  const { prizes, available } = rewards.lottery;
  const result = won ?? rewards.lottery.won;

  useEffect(
    () => () => {
      timers.current.forEach((timer) => {
        window.clearTimeout(timer);
      });
    },
    [],
  );

  const spin = () => {
    play.mutate(undefined, {
      onSuccess: (win) => {
        const still =
          typeof window.matchMedia !== 'function' ||
          !window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
        const finish = () => {
          timers.current.forEach((timer) => {
            window.clearTimeout(timer);
          });
          timers.current = [];
          setSpinning(false);
          setWon(win);
          void refresh();
        };
        if (still) {
          finish();
          return;
        }
        // The result is already decided by the server; the reel only takes its time showing it.
        setSpinning(true);
        for (let step = 1; step * 120 < SPIN_MS; step += 1) {
          timers.current.push(
            window.setTimeout(() => {
              setFace(step % prizes.length);
            }, step * 120),
          );
        }
        timers.current.push(window.setTimeout(finish, SPIN_MS));
      },
    });
  };

  const shown = spinning ? prizes[face]?.amount : result?.amount;
  return (
    <section className="eco-panel">
      <h2>Щаслива іскра</h2>
      <p>Безкоштовна лотерея: одна спроба на день, програшів немає.</p>
      <div
        className={`eco-reel ${spinning ? 'is-spinning' : ''} ${!spinning && result ? 'is-won' : ''}`}
      >
        {shown === undefined ? (
          <span className="eco-quiet">Удача чекає</span>
        ) : (
          <Amount value={shown} size={28} />
        )}
      </div>
      <Button
        busy={play.isPending || spinning}
        disabled={!available || Boolean(won)}
        onClick={spin}
      >
        {available && !won ? 'Крутити' : 'Наступна спроба — завтра'}
      </Button>
      <p role="status">
        {!spinning && result
          ? `Виграш: ${sparks(result.amount)}${result.item_name ? ` і значок «${result.item_name}»!` : '.'}`
          : ''}
      </p>
      {play.isError ? <Notice tone="error" title={play.error.message} /> : null}
      <details>
        <summary>Шанси виграшу</summary>
        <ul className="eco-list">
          {prizes.map((prize) => (
            <li key={prize.code}>
              <span>
                {sparks(prize.amount)}
                {prize.item_name ? <small>і значок «{prize.item_name}»</small> : null}
              </span>
              <strong>{prize.chance.toLocaleString('uk-UA')}%</strong>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function Achievements({ rewards }: { rewards: Rewards }) {
  const claim = useClaimAchievement();
  return (
    <section className="eco-panel">
      <h2>Досягнення</h2>
      {claim.isError ? <Notice tone="error" title={claim.error.message} /> : null}
      <ul className="eco-achievements">
        {rewards.achievements.map((item) => {
          const ready = !item.claimed && item.progress >= item.goal;
          return (
            <li key={item.code} className={item.claimed ? 'is-claimed' : ''}>
              <div className="eco-row">
                <strong>{item.title}</strong>
                <Amount value={item.amount} />
              </div>
              <p className="eco-quiet">{item.hint}</p>
              <progress
                value={item.progress}
                max={item.goal}
                aria-label={`${item.title}: ${String(item.progress)} з ${String(item.goal)}`}
              />
              {item.claimed ? (
                <p className="eco-quiet">✓ Отримано</p>
              ) : (
                <Button
                  look={ready ? 'primary' : 'secondary'}
                  disabled={!ready}
                  busy={claim.isPending && claim.variables === item.code}
                  onClick={() => {
                    claim.mutate(item.code);
                  }}
                >
                  {ready ? 'Забрати' : `${String(item.progress)} з ${String(item.goal)}`}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Rules({ rewards }: { rewards: Rewards }) {
  return (
    <section className="eco-panel">
      <h2>Як ще заробити</h2>
      <ul className="eco-list">
        {rewards.rules.map((rule) => (
          <li key={rule.code}>
            <span>
              {rule.title}
              {rule.daily_cap && rule.daily_cap > 1 ? (
                <small>
                  Сьогодні {Math.min(rule.today, rule.daily_cap)} з {rule.daily_cap}
                </small>
              ) : null}
            </span>
            <Amount value={rule.amount} signed />
          </li>
        ))}
      </ul>
      <p className="eco-quiet">
        Коментар рахується від 20 символів. Свої вподобання та повторні підписки не приносять
        Іскорок. Щоденні ліміти оновлюються опівночі за Києвом.
      </p>
    </section>
  );
}
