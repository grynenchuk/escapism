import './economy.css';

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { sparks, useWallet } from './api';
import { Spark } from './Spark';

const COUNT_MS = 700;

function canAnimate(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: no-preference)').matches
  );
}

/** Counts from the old number to the new one. */
function useCounting(target: number | undefined): number | undefined {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    from.current = target;
    if (target === undefined || start === undefined || start === target || !canAnimate()) {
      setShown(target);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const share = Math.min(1, (now - began) / COUNT_MS);
      setShown(Math.round(start + (target - start) * (1 - (1 - share) ** 3)));
      if (share < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [target]);
  return shown;
}

/** Short enough for a phone's top bar: 12 480 becomes 12,5 тис. */
export function compact(value: number): string {
  if (value < 10_000) return value.toLocaleString('uk-UA');
  const short = value >= 1_000_000 ? [value / 1_000_000, 'млн'] : [value / 1000, 'тис'];
  return `${(short[0] as number).toLocaleString('uk-UA', { maximumFractionDigits: 1 })} ${String(short[1])}`;
}

/**
 * The balance in the top bar. When it changes, the number counts to the new value and the difference
 * floats away from it. A dot says that today's gift is still waiting.
 */
export function BalanceChip() {
  const query = useWallet();
  const wallet = query.data;
  const balance = wallet?.balance;
  const shown = useCounting(balance);
  const previous = useRef(balance);
  const [change, setChange] = useState<{ id: number; by: number } | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = balance;
    if (balance === undefined || before === undefined || balance === before) return;
    setChange((last) => ({ id: (last?.id ?? 0) + 1, by: balance - before }));
  }, [balance]);

  // Its place in the header is kept until the balance is known.
  if (balance === undefined)
    return query.isLoading ? (
      <span className="eco-chip is-coming" aria-hidden="true">
        <Spark size={18} />
        <span className="eco-chip-number">000</span>
      </span>
    ) : null;
  const waiting = wallet?.daily_available ?? false;
  return (
    <Link
      to={waiting ? '/rewards' : '/wallet'}
      className={`eco-chip ${waiting ? 'is-waiting' : ''}`}
      aria-label={`Баланс: ${sparks(balance)}${waiting ? '. Чекає щоденний подарунок' : ''}`}
    >
      <span className="eco-chip-sheen" aria-hidden="true" />
      <Spark size={18} glow />
      <span className="eco-chip-number" aria-hidden="true">
        {compact(shown ?? balance)}
      </span>
      {waiting ? <span className="eco-chip-dot" aria-hidden="true" /> : null}
      {change ? (
        <span
          key={change.id}
          className={`eco-chip-change ${change.by > 0 ? 'is-gain' : 'is-loss'}`}
          aria-hidden="true"
        >
          {change.by > 0 ? '+' : '−'}
          {Math.abs(change.by).toLocaleString('uk-UA')}
        </span>
      ) : null}
      <span className="sr-only" role="status">
        {change ? `${change.by > 0 ? 'Отримано' : 'Витрачено'} ${sparks(Math.abs(change.by))}` : ''}
      </span>
    </Link>
  );
}
