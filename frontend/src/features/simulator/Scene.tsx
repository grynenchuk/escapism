import { useId } from 'react';

import type { MoodId } from './moods';

/** Drops on a window pane: place across and down, size, and whether it runs. */
const DROPS = [
  [4, 12, 5, 0],
  [9, 58, 8, 1],
  [15, 30, 4, 0],
  [22, 8, 7, 1],
  [31, 44, 4, 0],
  [43, 16, 5, 0],
  [55, 36, 4, 0],
  [64, 10, 8, 1],
  [73, 50, 5, 0],
  [82, 20, 6, 0],
  [89, 38, 9, 1],
  [95, 66, 5, 0],
] as const;

function Rain() {
  return DROPS.map(([left, top, size, runs]) => (
    <i
      key={left}
      className={runs ? 'sim-drop is-running' : 'sim-drop'}
      style={{
        left: `${String(left)}%`,
        top: `${String(top)}%`,
        width: size,
        height: size * 1.25,
        animationDelay: `${String(-left / 6)}s`,
      }}
    />
  ));
}

function Letter({ week }: { week: number }) {
  return (
    <svg className="sim-postmark" viewBox="0 0 190 100" fill="none" stroke="currentColor">
      <circle cx="50" cy="50" r="42" strokeWidth="2.5" />
      <circle cx="50" cy="50" r="28" strokeWidth="1.2" />
      <text x="50" y="48" textAnchor="middle" stroke="none" fill="currentColor" fontSize="9">
        ТИЖДЕНЬ
      </text>
      <text x="50" y="65" textAnchor="middle" stroke="none" fill="currentColor" fontSize="17">
        {week}
      </text>
      {[26, 38, 50, 62, 74].map((y) => (
        <path
          key={y}
          strokeWidth="2"
          d={`M${String(y === 26 || y === 74 ? 88 : 94)} ${String(y)}q12-7 24 0t24 0t24 0t24 0`}
        />
      ))}
    </svg>
  );
}

/** A circle in one stroke: thick where the brush was pressed, thin where it was lifted. The mask draws it. */
function Silence() {
  // Several texts can lie open at once, and each needs its own mask.
  const mask = useId();
  return (
    <svg className="sim-enso" viewBox="0 0 200 200" fill="currentColor">
      <mask id={mask}>
        <path
          pathLength="1"
          fill="none"
          stroke="#fff"
          strokeWidth="44"
          d="M128 16A88 88 0 1 0 160 36"
        />
      </mask>
      <g mask={`url(#${mask})`} fillRule="evenodd">
        <path d="M100 8a92 92 0 1 0 0 184a92 92 0 1 0 0-184ZM107 14a83 83 0 1 1 0 166a83 83 0 1 1 0-166Z" />
        <path
          opacity=".55"
          d="M98 4a95 95 0 1 0 0 190a95 95 0 1 0 0-190ZM100 5.5a93.5 93.5 0 1 1 0 187a93.5 93.5 0 1 1 0-187Z"
        />
      </g>
    </svg>
  );
}

function Train() {
  return (
    <>
      <i className="sim-moon" />
      <i className="sim-lights is-far" />
      <i className="sim-lights" />
    </>
  );
}

/** Pairs of leaves up the stem, smaller towards the top. */
const LEAVES = [0, 1, 2, 3, 4, 5];

function Herbarium() {
  return (
    <svg className="sim-fern" viewBox="0 0 140 220" fill="currentColor">
      <path
        d="M66 214C74 160 60 110 74 26"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {LEAVES.map((step) => {
        const y = 172 - step * 25;
        const size = 1 - step * 0.11;
        return (
          <g key={step} transform={`translate(${String(68 + step * 0.6)} ${String(y)})`}>
            <path
              opacity=".82"
              transform={`rotate(-28) scale(${String(size)})`}
              d="M0 0C-14-16-38-18-56-6-40 6-16 8 0 0Z"
            />
            <path
              opacity=".66"
              transform={`translate(0 -9) rotate(26) scale(${String(size)})`}
              d="M0 0C14-16 38-18 56-6 40 6 16 8 0 0Z"
            />
          </g>
        );
      })}
      <path d="M74 30C62 18 66 6 76 0c8 10 8 22-2 30Z" opacity=".8" />
    </svg>
  );
}

/** What surrounds the sheet. Only decoration, so it is hidden from screen readers and lets clicks through. */
export function Scene({ mood, week }: { mood: MoodId; week: number }) {
  return (
    <span key={mood} className="sim-scene" aria-hidden="true">
      {mood === 'rain' ? <Rain /> : null}
      {mood === 'letter' ? <Letter week={week} /> : null}
      {mood === 'silence' ? <Silence /> : null}
      {mood === 'train' ? <Train /> : null}
      {mood === 'herbarium' ? <Herbarium /> : null}
    </span>
  );
}
