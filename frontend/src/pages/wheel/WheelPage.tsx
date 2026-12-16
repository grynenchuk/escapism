import '@/features/economy/economy.css';
import './wheel.css';

import { FerrisWheel } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import {
  plural,
  type Spin,
  sparks,
  useRefresh,
  useRewards,
  useSpin,
  type Wheel,
} from '@/features/economy/api';
import { Amount, Spark } from '@/features/economy/Spark';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

const SPIN_MS = 5200;
const TURNS = 6;
const SIZE = 400;
const CENTRE = SIZE / 2;
const RADIUS = 184;
const BULBS = 24;

/** Each segment's colours, by prize code: from the outer edge inwards. */
const PAINT: Record<string, [string, string]> = {
  wheel10: ['#4361ee', '#3a0ca3'],
  wheel100: ['#f72585', '#9d0b6b'],
  wheel20: ['#4cc9f0', '#2463b5'],
  wheel_jackpot: ['#ffe08a', '#d38412'],
  wheel30: ['#a46bf5', '#5a0ca8'],
  wheel250: ['#ff8a3d', '#d0215e'],
  wheel_none: ['#4b5563', '#1f2937'],
  wheel50: ['#2dd4bf', '#0b7285'],
};

function canAnimate(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: no-preference)').matches
  );
}

function point(angle: number, radius: number): string {
  const radians = ((angle - 90) * Math.PI) / 180;
  return `${(CENTRE + Math.cos(radians) * radius).toFixed(2)} ${(CENTRE + Math.sin(radians) * radius).toFixed(2)}`;
}

/** The wheel of fortune: a spin costs Sparks, the server decides where it stops. */
export function WheelPage() {
  const query = useRewards();
  return (
    <div className="eco-page">
      <title>Колесо фортуни · Escapism</title>
      <header className="eco-head">
        <div>
          <h1>Колесо фортуни</h1>
          <p>Крути за Іскорки: виграші до 500 Іскорок і предмети, яких немає в продажу.</p>
        </div>
        <div className="eco-row">
          {query.data ? (
            <ButtonLink to="/wallet" look="secondary">
              <Amount value={query.data.balance} />
            </ButtonLink>
          ) : null}
          <ButtonLink to="/rewards" look="secondary">
            Безкоштовна лотерея
          </ButtonLink>
        </div>
      </header>
      {query.isPending ? <Loader label="Розкручуємо колесо…" /> : null}
      {query.isError ? (
        <ErrorState title="Колесо не завантажилось" onRetry={() => void query.refetch()} />
      ) : null}
      {query.data ? <Fortune wheel={query.data.wheel} balance={query.data.balance} /> : null}
    </div>
  );
}

