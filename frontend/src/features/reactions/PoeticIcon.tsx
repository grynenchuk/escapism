import { type ReactNode } from 'react';

import './poetic.css';

export type PoeticKind =
  | 'dandelion'
  | 'candle'
  | 'moon'
  | 'ripple'
  | 'feather'
  | 'jester'
  | 'cup'
  | 'leaf'
  | 'lighthouse'
  | 'hourglass'
  | 'comet'
  | 'mask'
  | 'plane'
  | 'key'
  | 'sprout'
  | 'umbrella'
  // Sold for Sparks.
  | 'rose'
  | 'raven'
  | 'butterfly'
  | 'lantern'
  | 'crystal'
  | 'phoenix';

/** The everyday reactions, drawn the same way so that a row of them reads as one set. */
export type EverydayKind =
  | 'thumb'
  | 'heart'
  | 'laugh'
  | 'wow'
  | 'support'
  | 'fire'
  | 'crown'
  | 'sparkle'
  | 'rofl'
  | 'melt'
  | 'quill'
  | 'book';

type IconKind = PoeticKind | EverydayKind;

const FACE: [string, string, string] = ['#ffe98f', '#fcc436', '#e48f16'];

/** Light, main and deep colour of each reaction. They are drawn flat, as the heart of a like is. */
const SHADES: Record<IconKind, [string, string, string]> = {
  dandelion: ['#fff3c4', '#e9b949', '#a8791c'],
  candle: ['#ffe08a', '#f59a23', '#c2560c'],
  moon: ['#c9c2ff', '#8579e6', '#4d41ad'],
  ripple: ['#a5dbff', '#3f9be8', '#1b5fae'],
  feather: ['#9ee8c8', '#27a67a', '#0f6b4c'],
  jester: ['#ff9fc0', '#db4a80', '#94244f'],
  cup: ['#ffc09a', '#dc6a3c', '#98391a'],
  leaf: ['#ffbd7a', '#d9702c', '#97401a'],
  lighthouse: ['#a9dcf2', '#4595c0', '#235f85'],
  hourglass: ['#f3d9a6', '#bd9150', '#7c5726'],
  comet: ['#dcbcff', '#9d6ae0', '#6236a5'],
  mask: ['#f3b0e4', '#bb5fab', '#7a3270'],
  plane: ['#bcd9ff', '#5c92d8', '#2f5fa0'],
  key: ['#ffe48f', '#d2a322', '#8b6508'],
  sprout: ['#c7ec8b', '#6da832', '#3f6f16'],
  umbrella: ['#9fe3e0', '#36a0a4', '#1b666c'],
  rose: ['#ff9fb0', '#d92f58', '#8c0f33'],
  raven: ['#8e93b8', '#454a6e', '#1f2238'],
  butterfly: ['#8fe6ff', '#2f9fe0', '#4b3fb5'],
  lantern: ['#ff9d7a', '#e0432f', '#981c16'],
  crystal: ['#e2fbff', '#7fd0ea', '#3b78c4'],
  phoenix: ['#ffd66b', '#f46a2a', '#b81d4e'],
  thumb: ['#a8ccff', '#4a86e0', '#2453a3'],
  heart: ['#ff9aa8', '#e8435f', '#a31739'],
  laugh: FACE,
  wow: FACE,
  support: ['#ff9aa8', '#e8435f', '#a31739'],
  fire: ['#ffc24d', '#f4682a', '#bf2a1c'],
  crown: ['#ffe48f', '#e0a92a', '#9a6508'],
  sparkle: ['#fff0a8', '#f2bd3a', '#c07f10'],
  rofl: FACE,
  melt: FACE,
  quill: ['#c5cbe8', '#6470ad', '#343d73'],
  book: ['#9ee8c8', '#27a67a', '#0f6b4c'],
};

interface Paint {
  /** The body of the thing. */
  main: string;
  /** The side in the shade. */
  shade: string;
  light: string;
  middle: string;
  deep: string;
}

