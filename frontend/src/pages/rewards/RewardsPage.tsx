import '@/features/economy/economy.css';
import './rewards.css';

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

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
import { InviteSection } from '@/features/economy/InviteSection';
import { MonthSection } from '@/features/economy/MonthSection';
import { Amount } from '@/features/economy/Spark';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { Masthead } from '@/shared/components/Masthead';

const SPIN_MS = 1800;

/** Every way to get Sparks: the daily visit, the free lottery, achievements and everyday actions. */
export function RewardsPage() {
  const query = useRewards();
  return (
    <div className="rw-page">
      <title>Нагороди · Escapism</title>
      <Masthead
        kicker="Іскорки"
        title="Нагороди"
        lead="Забирай щоденні подарунки, виконуй досягнення та обмінюй Іскорки на оформлення."
        actions={
          <div className="rw-balance">
            {query.data ? (
              <Link to="/wallet">
                <Amount value={query.data.balance} />
              </Link>
            ) : null}
            <Link to="/shop">Магазин</Link>
          </div>
        }
      />
      {query.isPending ? <Loader label="Рахуємо Іскорки…" /> : null}
      {query.isError ? (
        <ErrorState title="Нагороди не завантажились" onRetry={() => void query.refetch()} />
      ) : null}
      {query.data ? (
        <>
          <Daily rewards={query.data} />
          <Lottery rewards={query.data} />
          <MonthSection />
          <InviteSection />
          <section className="rw-section rw-wheel">
            <div className="rw-row">
              <h2>Колесо фортуни</h2>
              <ButtonLink to="/wheel" look="secondary" className="rw-button">
                Крутити колесо
              </ButtonLink>
            </div>
            <p className="eco-quiet">
              Оберт за {sparks(query.data.wheel.cost)}: до 500 Іскорок і предмети, яких немає в
              продажу.
            </p>
          </section>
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
    <section className="rw-section rw-daily">
      <h2>Щоденний подарунок</h2>
      <p>
        Серія: {streak} {plural(streak, 'день', 'дні', 'днів')} поспіль. За кожен сьомий —{' '}
        {sparks(rewards.streak_amount)} зверху та особлива тема.
      </p>
      <ol className="rw-streak" aria-label={`Пройдено ${String(lit)} з ${String(goal)} днів`}>
        {Array.from({ length: goal }, (_, at) => (
          <li key={at} className={at < lit ? 'is-done' : ''}>
            {at + 1}
          </li>
        ))}
      </ol>
      <Button
        className="rw-button"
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
    <section className="rw-section rw-lottery">
      <h2>Щаслива іскра</h2>
      <p>Безкоштовна лотерея: одна спроба на день, програшів немає.</p>
      <div className={`rw-reel ${spinning ? 'is-spinning' : ''} `}>
        {shown === undefined ? (
          <span className="eco-quiet">Удача чекає</span>
        ) : (
          <Amount value={shown} size={24} />
        )}
      </div>
      <Button
        className="rw-button"
        busy={play.isPending || spinning}
        disabled={!available || Boolean(won)}
        onClick={spin}
      >
        {available && !won ? 'Крутити' : 'Наступна спроба — завтра'}
      </Button>
      <p role="status">
        {!spinning && result
          ? `Виграш: ${sparks(result.amount)}${result.item_name ? ` і «${result.item_name}»!` : '.'}`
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
                {prize.item_name ? <small>і «{prize.item_name}»</small> : null}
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
    <section className="rw-section rw-achievements-section">
      <h2>Досягнення</h2>
      {claim.isError ? <Notice tone="error" title={claim.error.message} /> : null}
      <ul className="rw-achievements">
        {rewards.achievements.map((item) => {
          const ready = !item.claimed && item.progress >= item.goal;
          return (
            <li key={item.code}>
              <div>
                <strong>{item.title}</strong>
                <p className="eco-quiet">{item.hint}</p>
                {item.claimed ? null : (
                  <progress
                    value={item.progress}
                    max={item.goal}
                    aria-label={`${item.title}: ${String(item.progress)} з ${String(item.goal)}`}
                  />
                )}
              </div>
              <div className="rw-side">
                <Amount value={item.amount} />
                {item.claimed ? (
                  <span className="eco-quiet">✓ Отримано</span>
                ) : ready ? (
                  <Button
                    className="rw-button"
                    busy={claim.isPending && claim.variables === item.code}
                    onClick={() => {
                      claim.mutate(item.code);
                    }}
                  >
                    Забрати
                  </Button>
                ) : (
                  <span className="eco-quiet">
                    {item.progress} з {item.goal}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Rules({ rewards }: { rewards: Rewards }) {
  return (
    <section className="rw-section rw-rules">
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
