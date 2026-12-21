import '@/features/economy/economy.css';
import './wheel.css';

import { FerrisWheel } from 'lucide-react';
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react';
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
import { Masthead } from '@/shared/components/Masthead';

/** A spin by the button. */
const BUTTON_SPIN = { turns: 6, ms: 5200 };
const SIZE = 400;
const CENTRE = SIZE / 2;
const RADIUS = 184;
const BULBS = 24;
/** How far the wheel must be turned by hand to count as a spin, so that a stray touch costs nothing. */
const PULL = 45;
/** A hand that rests this long before letting go gives the wheel no push. */
const REST_MS = 90;

/** How long and how far the wheel runs after a push of `speed` degrees per millisecond. */
export function thrown(speed: number): { turns: number; ms: number } {
  const push = Math.min(Math.abs(speed), 2.5);
  return { turns: Math.round(3 + push * 4.4), ms: Math.round(3400 + push * 1850) };
}

/** Each segment's colours, by prize code: from the outer edge inwards. */
const PAINT: Record<string, [string, string]> = {
  wheel10: ['#c6d1df', '#aebdce'],
  wheel100: ['#e8c9c7', '#d9b0af'],
  wheel20: ['#c6d1df', '#aebdce'],
  wheel_jackpot: ['#a29c7f', '#827b60'],
  wheel30: ['#e8c9c7', '#d9b0af'],
  wheel250: ['#c6d1df', '#aebdce'],
  wheel_none: ['#e5e0d5', '#c9c1b0'],
  wheel50: ['#a29c7f', '#827b60'],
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

/** The direction of a point from the middle of the element, in degrees. */
function bearing(event: PointerEvent): number {
  const box = event.currentTarget.getBoundingClientRect();
  const x = event.clientX - box.left - box.width / 2;
  const y = event.clientY - box.top - box.height / 2;
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/** The wheel of fortune: a spin costs Sparks, the server decides where it stops. */
export function WheelPage() {
  const query = useRewards();
  return (
    <div className="eco-page wheel-page">
      <title>Колесо фортуни · Escapism</title>
      <Masthead
        title="Колесо фортуни"
        lead="Крути за Іскорки: виграші до 500 Іскорок і предмети, яких немає в продажу."
        actions={
          <>
            {query.data ? (
              <ButtonLink to="/wallet" look="secondary">
                <Amount value={query.data.balance} />
              </ButtonLink>
            ) : null}
            <ButtonLink to="/rewards" look="secondary">
              Безкоштовна лотерея
            </ButtonLink>
          </>
        }
      />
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
  // How far the hand has turned the wheel; null while nobody holds it.
  const [drag, setDrag] = useState<number | null>(null);
  const held = useRef<{
    pointer: number;
    at: number;
    turn: number;
    time: number;
    speed: number;
  } | null>(null);
  const [spinMs, setSpinMs] = useState(BUTTON_SPIN.ms);
  const { segments, cost } = wheel;
  const step = 360 / segments.length;
  const left = Math.max(0, wheel.daily_limit - wheel.spins_today);
  const short = cost - balance;
  const ready = left > 0 && short <= 0 && !spin.isPending && !spinning;

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );

  // The push only changes how the wheel runs: where it stops is the server's decision.
  const go = (direction: 1 | -1 = 1, { turns, ms } = BUTTON_SPIN) => {
    setResult(null);
    setSpinMs(ms);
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
        // It keeps going the way it was pushed, from wherever the hand left it.
        setTurned((now) =>
          direction > 0
            ? Math.floor(now / 360) * 360 + turns * 360 + target
            : Math.ceil(now / 360) * 360 - (turns + 1) * 360 + target,
        );
        if (!canAnimate()) {
          finish();
          return;
        }
        setSpinning(true);
        timer.current = window.setTimeout(finish, ms);
      },
    });
  };

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (!ready || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = {
      pointer: event.pointerId,
      at: bearing(event),
      turn: 0,
      time: event.timeStamp,
      speed: 0,
    };
    setResult(null);
    setDrag(0);
  };
  const pull = (event: PointerEvent<HTMLDivElement>) => {
    const hold = held.current;
    if (hold?.pointer !== event.pointerId) return;
    const at = bearing(event);
    // The shortest way between two bearings, so crossing 180 degrees is not a full turn back.
    const moved = ((at - hold.at + 540) % 360) - 180;
    const passed = Math.max(1, event.timeStamp - hold.time);
    hold.turn += moved;
    hold.at = at;
    hold.time = event.timeStamp;
    // Smoothed, so one jumpy sample does not decide the throw.
    hold.speed = hold.speed * 0.4 + (moved / passed) * 0.6;
    setDrag(hold.turn);
  };
  const release = (event: PointerEvent<HTMLDivElement>) => {
    const hold = held.current;
    if (hold?.pointer !== event.pointerId) return;
    held.current = null;
    setDrag(null);
    // Cancelled by the system, or barely moved: the wheel springs back and nothing is spent.
    if (event.type === 'pointercancel' || Math.abs(hold.turn) < PULL || !ready) return;
    setTurned((now) => now + hold.turn);
    const speed = event.timeStamp - hold.time > REST_MS ? 0 : hold.speed;
    go(hold.turn > 0 ? 1 : -1, thrown(speed));
  };

  const jackpot = result?.code === 'wheel_jackpot';
  return (
    <>
      <section className="whl-stage" aria-labelledby="whl-title">
        <h2 id="whl-title" className="sr-only">
          Колесо
        </h2>
        <div
          className={`whl-wrap ${spinning ? 'is-spinning' : ''} ${ready ? 'is-ready' : ''} ${drag === null ? '' : 'is-held'}`}
          onPointerDown={grab}
          onPointerMove={pull}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <svg className="whl-pointer" viewBox="0 0 40 52" aria-hidden="true">
            <defs>
              <linearGradient id="whl-pin" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f8f5ed" />
                <stop offset=".5" stopColor="#a29c7f" />
                <stop offset="1" stopColor="#827b60" />
              </linearGradient>
            </defs>
            <path
              d="M20 50 4 14a17 17 0 1 1 32 0Z"
              fill="url(#whl-pin)"
              stroke="#5a3c0e"
              strokeOpacity=".4"
            />
            <circle
              cx="20"
              cy="15"
              r="6"
              style={{ fill: 'var(--margin)' }}
              stroke="#fff"
              strokeWidth="2"
            />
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
                <stop offset="0" stopColor="#f8f5ed" />
                <stop offset=".3" stopColor="#a29c7f" />
                <stop offset=".55" stopColor="#e8c9c7" />
                <stop offset=".8" stopColor="#827b60" />
                <stop offset="1" stopColor="#c6d1df" />
              </linearGradient>
              <radialGradient id="whl-hub" cx="0.4" cy="0.35" r="0.7">
                <stop offset="0" stopColor="#f8f5ed" />
                <stop offset=".55" stopColor="#a29c7f" />
                <stop offset="1" stopColor="#827b60" />
              </radialGradient>
            </defs>
            <circle cx={CENTRE} cy={CENTRE} r={RADIUS + 14} fill="url(#whl-rim)" />
            <circle cx={CENTRE} cy={CENTRE} r={RADIUS + 4} fill="#827b60" />
            <g
              className="whl-disc"
              style={{
                rotate: `${String(turned + (drag ?? 0))}deg`,
                transitionDuration:
                  drag !== null || !canAnimate() ? '0ms' : `${String(spinning ? spinMs : 300)}ms`,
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
                      stroke="#f8f5ed"
                      strokeOpacity=".85"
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
                          fill="#ffffff"
                          opacity=".85"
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
              stroke="#fbe7ad"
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
            onClick={() => {
              go();
            }}
          >
            <FerrisWheel aria-hidden="true" size={20} />
            {left === 0 ? 'Оберти на сьогодні скінчились' : `Крутити за ${sparks(cost)}`}
          </Button>
          {ready ? (
            <p className="whl-left">
              Або розкрути колесо мишкою чи пальцем: що сильніший розмах, то довше крутиться.
            </p>
          ) : null}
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

const CONFETTI = ['#962a40', '#1f7359', '#e3bd66', '#2f4278'];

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