const RAYS = Array.from({ length: 12 }, (_, at) => (at * Math.PI) / 6);
const at = (angle: number, far: number) =>
  `${(23 + Math.cos(angle) * far).toFixed(1)} ${(18 + Math.sin(angle) * far).toFixed(1)}`;

/** A star of four rays. */
const spark = (x: number, y: number, r: number) =>
  `M${String(x)} ${String(y - r)}q${String(r * 0.18)} ${String(r * 0.82)} ${String(r)} ${String(r)}q${String(-r * 0.82)} ${String(r * 0.18)} ${String(-r)} ${String(r)}q${String(-r * 0.18)} ${String(-r * 0.82)} ${String(-r)} ${String(-r)}q${String(r * 0.82)} ${String(-r * 0.18)} ${String(r)} ${String(-r)}z`;

const HEART =
  'M24 42C10 33 4 25 4 16.5 4 10 9 6 14.5 6c4 0 7.5 2.2 9.5 6 2-3.8 5.5-6 9.5-6C39 6 44 10 44 16.5 44 25 38 33 24 42z';
const INK = '#5a3210';

const face = (main: string) => (
  <>
    <circle cx="24" cy="24" r="20" fill={main} />
  </>
);
/** Eyes shut with laughter. */
const merry = (
  <path d="M12.5 21q4-5.5 8 0M27.5 21q4-5.5 8 0" fill="none" stroke={INK} strokeWidth="2.8" />
);
const grin = (
  <>
    <path d="M12.5 26h23c0 7-5 11.5-11.5 11.5S12.5 33 12.5 26z" fill="#7a2a1c" />
    <path d="M14 26h20v3.5H14z" fill="#fff" />
    <path d="M17.5 35q6.5-5 13 0-6 4-13 0z" fill="#f2697a" />
  </>
);