function Fortune({ wheel, balance }: { wheel: Wheel; balance: number }) {
  const spin = useSpin();
  const refresh = useRefresh();
  const [turned, setTurned] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<Spin | null>(null);
  const [history, setHistory] = useState<Spin[]>([]);
  const timer = useRef(0);
  const { segments, cost } = wheel;
  const step = 360 / segments.length;
  const left = Math.max(0, wheel.daily_limit - wheel.spins_today);
  const short = cost - balance;

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  const go = () => {
    setResult(null);
    spin.mutate(crypto.randomUUID(), {
      onSuccess: (won) => {
        const finish = () => {
          setSpinning(false);
          setResult(won);
          setHistory((last) => [won, ...last].slice(0, 6));
          void refresh();
        };
        // The wheel stops with the won segment under the pointer, a little off its middle.
        const middle = won.segment * step + step / 2;
        const jitter = (Math.random() - 0.5) * step * 0.6;
        const target = (360 - middle + jitter + 360) % 360;
        const from = turned - (turned % 360);
        setTurned(from + TURNS * 360 + target);
        if (!canAnimate()) {
          finish();
          return;
        }
        setSpinning(true);
        timer.current = window.setTimeout(finish, SPIN_MS);
      },
    });
  };

  const jackpot = result?.code === 'wheel_jackpot';
  return (
    <>
      <section className="whl-stage" aria-labelledby="whl-title">
        <h2 id="whl-title" className="sr-only">
          Колесо
        </h2>
        <div className={`whl-wrap ${spinning ? 'is-spinning' : ''}`}>
          <svg className="whl-pointer" viewBox="0 0 40 52" aria-hidden="true">
            <defs>
              <linearGradient id="whl-pin" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff4c2" />
                <stop offset=".5" stopColor="#f5b82e" />
                <stop offset="1" stopColor="#a8600c" />
              </linearGradient>
            </defs>
            <path
              d="M20 50 4 14a17 17 0 1 1 32 0Z"
              fill="url(#whl-pin)"
              stroke="#7c2d12"
              strokeOpacity=".4"
            />
            <circle cx="20" cy="15" r="6" fill="#f72585" stroke="#fff" strokeWidth="2" />
          </svg>
          <svg
            className="whl-wheel"
            viewBox={`0 0 ${String(SIZE)} ${String(SIZE)}`}
            role="img"
            aria-label={`Колесо з ${String(segments.length)} секторів`}
          >
            <defs>
              {segments.map((segment) => {
                const [outer, inner] = PAINT[segment.code] ?? ['#64748b', '#334155'];
                return (
                  <radialGradient
                    key={segment.code}
                    id={`whl-${segment.code}`}
                    cx={CENTRE}
                    cy={CENTRE}
                    r={RADIUS}
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0.15" stopColor={inner} />
                    <stop offset="1" stopColor={outer} />
                  </radialGradient>
                );
              })}
              <linearGradient id="whl-rim" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff1b8" />
                <stop offset=".3" stopColor="#d39b2a" />
                <stop offset=".55" stopColor="#fff1b8" />
                <stop offset=".8" stopColor="#a8600c" />
                <stop offset="1" stopColor="#f5c542" />
              </linearGradient>
              <radialGradient id="whl-hub" cx="0.4" cy="0.35" r="0.7">
                <stop offset="0" stopColor="#fff8dc" />
                <stop offset=".5" stopColor="#f5b82e" />
                <stop offset="1" stopColor="#8a4b0a" />
              </radialGradient>
            </defs>
            <circle cx={CENTRE} cy={CENTRE} r={RADIUS + 14} fill="url(#whl-rim)" />
            <circle cx={CENTRE} cy={CENTRE} r={RADIUS + 4} fill="#1b1030" />
            <g
              className="whl-disc"
              style={{
                rotate: `${String(turned)}deg`,
                transitionDuration: canAnimate() ? `${String(SPIN_MS)}ms` : '0ms',
              }}
            >
              {segments.map((segment, at) => {
                const start = at * step;
                const end = start + step;
                const label =
                  segment.code === 'wheel_jackpot'
                    ? 'ДЖЕКПОТ'
                    : segment.amount
                      ? segment.amount.toLocaleString('uk-UA')
                      : 'Майже!';
                return (
                  <g key={segment.code}>
                    <path
                      d={`M${String(CENTRE)} ${String(CENTRE)}L${point(start, RADIUS)}A${String(RADIUS)} ${String(RADIUS)} 0 0 1 ${point(end, RADIUS)}Z`}
                      fill={`url(#whl-${segment.code})`}
                      stroke="#ffe7a8"
                      strokeOpacity=".55"
                      strokeWidth="1.5"
                    />
                    <g
                      transform={`rotate(${String(start + step / 2)} ${String(CENTRE)} ${String(CENTRE)})`}
                    >
                      <text
                        x={CENTRE}
                        y={CENTRE - RADIUS + 46}
                        className={`whl-label ${segment.code === 'wheel_jackpot' ? 'is-jackpot' : ''}`}
                        textAnchor="middle"
                      >
                        {label}
                      </text>
                      {segment.amount && segment.code !== 'wheel_jackpot' ? (
                        <path
                          transform={`translate(${String(CENTRE - 9)} ${String(CENTRE - RADIUS + 58)}) scale(0.75)`}
                          d="M12 1c.9 6.2 4.8 10.1 11 11-6.2.9-10.1 4.8-11 11-.9-6.2-4.8-10.1-11-11C7.2 11.1 11.1 7.2 12 1Z"
                          fill="#ffe08a"
                        />
                      ) : null}
                      {segment.code === 'wheel_jackpot' ? (
                        <text
                          x={CENTRE}
                          y={CENTRE - RADIUS + 70}
                          className="whl-label is-small"
                          textAnchor="middle"
                        >
                          500 + приз
                        </text>
                      ) : null}
                    </g>
                  </g>
                );
              })}
            </g>
            {Array.from({ length: BULBS }, (_, at) => {
              const [x, y] = point((at * 360) / BULBS, RADIUS + 9).split(' ');
              return (
                <circle
                  key={at}
                  className={`whl-bulb ${at % 2 ? 'is-odd' : ''}`}
                  cx={x}
                  cy={y}
                  r="4"
                />
              );
            })}
            <circle
              cx={CENTRE}
              cy={CENTRE}
              r="46"
              fill="url(#whl-hub)"
              stroke="#fff1b8"
              strokeWidth="3"
            />
            <path
              transform={`translate(${String(CENTRE - 24)} ${String(CENTRE - 24)}) scale(2)`}
              d="M12 1c.9 6.2 4.8 10.1 11 11-6.2.9-10.1 4.8-11 11-.9-6.2-4.8-10.1-11-11C7.2 11.1 11.1 7.2 12 1Z"
              fill="#fffaf0"
              opacity=".95"
            />
          </svg>
          {result && !spinning ? <Prize result={result} jackpot={jackpot} /> : null}
        </div>

        <div className="whl-controls">
          <Button
            className="whl-button"
            busy={spin.isPending || spinning}
            disabled={left === 0 || short > 0}
            onClick={go}
          >
            <FerrisWheel aria-hidden="true" size={20} />
            {left === 0 ? 'Оберти на сьогодні скінчились' : `Крутити за ${sparks(cost)}`}
          </Button>
          <p className="whl-left">
            Сьогодні залишилось {left} {plural(left, 'оберт', 'оберти', 'обертів')} з{' '}
            {wheel.daily_limit}
          </p>
          {short > 0 && left > 0 ? (
            <p className="whl-left">
              Бракує {sparks(short)}. <Link to="/rewards">Заробити →</Link>
            </p>
          ) : null}
          {spin.isError ? <Notice tone="error" title={spin.error.message} /> : null}
          <p className="sr-only" role="status">
            {result && !spinning
              ? result.amount
                ? `Виграш: ${sparks(result.amount)}${result.item_name ? ` і «${result.item_name}»` : ''}.`
                : 'Цього разу без виграшу.'
              : ''}
          </p>
        </div>
      </section>

      <div className="eco-columns">
        <section className="eco-panel">
          <h2>Твої оберти</h2>
          {history.length ? (
            <ul className="eco-list">
              {history.map((one, at) => (
                <li key={`${String(at)}-${one.code}`}>
                  <span>
                    {one.item_name
                      ? `Джекпот і «${one.item_name}»`
                      : one.amount
                        ? 'Виграш'
                        : 'Майже!'}
                  </span>
                  <span className={one.amount - cost >= 0 ? 'eco-gain' : 'eco-loss'}>
                    <Amount value={one.amount - cost} signed />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="eco-quiet">Тут з’являться виграші цього візиту.</p>
          )}
        </section>
        <section className="eco-panel">
          <h2>Шанси</h2>
          <ul className="eco-list">
            {[...segments]
              .sort((a, b) => b.chance - a.chance)
              .map((segment) => (
                <li key={segment.code}>
                  <span>
                    {segment.amount ? sparks(segment.amount) : 'Без виграшу'}
                    {segment.item ? <small>і предмет, якого немає в продажу</small> : null}
                  </span>
                  <strong>{segment.chance.toLocaleString('uk-UA')}%</strong>
                </li>
              ))}
          </ul>
          <p className="eco-quiet">
            Результат вирішує сервер ще до того, як колесо почне крутитися. У середньому колесо
            повертає трохи менше, ніж коштує оберт: це гра на удачу, а не заробіток.
          </p>
        </section>
      </div>
    </>
  );
}

const CONFETTI = ['#f72585', '#4cc9f0', '#f5c542', '#9b5cf6', '#2ee59d', '#ff8a3d'];

function Prize({ result, jackpot }: { result: Spin; jackpot: boolean }) {
  const pieces = result.amount ? (jackpot ? 70 : 36) : 0;
  return (
    <div className={`whl-prize ${jackpot ? 'is-jackpot' : ''} ${result.amount ? '' : 'is-empty'}`}>
      <div className="whl-confetti" aria-hidden="true">
        {Array.from({ length: pieces }, (_, at) => {
          const angle = (at / pieces) * Math.PI * 2;
          const reach = 120 + ((at * 53) % 140);
          return (
            <i
              key={at}
              style={
                {
                  '--x': `${(Math.cos(angle) * reach).toFixed(0)}px`,
                  '--y': `${(Math.sin(angle) * reach).toFixed(0)}px`,
                  '--r': `${String((at * 97) % 720)}deg`,
                  '--c': CONFETTI[at % CONFETTI.length],
                  '--d': `${String((at % 7) * 40)}ms`,
                } as CSSProperties
              }
            />
          );
        })}
      </div>
      <div className="whl-prize-card">
        {jackpot ? <strong className="whl-prize-title">Джекпот!</strong> : null}
        {result.amount ? (
          <span className="whl-prize-amount">
            <Spark size={34} glow />+{result.amount.toLocaleString('uk-UA')}
          </span>
        ) : (
          <span className="whl-prize-amount is-empty">Майже!</span>
        )}
        <small>
          {result.item_name
            ? `І «${result.item_name}» — вже у твоїй колекції`
            : result.amount
              ? sparks(result.amount)
              : 'Наступного разу пощастить'}
        </small>
      </div>
    </div>
  );
}