const ART: Record<IconKind, (paint: Paint) => ReactNode> = {
  dandelion: ({ main, middle, deep, light }) => (
    <>
      <g className="pi-sway">
        <path d="M23 20c1 9 0 16-2 25" fill="none" stroke="#5f9a3c" strokeWidth="3" />
        <circle cx="23" cy="18" r="14" fill={light} opacity="0.55" />
        <path
          d={RAYS.map((angle) => `M23 18L${at(angle, 13)}`).join('')}
          fill="none"
          stroke={middle}
          strokeWidth="1.4"
        />
        {RAYS.map((angle) => {
          const [x, y] = at(angle, 13.5).split(' ');
          return <circle key={angle} cx={x} cy={y} r="2.5" fill={main} />;
        })}
        <circle cx="23" cy="18" r="4.2" fill={deep} />
      </g>
      <circle className="pi-fly" cx="40" cy="8" r="2.4" fill={middle} />
    </>
  ),
  candle: ({ main, light, deep }) => (
    <>
      <circle cx="24" cy="16" r="15" fill={light} opacity="0.28" />
      <path d="M16 28q8 3 16 0v13q0 3-3 3H19q-3 0-3-3z" fill="#f6e7cd" />
      <path d="M27 29.3q3-.3 5-1.3v13q0 3-3 3h-3z" fill="#d9bd92" />
      <path d="M24 30v-5" fill="none" stroke="#5b3a20" strokeWidth="2" />
      <path
        className="pi-flicker"
        d="M24 3c6 7 8.5 11 8.5 15a8.5 8.5 0 01-17 0c0-4 2.5-8 8.5-15z"
        fill={main}
      />
      <path d="M24 13c3 4 4 6 4 8a4 4 0 01-8 0c0-2 1-4 4-8z" fill="#fff6d2" />
      <path d="M12 44h24" fill="none" stroke={deep} strokeWidth="3" />
    </>
  ),
  moon: ({ main, light }) => (
    <>
      <g className="pi-rock">
        <path d="M27 5a19.5 19.5 0 1016 29A17 17 0 0127 5z" fill={main} />
      </g>
      <path className="pi-twinkle" d={spark(37, 15, 7.5)} fill={light} />
      <path className="pi-twinkle pi-late" d={spark(30, 26, 3.5)} fill={light} />
    </>
  ),
  ripple: ({ main, middle }) => (
    <>
      <ellipse cx="24" cy="37" rx="20" ry="7" fill={middle} opacity="0.25" />
      <ellipse
        className="pi-ripple"
        cx="24"
        cy="37"
        rx="20"
        ry="7"
        fill="none"
        stroke={middle}
        strokeWidth="2"
      />
      <ellipse cx="24" cy="37" rx="11" ry="3.6" fill={middle} opacity="0.45" />
      <path d="M24 3c7 9 10 14 10 19a10 10 0 01-20 0c0-5 3-10 10-19z" fill={main} />
    </>
  ),
  feather: ({ main, shade, deep }) => (
    <>
      <g className="pi-sway">
        <path d="M43 4C27 4 13 14 12 34c5-7 9-10 14-14z" fill={main} />
        <path d="M43 4c1 17-9 31-31 30 4-6 9-10 14-14z" fill={shade} />
        <path d="M33 24l-6-.5M27 29.5l-5.5-1" fill="none" stroke="#fff" strokeOpacity="0.45" />
        <path d="M7 41C13 30 22 20 36 10" fill="none" stroke="#fff3d6" strokeWidth="2" />
      </g>
      <path className="pi-write" d="M8 44c6-4 9 3 15 0s8-1 14-1" fill="none" stroke={deep} />
    </>
  ),
  jester: ({ main, shade, deep }) => (
    <>
      <g className="pi-ring">
        <path d="M13 35C15 24 12 17 4 18 8 8 20 9 23 21l1 14z" fill={main} />
        <path d="M35 35C33 24 36 17 44 18 40 8 28 9 25 21l-1 14z" fill={shade} />
        <path d="M15 35C15 22 19 15 24 7c5 8 9 15 9 28z" fill={main} />
        <path d="M24 7c5 8 9 15 9 28h-9z" fill={deep} opacity="0.35" />
        <path d="M11 33.5q13 4 26 0v6q-13 4.5-26 0z" fill="#f2c14e" />
        <circle cx="5" cy="19" r="3.5" fill="#f2c14e" />
        <circle cx="43" cy="19" r="3.5" fill="#f2c14e" />
        <circle cx="24" cy="6.5" r="3.5" fill="#f2c14e" />
      </g>
    </>
  ),
  cup: ({ main, shade, middle }) => (
    <>
      <path d="M34 25h2.5a6 6 0 010 12H32" fill="none" stroke={middle} strokeWidth="3.5" />
      <path d="M8 21h28v9c0 7-5 11-11 11h-6C13 41 8 37 8 30z" fill={main} />
      <path d="M29 21h7v9c0 7-5 11-11 11h-3c5-3 7-9 7-20z" fill={shade} opacity="0.6" />
      <ellipse cx="22" cy="21" rx="14" ry="3.6" fill="#5a2c17" />
      <path d="M7 44h30" fill="none" stroke={middle} strokeWidth="3" />
      <path className="pi-steam" d="M18 15c-3-3 3-5 0-10" fill="none" stroke={middle} />
      <path className="pi-steam pi-late" d="M27 15c-3-3 3-5 0-10" fill="none" stroke={middle} />
    </>
  ),
  leaf: ({ main, shade, deep }) => (
    <g className="pi-fall">
      <path d="M24 3C9 12 7 28 24 39z" fill={main} />
      <path d="M24 3c15 9 17 25 0 36z" fill={shade} />
      <path d="M24 13v32" fill="none" stroke={deep} />
      <path
        d="M24 22l-6-4M24 22l6-4M24 31l-7-5M24 31l7-5"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.5"
        strokeWidth="1.6"
      />
    </g>
  ),
  lighthouse: ({ main, deep }) => (
    <>
      <g className="pi-twinkle">
        <path d="M20 12L2 5v15z" fill="#ffd85c" opacity="0.6" />
        <path d="M28 12l18-7v15z" fill="#ffd85c" opacity="0.6" />
      </g>
      <path d="M18.5 18h11L33 42H15z" fill="#fbf3e6" />
      <path d="M18 22.5h12.2l.9 6H17zM16.2 34h15.6l.9 6H15.3z" fill={main} />
      <path d="M26 18h3.5L33 42h-7z" fill="#000" opacity="0.14" />
      <path d="M19 9h10v9H19z" fill="#ffe27a" />
      <path d="M17 9.5L24 3l7 6.5zM16 17h16v2.5H16zM11 41h26v4H11z" fill={deep} />
    </>
  ),
  hourglass: ({ main, middle, deep }) => (
    <g className="pi-turn">
      <path d="M13 7h22c0 10-8 12-8 17s8 7 8 17H13c0-10 8-12 8-17s-8-7-8-17z" fill="#d6ecf5" />
      <path d="M16.5 13h15c-2 5-6.5 7-7.5 10-1-3-5.5-5-7.5-10z" fill="#f0a93b" />
      <path d="M14 41c1-6 5-9 10-9s9 3 10 9z" fill="#f0a93b" />
      <path d="M24 22v11" fill="none" stroke="#f0a93b" strokeWidth="1.8" />
      <path d="M17 11c1 5 3 7 5 9" fill="none" stroke="#fff" strokeWidth="1.8" />
      <rect x="9" y="3" width="30" height="6" rx="3" fill={main} />
      <rect x="9" y="39" width="30" height="6" rx="3" fill={main} />
      <path d="M12 44h24M12 8h24" stroke={deep} strokeOpacity="0.45" strokeWidth="1.2" />
      <path d="M14 5.5h9M14 41.5h9" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.4" />
      <path d="M11.5 9v30M36.5 9v30" stroke={middle} strokeWidth="2.2" />
    </g>
  ),
  comet: ({ main, light, middle }) => (
    <g className="pi-fall">
      <path d="M3 4l27 16-10 11z" fill={middle} opacity="0.4" />
      <path d="M14 3l18 17-7 6z" fill={light} opacity="0.75" />
      <path d="M3 17l22 9-4 8z" fill={light} opacity="0.75" />
      <path
        d="M32 16.5l3.9 7.6 8.6 1.3-6.1 6.1 1.3 8.5L32 36.2 24.3 40l1.3-8.5-6.1-6.1 8.6-1.3z"
        fill={main}
        stroke={middle}
        strokeWidth="1.5"
      />
    </g>
  ),
  mask: ({ main, shade }) => (
    <g className="pi-rock">
      <path d="M7 8c11 4.5 23 4.5 34 0 3 21-4 35-17 35S4 29 7 8z" fill={main} />
      <path d="M24 11.4c6 0 11.5-1.1 17-3.4 3 21-4 35-17 35z" fill={shade} opacity="0.55" />
      <path d="M12 21q5-6 10 0-5 3-10 0zM26 21q5-6 10 0-5 3-10 0z" fill="#fff8ee" />
      <path d="M14 28q10 5 20 0-2 9-10 9t-10-9z" fill="#fff8ee" />
    </g>
  ),
  plane: ({ main, light, middle, deep }) => (
    <>
      <g className="pi-float">
        <path d="M45 4L4 21l14 6z" fill={light} />
        <path d="M45 4L18 27l2 14z" fill={deep} />
        <path d="M45 4L20 41l5-11z" fill={middle} />
        <path d="M45 4L24 29l12 9z" fill={main} />
      </g>
      <path className="pi-twinkle" d="M5 34h7M4 41h9" stroke={middle} strokeWidth="2.2" />
    </>
  ),
  key: ({ main, light, deep }) => (
    <>
      <g className="pi-ring">
        <path
          fillRule="evenodd"
          d="M22 3a11 11 0 013 21.6V28h6.5v5H25v4h8.5v5H25v2.5a2.5 2.5 0 01-5 0V24.6A11 11 0 0122 3zm0 6a5 5 0 100 10 5 5 0 000-10z"
          fill={main}
          stroke={deep}
          strokeOpacity="0.5"
          strokeWidth="1"
        />
      </g>
      <path className="pi-twinkle" d={spark(39, 12, 7)} fill={light} />
    </>
  ),
  sprout: ({ main, shade, deep }) => (
    <>
      <g className="pi-sway">
        <path d="M24 40V24" fill="none" stroke={deep} strokeWidth="3.2" />
        <path d="M24 30C9 31 4 22 4 11c13 0 20 7 20 19z" fill={main} />
        <path d="M24 25C23 11 31 4 44 4c0 13-7 21-20 21z" fill={shade} />
        <path
          d="M10 16c6 3 10 7 13 12M38 10c-6 3-10 7-13 13"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.5"
          strokeWidth="1.6"
        />
      </g>
      <path d="M8 44c2-6 8-8 16-8s14 2 16 8z" fill="#8a5a34" />
    </>
  ),
  umbrella: ({ main, shade, deep, middle }) => (
    <>
      <g className="pi-sway">
        <path d="M24 22v17a4.5 4.5 0 01-9 0" fill="none" stroke="#8a5a34" strokeWidth="3" />
        <path
          d="M3 25C4 13 13 6 24 6s20 7 21 19q-3.5-4-7-4t-7 4q-3.5-4-7-4t-7 4q-3.5-4-7-4t-7 4z"
          fill={main}
        />
        <path d="M24 6c5 4 7 11 7 19-2.3-2.7-4.7-4-7-4s-4.7 1.3-7 4c0-8 2-15 7-19z" fill={shade} />
        <path d="M24 6V3" stroke={deep} strokeWidth="3" />
      </g>
      <path className="pi-drip" d="M7 32v4M37 31v4M43 36v4" stroke={middle} strokeWidth="2.2" />
    </>
  ),
  rose: ({ main, shade, deep }) => (
    <g className="pi-sway">
      <path d="M24 30v15" fill="none" stroke="#3f7d33" strokeWidth="3" />
      <path
        d="M24 39C17 40 12 36 11 31c6-1 11 2 13 8zM24 36c6 0 10-3 11-8-6-.5-10 2-11 8z"
        fill="#5f9a3c"
      />
      <path
        d="M9 14c0 11 6 17 15 17s15-6 15-17c-4 0-6 1-8 3-2-6-5-9-7-12-2 3-5 6-7 12-2-2-4-3-8-3z"
        fill={main}
      />
      <path d="M16 17c2 6 6 9 8 9s6-3 8-9c-4 2-6 4-8 7-2-3-4-5-8-7z" fill={shade} />
      <path d="M24 12c-2 3-3 5-3 8 2 1 4 1 6 0 0-3-1-5-3-8z" fill={deep} />
    </g>
  ),
  raven: ({ main, shade, light }) => (
    <>
      <path d="M5 42h38" fill="none" stroke="#8a5a34" strokeWidth="3.2" />
      <g className="pi-rock">
        <path
          d="M30 6c6 0 9 4 9 9l7 4-7 2c0 11-7 18-16 18L6 44l8-12c0-9 4-13 9-16 1-6 3-10 7-10z"
          fill={main}
        />
        <path d="M22 22c-6 4-8 8-8 12l-6 9 15-6c6-3 8-9 7-16z" fill={shade} />
        <path d="M39 15l7 4-7 2z" fill="#f2b33d" />
        <circle cx="33" cy="13.5" r="2.4" fill="#fff" />
        <circle cx="33.6" cy="13.5" r="1.2" fill="#1f2238" />
      </g>
      <path className="pi-twinkle" d={spark(9, 12, 5.5)} fill={light} />
    </>
  ),
  butterfly: ({ main, shade, deep, light }) => (
    <g className="pi-float">
      <path d="M23 22C17 7 5 3 3 10s3 18 19 17zM25 22C31 7 43 3 45 10s-3 18-19 17z" fill={main} />
      <path d="M22 26c-11-1-17 6-13 13s12 3 14-9zM26 26c11-1 17 6 13 13s-12 3-14-9z" fill={shade} />
      <circle cx="11" cy="13" r="3.4" fill={light} />
      <circle cx="37" cy="13" r="3.4" fill={light} />
      <path d="M24 17v22" fill="none" stroke={deep} strokeWidth="3.6" />
      <path d="M23 17c-1-5-3-8-6-9M25 17c1-5 3-8 6-9" fill="none" stroke={deep} strokeWidth="1.6" />
    </g>
  ),
  lantern: ({ main, deep }) => (
    <>
      <circle cx="24" cy="25" r="19" fill="#ffd85c" opacity="0.22" />
      <g className="pi-sway">
        <path d="M24 2v7" fill="none" stroke="#8a5a34" strokeWidth="2" />
        <ellipse cx="24" cy="24" rx="16" ry="14" fill={main} />
        <ellipse
          className="pi-twinkle"
          cx="24"
          cy="24"
          rx="7"
          ry="11"
          fill="#ffd85c"
          opacity="0.75"
        />
        <path
          d="M17 12c-5 6-5 18 0 24M31 12c5 6 5 18 0 24M24 10v28"
          fill="none"
          stroke={deep}
          strokeWidth="1.4"
        />
        <path d="M17 8h14v4H17zM17 36h14v4H17z" fill={deep} />
        <path d="M21 40v5M24 40v7M27 40v5" fill="none" stroke="#f2b33d" strokeWidth="1.8" />
      </g>
    </>
  ),
  crystal: ({ main, shade, light, middle }) => (
    <>
      <path d="M12 6h24l9 13-21 25L3 19z" fill={main} />
      <path d="M3 19h42L24 44z" fill={shade} opacity="0.55" />
      <path
        d="M12 6l5 13 7-13 7 13 5-13M17 19l7 25 7-25"
        fill="none"
        stroke="#fff"
        strokeOpacity="0.65"
        strokeWidth="1.6"
      />
      <path className="pi-twinkle" d={spark(41, 7, 6)} fill={light} />
      <path className="pi-twinkle pi-late" d={spark(6, 37, 4.5)} fill={middle} />
    </>
  ),
  phoenix: ({ main, shade, deep }) => (
    <g className="pi-flicker">
      <path
        d="M22 24C12 22 4 15 3 4c5 6 9 7 13 8-4-1-7-3-9-5 1 9 8 13 17 13zM26 24c10-2 18-9 19-20-5 6-9 7-13 8 4-1 7-3 9-5-1 9-8 13-17 13z"
        fill={main}
      />
      <path d="M24 12c5 3 6 8 4 13l-2 7h-4l-2-7c-2-5-1-10 4-13z" fill={shade} />
      <path
        d="M22 30c-1 6-5 9-10 10 6 2 9 1 11-2-1 3 0 6 1 8 1-2 2-5 1-8 2 3 5 4 11 2-5-1-9-4-10-10z"
        fill={main}
      />
      <circle cx="24" cy="17" r="1.6" fill="#fff" />
      <path d="M24 12c0-4 2-6 5-7-1 2-1 4-2 5" fill="none" stroke={deep} strokeWidth="1.8" />
    </g>
  ),
  thumb: ({ main, shade }) => (
    <g className="pi-nod">
      <path
        d="M16 21l7-15.5c.5-1.2 1.7-1.7 3-1.3 3.2 1 4.7 3.8 4 7.3L28.7 18H39c3.2 0 5.3 2.7 4.6 5.8l-3 14c-.6 2.7-2.7 4.2-5.4 4.2H22c-2.5 0-4.3-.7-6-2z"
        fill={main}
      />
      <rect x="4" y="20" width="11" height="23" rx="3" fill={shade} />
    </g>
  ),
  heart: () => (
    <g className="pi-beat">
      <path d={HEART} fill="var(--like)" />
    </g>
  ),
  laugh: ({ main }) => (
    <g className="pi-giggle">
      {face(main)}
      {merry}
      {grin}
    </g>
  ),
  wow: ({ main }) => (
    <>
      {face(main)}
      <path d="M12 13.5q3-3 6-2M30 11.5q3-1 6 2" fill="none" stroke={INK} strokeWidth="2.2" />
      <ellipse cx="16.5" cy="20.5" rx="2.8" ry="3.7" fill={INK} />
      <ellipse cx="31.5" cy="20.5" rx="2.8" ry="3.7" fill={INK} />
      <ellipse className="pi-rock" cx="24" cy="33" rx="5" ry="6.5" fill="#7a2a1c" />
    </>
  ),
  support: ({ main }) => (
    <>
      <g className="pi-beat">
        <path
          d="M25 25C17 20 13 16 13 11c0-3.7 2.7-6 6-6 2.5 0 4.7 1.3 6 3.5C26.3 6.3 28.5 5 31 5c3.3 0 6 2.3 6 6 0 5-4 9-12 14z"
          fill={main}
        />
      </g>
      <path
        d="M11 31c4-3.5 9-3.5 12.5-.5H30c4 0 4 5.5 0 5.5h-4.5 7L40 30.5c3-2 6 1.2 3.7 4L36 42c-1.5 1.4-3 2-5 2H11z"
        fill="#f3b98b"
      />
      <path d="M22.5 36H30q2.5-.2 3-2" fill="none" stroke="#c27a48" strokeWidth="1.8" />
      <rect x="3" y="29" width="9" height="16" rx="2.5" fill="#4a86e0" />
    </>
  ),
  fire: ({ main }) => (
    <g className="pi-flicker">
      <path
        d="M25 3c1 7 6 10 9.5 15 1-1.5 1.5-3 1.5-5 4 4.5 6 9 6 14.5C42 38 34 45 24 45S6 38 6 28c0-7 4-11 7-15 .5 3 1.5 5 3.5 6.5C16.5 12 20 7 25 3z"
        fill={main}
      />
      <path
        d="M25 21c1 5 7 7 7 13.5 0 5-3.5 8-8 8s-8-3-8-7.5c0-3 1.5-5 3-7 .8 1.5 1.7 2.3 3 2.8C21.5 27 22.5 24 25 21z"
        fill="#ffe07a"
      />
    </g>
  ),
  crown: ({ main, shade }) => (
    <g className="pi-crown">
      <path d="M8 37L4 14l11 8.5L24 8l9 14.5L44 14l-4 23z" fill={main} />
      <path d="M24 8l9 14.5L44 14l-4 23H24z" fill={shade} opacity="0.4" />
      <rect x="7" y="35" width="34" height="7.5" rx="2.5" fill={main} />
      <circle cx="4.5" cy="13" r="3" fill={main} />
      <circle cx="24" cy="7" r="3.5" fill={main} />
      <circle cx="43.5" cy="13" r="3" fill={main} />
      <path d="M24 24l4 5-4 5-4-5z" fill="#d63c5e" />
      <circle cx="14" cy="38.7" r="1.8" fill="#3f9be8" />
      <circle cx="34" cy="38.7" r="1.8" fill="#3f9be8" />
    </g>
  ),
  sparkle: ({ main, middle }) => (
    <>
      <path d={spark(20, 25, 17)} fill={main} />
      <path className="pi-twinkle" d={spark(38, 11, 8.5)} fill={middle} />
      <path className="pi-twinkle pi-late" d={spark(39, 38, 6)} fill={middle} />
    </>
  ),
  rofl: ({ main }) => (
    <g className="pi-roll">
      <g transform="rotate(-24)">
        {face(main)}
        {merry}
        {grin}
      </g>
      <path d="M9 27c-4 3-6 5.5-6 8a4 4 0 008 0c0-2.5-.5-5-2-8z" fill="#56b4f5" />
      <path d="M41 14c3.5 2 5.5 4 5.5 6.5a3.7 3.7 0 01-7.4 0c0-2.2.6-4.3 1.9-6.5z" fill="#56b4f5" />
    </g>
  ),
  melt: ({ main }) => (
    <>
      {face(main)}
      {merry}
      <circle cx="11.5" cy="28" r="3.7" fill="#f58a70" opacity="0.7" />
      <circle cx="36.5" cy="28" r="3.7" fill="#f58a70" opacity="0.7" />
      <path d="M16.5 30q7.5 7.5 15 0" fill="none" stroke={INK} strokeWidth="2.8" />
      <g className="pi-beat" fill="#e8435f">
        <path d="M39 15c-5-3.3-6.5-5.5-6.5-8 0-3.8 4.8-4.5 6.5-1.2C40.7 2.5 45.5 3.2 45.5 7c0 2.5-1.5 4.7-6.5 8z" />
        <path d="M8 45c-4-2.7-5.5-4.5-5.5-6.7 0-3.2 4-3.8 5.5-1 1.5-2.8 5.5-2.2 5.5 1C13.5 40.5 12 42.3 8 45z" />
      </g>
    </>
  ),
  quill: ({ main, shade }) => (
    <>
      <path className="pi-write" d="M6 44c7-4 11 3 18 0s10-1 17-1" fill="none" stroke="#343d73" />
      <path d="M27 17l9 9-7 10-16 5 5-16z" fill="#f2c14e" />
      <path d="M36 26l-7 10-16 5L23.5 30.5z" fill="#b97a14" />
      <path d="M13 41l9.5-9.5" fill="none" stroke="#5a3210" strokeWidth="1.8" />
      <circle cx="23.5" cy="30.5" r="2.2" fill="#5a3210" />
      <path d="M26 16l9-11c2.5-3 11 5.5 8 8L37 27z" fill={main} />
      <path d="M31.5 21.5L44 7.5c1.2 2 1.1 4-1 5.5L37 27z" fill={shade} />
    </>
  ),
  book: ({ main, shade }) => (
    <>
      <path d="M3 11c8-2.5 15-1.5 21 3v29c-6-4-13-5-21-3z" fill={main} />
      <path d="M45 11c-8-2.5-15-1.5-21 3v29c6-4 13-5 21-3z" fill={shade} />
      <path d="M6.5 8c7-2 13-1 17.5 4v27c-5-4-11-5-17.5-3.5z" fill="#fffaf0" />
      <path className="pi-page" d="M41.5 8c-7-2-13-1-17.5 4v27c5-4 11-5 17.5-3.5z" fill="#ecdfc6" />
      <path
        d="M11 15q5-.5 9 2M11 21q5-.5 9 2M11 27q5-.5 9 2M37 15q-5-.5-9 2M37 21q-5-.5-9 2M37 27q-5-.5-9 2"
        fill="none"
        stroke="#a08a66"
        strokeWidth="1.7"
      />
    </>
  ),
};

/**
 * A reaction as a small flat thing in solid colour, like the heart beside it. It moves only while
 * `animate` is set, and under the pointer.
 */
export function PoeticIcon({
  kind,
  size = 22,
  animate = false,
}: {
  kind: IconKind;
  size?: number;
  animate?: boolean;
}) {
  const [light, middle, deep] = SHADES[kind];
  return (
    <svg
      className={['poetic-icon', animate && 'poetic-animate'].filter(Boolean).join(' ')}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ART[kind]({ main: middle, shade: deep, light, middle, deep })}
    </svg>
  );
}
