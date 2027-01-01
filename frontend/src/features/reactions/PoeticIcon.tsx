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
  | 'hug'
  | 'clap'
  | 'kiss'
  | 'cry'
  | 'think'
  | 'party'
  | 'shy'
  | 'sleepy'
  | 'sun'
  | 'rainbow'
  | 'ghost'
  | 'balloon'
  | 'cookie'
  | 'writing'
  | 'eye'
  | 'manicure'
  | 'lipbite'
  | 'pepper'
  | 'wilted'
  | 'blackheart'
  | 'wine'
  | 'skull'
  | 'heartbreak'
  // Sold for Sparks.
  | 'rose'
  | 'raven'
  | 'butterfly'
  | 'lantern'
  | 'crystal'
  | 'phoenix'
  | 'cat'
  | 'owl'
  | 'snowman'
  | 'bear'
  | 'fireworks'
  | 'dragon'
  | 'rocket'
  | 'fox'
  | 'whale'
  | 'jellyfish'
  | 'volcano';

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

export type IconKind = PoeticKind | EverydayKind;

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
  hug: FACE,
  clap: ['#ffd9b0', '#f3b27c', '#c27a48'],
  kiss: FACE,
  cry: FACE,
  think: FACE,
  party: ['#ffb3d1', '#e8578f', '#9c2a5c'],
  shy: FACE,
  sleepy: FACE,
  cat: ['#ffd29a', '#f29a45', '#a85a16'],
  owl: ['#d9b78f', '#9a6b43', '#5c3b20'],
  snowman: ['#ffffff', '#e4f1fb', '#8fb3d1'],
  bear: ['#dcae7c', '#b0743f', '#734520'],
  fireworks: ['#ffe27a', '#ff6f91', '#6a4bd6'],
  dragon: ['#b6ec9a', '#3fae6a', '#14694a'],
  sun: ['#ffe27a', '#fbbd35', '#d9801c'],
  rainbow: ['#ffd65c', '#ff6f91', '#3f9be8'],
  ghost: ['#ffffff', '#e9e6fb', '#8d84c4'],
  balloon: ['#ff9aa8', '#e8435f', '#a31739'],
  cookie: ['#f3cf8e', '#d99f55', '#8a5424'],
  writing: ['#ffe2c4', '#f6c297', '#a9653f'],
  eye: ['#9fe0ff', '#3f8fd0', '#1d4d80'],
  manicure: ['#ffd9ae', '#f3b07c', '#bd7442'],
  lipbite: ['#ff8ca6', '#e9486e', '#b92a52'],
  pepper: ['#ff7a5c', '#d92b1f', '#8c1208'],
  wilted: ['#a8395a', '#6d1233', '#3b0619'],
  blackheart: ['#6a6478', '#25212e', '#0d0b12'],
  wine: ['#d9486a', '#8c1238', '#4d0620'],
  skull: ['#ffffff', '#ecebf3', '#6d6885'],
  heartbreak: ['#ff8a9a', '#e0334f', '#8f0f28'],
  rocket: ['#f4f7ff', '#c9d6f2', '#4a5aa8'],
  fox: ['#ffc07a', '#ec7a2c', '#a6470f'],
  whale: ['#a9dcf2', '#3f8fd0', '#1f5486'],
  jellyfish: ['#f3c4f0', '#c97ad6', '#7d3d93'],
  volcano: ['#b98a72', '#7d5544', '#4c2f25'],
  thumb: ['#ffeaa6', '#fbbd35', '#c9780c'],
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
    <path d="M41.3 14A20 20 0 0114 41.3 22 22 0 0041.3 14z" fill="#e8901a" opacity="0.55" />
    <ellipse cx="15" cy="11.5" rx="6" ry="3.2" fill="#fff" opacity="0.6" transform="rotate(-32)" />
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

/** An open hand, fingers up: an outline first, then the skin over it. */
const FINGERS = 'M18.500 27V13M23 27V9.500M27.500 27V10.500M31.500 29V16M19 35l-8-8';
const hand = (skin: string, edge: string) => (
  <>
    <path d={FINGERS} fill="none" stroke={edge} strokeWidth="6.6" />
    <rect
      x="15.500"
      y="22"
      width="18.500"
      height="20"
      rx="8"
      fill={skin}
      stroke={edge}
      strokeWidth="1.4"
    />
    <path d={FINGERS} fill="none" stroke={skin} strokeWidth="4.4" />
    <path d="M20.700 14v11M25.200 12v13M29.500 17v9" fill="none" stroke={edge} strokeWidth="0.9" />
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
        <path d="M22.500 36c-6 0-9-3-10-7 5 0 9 2 10 7z" fill="#5f9a3c" />
        <circle cx="23" cy="11" r="1.3" fill="#fff3c4" />
        <circle cx="29" cy="15" r="1.3" fill="#fff3c4" />
        <circle cx="29" cy="22" r="1.3" fill="#fff3c4" />
        <circle cx="23" cy="25" r="1.3" fill="#fff3c4" />
        <circle cx="17" cy="22" r="1.3" fill="#fff3c4" />
        <circle cx="17" cy="15" r="1.3" fill="#fff3c4" />
        <circle cx="44" cy="17" r="1.3" fill="#e9b949" />
        <circle cx="35" cy="3" r="1.1" fill="#e9b949" />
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
      <path d="M16 28c2 1 3.500 1.500 5 1.700v5.300a2.500 2.500 0 01-5 0z" fill="#fffaf0" />
      <path d="M28 29.500v8a2 2 0 004 0v-10q-2 1.500-4 2z" fill="#fffaf0" opacity="0.8" />
      <path d="M10 42h28l-2.500 4h-23z" fill="#c2560c" />
      <ellipse cx="20.5" cy="14" rx="1.5" ry="4" fill="#fff" opacity="0.7" transform="rotate(28)" />
    </>
  ),
  moon: ({ main, light }) => (
    <>
      <g className="pi-rock">
        <path d="M27 5a19.5 19.5 0 1016 29A17 17 0 0127 5z" fill={main} />
        <circle cx="14" cy="29" r="3" fill="#6a5ccc" opacity="0.6" />
        <circle cx="21" cy="39" r="2" fill="#6a5ccc" opacity="0.6" />
        <circle cx="14" cy="17" r="1.6" fill="#6a5ccc" opacity="0.6" />
        <circle cx="6" cy="6" r="1.2" fill="#c9c2ff" />
        <circle cx="43" cy="29" r="1" fill="#c9c2ff" />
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
      <ellipse cx="19" cy="21" rx="2" ry="4.5" fill="#fff" opacity="0.65" transform="rotate(24)" />
      <path
        d="M34 22a10 10 0 01-12 9.800c5-1 8-6 7-14 3 1 5 2 5 4.200z"
        fill="#1b5fae"
        opacity="0.45"
      />
      <circle cx="9" cy="30" r="1.8" fill="#3f9be8" />
      <circle cx="40" cy="27" r="2.3" fill="#3f9be8" />
      <circle cx="38" cy="18" r="1.2" fill="#a5dbff" />
    </>
  ),
  feather: ({ main, shade, deep }) => (
    <>
      <g className="pi-sway">
        <path d="M43 4C27 4 13 14 12 34c5-7 9-10 14-14z" fill={main} />
        <path d="M43 4c1 17-9 31-31 30 4-6 9-10 14-14z" fill={shade} />
        <path d="M33 24l-6-.5M27 29.5l-5.5-1" fill="none" stroke="#fff" strokeOpacity="0.45" />
        <path d="M7 41C13 30 22 20 36 10" fill="none" stroke="#fff3d6" strokeWidth="2" />
        <path
          d="M38 8l-7 1M34 13l-10 1M29 18l-10 3M23 25l-8 5M37 12l1 8M31 18v11M25 24l-1 8"
          fill="none"
          stroke="#fff"
          strokeWidth="1.1"
          opacity="0.5"
        />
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
        <circle cx="4" cy="18" r="1.1" fill="#fff" />
        <circle cx="23" cy="5.5" r="1.1" fill="#fff" />
        <circle cx="42" cy="18" r="1.1" fill="#fff" />
        <path d="M16 34.500l2.500 3-2.500 3-2.500-3z" fill="#94244f" />
        <path d="M24 34.500l2.500 3-2.500 3-2.500-3z" fill="#94244f" />
        <path d="M32 34.500l2.500 3-2.500 3-2.500-3z" fill="#94244f" />
        <circle cx="24" cy="22" r="2.2" fill="#f2c14e" />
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
      <path
        d="M8.500 33q14 6 27 0-.500 2.500-2 4.500-11 4.500-23.500 0-1.200-2-1.500-4.500z"
        fill="#f6e7cd"
      />
      <path
        d="M22 22.800c-4-1.600-5-3.200-3-3.800 1.300-.3 2.400.3 3 1 .6-.7 1.700-1.300 3-1 2 .6 1 2.200-3 3.800z"
        fill="#f3c79a"
      />
      <ellipse cx="22" cy="45.5" rx="19" ry="2" fill="#dc6a3c" />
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
      <circle cx="17" cy="18" r="1.6" fill="#97401a" opacity="0.6" />
      <circle cx="31" cy="27" r="2" fill="#ffbd7a" opacity="0.7" />
      <circle cx="18" cy="27" r="1" fill="#ffbd7a" />
      <path d="M24 13l-4-3M24 13l4-3" fill="none" stroke="#fff" strokeWidth="1.3" opacity="0.5" />
      <path d="M24 45c0 1 1 2 3 2" fill="none" stroke="#97401a" strokeWidth="2" />
    </g>
  ),
  lighthouse: ({ main, deep }) => (
    <>
      <g className="pi-twinkle">
        <path d="M20 12L2 5v15z" fill="#ffd85c" opacity="0.6" />
        <path d="M28 12l18-7v15z" fill="#ffd85c" opacity="0.6" />
        <path d="M21.500 42v-6a2.500 2.500 0 015 0v6z" fill="#235f85" />
        <circle cx="24" cy="29.5" r="1.8" fill="#235f85" />
        <circle cx="24" cy="13.5" r="2.4" fill="#fff" />
        <path
          d="M3 46q4-3 8 0t8 0M29 46q4-3 8 0t8 0"
          fill="none"
          stroke="#4595c0"
          strokeWidth="2"
        />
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
      <circle cx="24" cy="27" r="0.9" fill="#c97f1c" />
      <circle cx="24" cy="31" r="0.9" fill="#c97f1c" />
      <path d="M24 32c4 1 8 4 10 9h-6c-.500-4-2-7-4-9z" fill="#d68a1f" />
      <circle cx="15.5" cy="6" r="1.4" fill="#fff2d0" />
      <circle cx="32.5" cy="6" r="1.4" fill="#fff2d0" />
      <circle cx="15.5" cy="42" r="1.4" fill="#fff2d0" />
      <circle cx="32.5" cy="42" r="1.4" fill="#fff2d0" />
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
      <path
        d="M32 21l2.200 5 5.300.8-3.800 3.800.9 5.300-4.600-2.600z"
        fill="#fff"
        opacity="0.45"
      />
      <circle cx="32" cy="29" r="3" fill="#fff3c4" />
      <circle cx="40" cy="8" r="1.8" fill="#dcbcff" />
      <circle cx="9" cy="31" r="1.3" fill="#dcbcff" />
      <circle cx="45" cy="15" r="1" fill="#dcbcff" />
    </g>
  ),
  mask: ({ main, shade }) => (
    <g className="pi-rock">
      <path d="M7 8c11 4.5 23 4.5 34 0 3 21-4 35-17 35S4 29 7 8z" fill={main} />
      <path d="M24 11.4c6 0 11.5-1.1 17-3.4 3 21-4 35-17 35z" fill={shade} opacity="0.55" />
      <path d="M12 21q5-6 10 0-5 3-10 0zM26 21q5-6 10 0-5 3-10 0z" fill="#fff8ee" />
      <path d="M14 28q10 5 20 0-2 9-10 9t-10-9z" fill="#fff8ee" />
      <path
        d="M13 15q4-2.500 8-.500M27 14.500q4-2 8 .500"
        fill="none"
        stroke="#fff8ee"
        strokeWidth="1.8"
        opacity="0.7"
      />
      <circle cx="12" cy="27" r="2.6" fill="#f58abc" opacity="0.7" />
      <circle cx="36" cy="27" r="2.6" fill="#f58abc" opacity="0.7" />
      <path
        d="M7 10C2 12 1 18 4 22M41 10c5 2 6 8 3 12"
        fill="none"
        stroke="#db4a80"
        strokeWidth="2"
      />
    </g>
  ),
  plane: ({ main, light, middle, deep }) => (
    <>
      <g className="pi-float">
        <path d="M45 4L4 21l14 6z" fill={light} />
        <path d="M45 4L18 27l2 14z" fill={deep} />
        <path d="M45 4L20 41l5-11z" fill={middle} />
        <path d="M45 4L24 29l12 9z" fill={main} />
        <path d="M45 4L24 29" fill="none" stroke="#fff" strokeWidth="1.2" opacity="0.8" />
        <path d="M45 4L10 21l5 2z" fill="#fff" opacity="0.6" />
        <path d="M10 33h9M12 46h6" fill="none" stroke="#bcd9ff" strokeWidth="2" />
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
        <circle cx="22" cy="14" r="2" fill="#fff6c8" />
        <path d="M14.500 20c-5 1-8 4-8 9l4-2 2.500 4c2-3 3-7 1.500-11z" fill="#d6456a" />
        <path d="M22.500 27v15" fill="none" stroke="#fff2b8" strokeWidth="1.3" opacity="0.8" />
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
        <path
          d="M37 14c2 3 3.500 4.500 3.500 6a3.500 3.500 0 01-7 0c0-1.500 1.500-3 3.500-6z"
          fill="#bfe8ff"
        />
        <circle cx="36" cy="19.5" r="0.9" fill="#fff" />
        <circle cx="17" cy="42" r="1.3" fill="#5f3a1e" />
        <circle cx="28" cy="40.5" r="1.6" fill="#5f3a1e" />
        <circle cx="34" cy="43" r="1" fill="#5f3a1e" />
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
        <path
          d="M24 6c-9 3-13 10-14 19M24 6c9 3 13 10 14 19"
          fill="none"
          stroke="#fff"
          strokeWidth="1.2"
          opacity="0.55"
        />
        <path d="M45 25q-3.500-4-7-4 0-9-9-14 14 3 16 18z" fill="#1b666c" opacity="0.5" />
        <circle cx="24" cy="3" r="1.8" fill="#f2c14e" />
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
      <path
        d="M24 31c-7 0-12-6-12-13M24 31c7 0 12-6 12-13"
        fill="none"
        stroke="#ff8fa4"
        strokeWidth="1.6"
      />
      <path d="M21 20c0-3 5-4 6-1s-2 5-5 3" fill="none" stroke="#ff8fa4" strokeWidth="1.5" />
      <path d="M24 38l4-2-3 5z" fill="#2f6327" />
      <path
        d="M15 33c3 1 5 3 7 5M33 31c-3 1-6 3-8 5"
        fill="none"
        stroke="#3f7d33"
        strokeWidth="1.1"
      />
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
        <path
          d="M18 30l-9 10M23 31l-10 9M27 29l-8 9"
          fill="none"
          stroke="#8e93b8"
          strokeWidth="1.4"
        />
        <path d="M19 40v3M27 39v4" fill="none" stroke="#f2b33d" strokeWidth="2" />
        <circle cx="29" cy="8" r="2" fill="#8e93b8" opacity="0.6" />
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
      <circle cx="9" cy="9" r="1.4" fill="#fff" />
      <circle cx="39" cy="9" r="1.4" fill="#fff" />
      <circle cx="16" cy="17" r="2.2" fill="#ffd65c" />
      <circle cx="32" cy="17" r="2.2" fill="#ffd65c" />
      <circle cx="14" cy="36" r="2.4" fill="#ff9fc0" />
      <circle cx="34" cy="36" r="2.4" fill="#ff9fc0" />
      <path
        d="M22 20L8 12M26 20l14-8M22 29L13 37M26 29l9 8"
        fill="none"
        stroke="#fff"
        strokeWidth="0.9"
        opacity="0.55"
      />
      <circle cx="17" cy="8" r="1.3" fill="#4b3fb5" />
      <circle cx="31" cy="8" r="1.3" fill="#4b3fb5" />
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
        <path d="M36 15c5 8 2 18-6 22 3-6 4-16 6-22z" fill="#981c16" opacity="0.6" />
        <ellipse cx="17" cy="18" rx="2.5" ry="5" fill="#fff" opacity="0.4" transform="rotate(35)" />
        <circle cx="24" cy="24" r="3" fill="#fff3c4" />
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
      <path d="M17 19l7-13 7 13z" fill="#e2fbff" />
      <path d="M3 19l9-13 5 13z" fill="#bfeeff" />
      <path d="M17 19h14l-7 25z" fill="#a8e4f8" />
      <path d="M31 19h14L24 44z" fill="#3b78c4" opacity="0.55" />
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
      <path d="M24 18c2.500 2 3 5 1.500 8l-1.500 6-1.500-6c-1.500-3-1-6 1.500-8z" fill="#ffd66b" />
      <path
        d="M6 10c5 6 10 8 16 9M42 10c-5 6-10 8-16 9"
        fill="none"
        stroke="#ffd66b"
        strokeWidth="1.4"
      />
      <path d="M24 36c2 4 3 6 0 10-3-4-2-6 0-10z" fill="#ffd66b" />
    </g>
  ),
  hug: ({ main }) => (
    <>
      {face(main)}
      {merry}
      <path d="M17 29q7 6 14 0" fill="none" stroke={INK} strokeWidth="2.8" />
      <circle cx="11" cy="27" r="3" fill="#f5776a" opacity="0.55" />
      <circle cx="37" cy="27" r="3" fill="#f5776a" opacity="0.55" />
      <path
        className="pi-arm-left"
        d="M2 30c0-3 4-3 5 0l1 4 2-3c2-2 5 0 3.500 2.500l2-1c3-1 4 2 2 4l-5 6c-4 4-11 2-11-5z"
        fill="#ffb24a"
        stroke="#c97a14"
        strokeWidth="1.4"
      />
      <path
        className="pi-arm-right"
        d="M46 30c0-3-4-3-5 0l-1 4-2-3c-2-2-5 0-3.500 2.500l-2-1c-3-1-4 2-2 4l5 6c4 4 11 2 11-5z"
        fill="#ffb24a"
        stroke="#c97a14"
        strokeWidth="1.4"
      />
    </>
  ),
  clap: ({ main, deep, light }) => (
    <>
      <g transform="rotate(-34)">
        <g className="pi-clap-left">
          <g transform="translate(-4 -1)">{hand(light, deep)}</g>
        </g>
        <g className="pi-clap-right">
          <g transform="translate(3 3)">{hand(main, deep)}</g>
        </g>
      </g>
      <path
        className="pi-pop"
        d="M27 2v7M39 6l-4 6M46 17l-7 3M15 2l3 7"
        fill="none"
        stroke="#f2a93b"
        strokeWidth="3.2"
      />
    </>
  ),
  kiss: ({ main }) => (
    <>
      {face(main)}
      <path d="M12 20q4-4 8 0" fill="none" stroke={INK} strokeWidth="2.8" />
      <ellipse cx="31" cy="19.5" rx="2.6" ry="3.4" fill={INK} />
      <path
        className="pi-pucker"
        d="M22 29q6 1 1 4 5 3-1 5"
        fill="none"
        stroke="#a3302a"
        strokeWidth="3"
      />
      <circle cx="11" cy="27" r="3" fill="#f5776a" opacity="0.55" />
      <path
        className="pi-send"
        d="M37 40c-6-4-8-6.500-8-9.500 0-4.500 6-5.500 8-1.500 2-4 8-3 8 1.500 0 3-2 5.500-8 9.500z"
        fill="#e8435f"
      />
    </>
  ),
  cry: ({ main }) => (
    <>
      {face(main)}
      <path d="M11 18l9 3M37 18l-9 3" fill="none" stroke={INK} strokeWidth="2.4" />
      <circle cx="16" cy="25" r="2.8" fill={INK} />
      <circle cx="32" cy="25" r="2.8" fill={INK} />
      <path d="M17 38q7-8 14 0" fill="none" stroke={INK} strokeWidth="2.8" />
      <path className="pi-tear" d="M12 28c3 4 4 6 4 8a4 4 0 01-8 0c0-2 1-4 4-8z" fill="#56b4f5" />
      <path
        className="pi-tear pi-late"
        d="M36 28c3 4 4 6 4 8a4 4 0 01-8 0c0-2 1-4 4-8z"
        fill="#56b4f5"
      />
    </>
  ),
  think: ({ main }) => (
    <>
      {face(main)}
      <path className="pi-brow" d="M27 12q5-4 10-1" fill="none" stroke={INK} strokeWidth="2.6" />
      <path d="M11 15h9" fill="none" stroke={INK} strokeWidth="2.6" />
      <circle cx="17" cy="21" r="2.8" fill={INK} />
      <circle cx="32" cy="20" r="2.8" fill={INK} />
      <path d="M19 31q7-2 13-4" fill="none" stroke={INK} strokeWidth="2.8" />
      <path
        className="pi-tap"
        d="M8 47c-3-6 0-10 6-10h3l9-2c4-1 5 4 1 5l-7 3c0 3-2 5-6 5z"
        fill="#ffb24a"
        stroke="#c97a14"
        strokeWidth="1.4"
      />
    </>
  ),
  party: ({ main, deep, light }) => (
    <>
      <g className="pi-toot">
        <path d="M5 45L17 17l15 15z" fill={main} />
        <path d="M11 31l8 8M15 22l12 13" fill="none" stroke={light} strokeWidth="3" />
        <path d="M17 17q12 2 15 15" fill="none" stroke={deep} strokeWidth="3" />
      </g>
      <g className="pi-confetti">
        <path d="M25 17q-2-7 3-12M32 24q6-5 13-3" fill="none" stroke="#6a4bd6" />
        <circle cx="38" cy="9" r="3" fill="#f2bd3a" />
        <circle cx="18" cy="6" r="2.4" fill="#36a0a4" />
        <circle cx="44" cy="34" r="2.4" fill="#e8435f" />
        <path d="M32 13l4 3-4 3zM40 27l5-2v5z" fill="#3f9be8" />
      </g>
    </>
  ),
  shy: ({ main }) => (
    <>
      {face(main)}
      <circle cx="16" cy="20" r="3" fill={INK} />
      <circle cx="32" cy="20" r="3" fill={INK} />
      <circle cx="17" cy="19" r="1" fill="#fff" />
      <circle cx="33" cy="19" r="1" fill="#fff" />
      <path d="M20 33q4 3 8 0" fill="none" stroke={INK} strokeWidth="2.6" />
      <g className="pi-blush" fill="#f0525f">
        <ellipse cx="11" cy="28" rx="5.5" ry="3.8" />
        <ellipse cx="37" cy="28" rx="5.5" ry="3.8" />
      </g>
    </>
  ),
  sleepy: ({ main }) => (
    <>
      <g className="pi-doze">
        {face(main)}
        <path d="M11 22q5 3 10 0M27 22q5 3 10 0" fill="none" stroke={INK} strokeWidth="2.8" />
        <ellipse cx="24" cy="33" rx="3.500" ry="4.500" fill="#7a2a1c" />
      </g>
      <path
        className="pi-zzz"
        d="M31 10h7l-7 7h7"
        fill="none"
        stroke="#4d6fd0"
        strokeWidth="2.600"
      />
      <path
        className="pi-zzz pi-late"
        d="M40 1h5l-5 5h5"
        fill="none"
        stroke="#4d6fd0"
        strokeWidth="2"
      />
    </>
  ),
  cat: ({ main, deep, light }) => (
    <>
      <path
        className="pi-tail"
        d="M36 43c10 0 12-9 7-14"
        fill="none"
        stroke={main}
        strokeWidth="5"
      />
      <path d="M7 24L6 4l12 8q6-2 12 0l12-8-1 20c3 13-5 21-17 21S4 37 7 24z" fill={main} />
      <path d="M9 9l1 9 6-5zM39 9l-1 9-6-5z" fill="#ffb3bd" />
      <path d="M20 12l1 6M24 11v8M28 12l-1 6" fill="none" stroke={deep} />
      <ellipse cx="24" cy="36" rx="10" ry="7" fill={light} />
      <g className="pi-blink">
        <ellipse cx="16.500" cy="26" rx="3" ry="4" fill="#3b2410" />
        <ellipse cx="31.500" cy="26" rx="3" ry="4" fill="#3b2410" />
        <circle cx="17.500" cy="24.500" r="1.200" fill="#fff" />
        <circle cx="32.500" cy="24.500" r="1.200" fill="#fff" />
      </g>
      <path d="M21.500 32h5L24 35z" fill="#d6456a" />
      <path
        d="M24 35q-1 4-5 3M24 35q1 4 5 3M3 31l10 2M3 38l10-2M45 31l-10 2M45 38l-10-2"
        fill="none"
        stroke={deep}
        strokeWidth="1.300"
      />
    </>
  ),
  owl: ({ main, deep, light }) => (
    <>
      <path d="M9 25c0-9 30-9 30 0v8c0 16-30 16-30 0z" fill={main} />
      <path d="M9 27c-5 5-4 12 2 14zM39 27c5 5 4 12-2 14z" fill={deep} />
      <path d="M17 35q3.500 3 7 0t7 0M19 40q2.500 2.500 5 0t5 0" fill="none" stroke={light} />
      <path d="M19 45v2M29 45v2" fill="none" stroke="#f2b33d" strokeWidth="3" />
      <g className="pi-peek">
        <path d="M8 3l9 5q7-3 14 0l9-5-2 12c4 9-3 16-14 16S6 24 10 15z" fill={main} />
        <circle cx="16.500" cy="18" r="7.500" fill="#fff3d6" />
        <circle cx="31.500" cy="18" r="7.500" fill="#fff3d6" />
        <g className="pi-blink">
          <circle cx="17" cy="18" r="4" fill="#2b1a0c" />
          <circle cx="31" cy="18" r="4" fill="#2b1a0c" />
          <circle cx="18.500" cy="16.500" r="1.300" fill="#fff" />
          <circle cx="32.500" cy="16.500" r="1.300" fill="#fff" />
        </g>
        <path d="M21 23h6l-3 6z" fill="#f2b33d" />
      </g>
    </>
  ),
  snowman: ({ main, deep }) => (
    <>
      <g className="pi-wobble">
        <circle cx="24" cy="35" r="12" fill={main} stroke={deep} strokeWidth="1.600" />
        <circle cx="24" cy="18" r="9" fill={main} stroke={deep} strokeWidth="1.600" />
        <path d="M15 24q9 5 18 0l1 4q-10 5-20 0z" fill="#d6384f" />
        <path d="M30 27l4 11-5 1-3-10z" fill="#d6384f" />
        <path d="M17 11h14V3H17zM13 11h22" fill="#343d73" stroke="#343d73" strokeWidth="3" />
        <circle cx="20.500" cy="17" r="1.500" fill="#222" />
        <circle cx="27.500" cy="17" r="1.500" fill="#222" />
        <path d="M24 19l10 2.500-10 1.500z" fill="#f08a2c" />
        <circle cx="23" cy="34" r="1.600" fill="#222" />
        <circle cx="23" cy="40" r="1.600" fill="#222" />
        <path d="M12 32L3 25M36 32l9-7M6 28l-4 1M42 28l4 1" fill="none" stroke="#8a5a34" />
      </g>
      <g className="pi-snow" fill="#8fc4ee">
        <circle cx="6" cy="9" r="2" />
        <circle cx="42" cy="6" r="1.700" />
        <circle cx="39" cy="16" r="1.400" />
        <circle cx="9" cy="18" r="1.200" />
      </g>
    </>
  ),
  bear: ({ main, deep, light }) => (
    <>
      <circle cx="11" cy="9" r="6" fill={main} />
      <circle cx="37" cy="9" r="6" fill={main} />
      <circle cx="11" cy="9" r="2.600" fill={light} />
      <circle cx="37" cy="9" r="2.600" fill={light} />
      <circle cx="24" cy="21" r="16" fill={main} />
      <ellipse cx="24" cy="27" rx="8" ry="6.500" fill={light} />
      <path d="M13.500 18q3-3.500 6 0M28.500 18q3-3.500 6 0" fill="none" stroke="#3b2410" />
      <path d="M21 24h6l-3 3.500z" fill="#3b2410" />
      <path d="M24 27.500q-1 3-4 2M24 27.500q1 3 4 2" fill="none" stroke="#3b2410" />
      <g className="pi-squeeze">
        <path
          d="M24 47c-9-5-12-8-12-11.500 0-5 8-6.500 12-1.500 4-5 12-3.500 12 1.500 0 3.500-3 6.500-12 11.500z"
          fill="#e8435f"
        />
        <ellipse cx="11" cy="38" rx="7" ry="5" fill={main} stroke={deep} strokeWidth="1.400" />
        <ellipse cx="37" cy="38" rx="7" ry="5" fill={main} stroke={deep} strokeWidth="1.400" />
      </g>
    </>
  ),
  fireworks: ({ main, light, deep }) => (
    <>
      <g className="pi-burst">
        <path
          d={RAYS.map((angle) => `M${at(angle, 5)}L${at(angle, 15)}`).join('')}
          fill="none"
          stroke={main}
          strokeWidth="3"
        />
        {RAYS.map((angle) => {
          const [x, y] = at(angle, 18).split(' ');
          return <circle key={angle} cx={x} cy={y} r="1.700" fill={light} />;
        })}
        <circle cx="23" cy="18" r="3" fill={light} />
      </g>
      <g className="pi-burst pi-late" fill="none" stroke={deep} strokeWidth="2.600">
        <path d="M37 30v5M37 41v5M29 38h5M40 38h5M32 33l3 3M39 40l3 3M42 33l-3 3M35 40l-3 3" />
      </g>
      <path className="pi-write" d="M4 47q3-12 14-17" fill="none" stroke={light} />
    </>
  ),
  dragon: ({ main, deep, light }) => (
    <>
      <g className="pi-roar">
        <path d="M9 13L4 2l11 6zM18 9l3-9 6 11z" fill="#f2c14e" />
        <path
          d="M7 24C7 13 14 8 22 8c6 0 9 4 10 9l8 2c5 1 5 10 0 11l-14 2-2 6c-3 9-14 9-18 5 5-3 2-10 1-19z"
          fill={main}
        />
        <path d="M7 24l-5 1 6 5-4 4 6 3-2 5 8-3z" fill={deep} />
        <path d="M26 32l14-2q-2 8-12 7z" fill={deep} />
        <path
          d="M29 31.500l2 3 2-3.500 2 3 2-3.500"
          fill="none"
          stroke="#fff"
          strokeWidth="1.400"
        />
        <circle cx="21" cy="18" r="4.500" fill="#fff3a6" />
        <path d="M21 15v6" fill="none" stroke="#17301f" strokeWidth="2.200" />
        <circle cx="39" cy="23" r="1.500" fill={deep} />
        <path d="M12 38q6 3 11-1" fill="none" stroke={light} />
      </g>
      <g className="pi-breath">
        <path d="M37 34c8 0 7 4 11 5-4 1-3 7-9 8 2-4-5-5-2-13z" fill="#f4682a" />
        <path d="M38 36c4 1 4 3 6 4-3 1-2 3-5 4 1-3-3-4-1-8z" fill="#ffe07a" />
      </g>
    </>
  ),
  sun: ({ main, deep, light }) => (
    <>
      <path
        className="pi-rays"
        d="M24 2v7M24 39v7M2 24h7M39 24h7M8.500 8.500l5 5M34.500 34.500l5 5M39.500 8.500l-5 5M13.500 34.500l-5 5"
        fill="none"
        stroke={main}
        strokeWidth="3.6"
      />
      <circle cx="24" cy="24" r="11.500" fill={light} stroke={deep} strokeWidth="1.5" />
      <path
        d="M18.500 22q2-2.500 4 0M25.500 22q2-2.500 4 0M19 27q5 5 10 0"
        fill="none"
        stroke={INK}
        strokeWidth="1.8"
      />
    </>
  ),
  rainbow: () => (
    <>
      {['#e8435f', '#f2a93b', '#ffd65c', '#3fae6a', '#3f9be8', '#8579e6'].map((colour, i) => (
        <path
          key={colour}
          className="pi-arc"
          d={`M${String(5 + i * 2.8)} 34a${String(19 - i * 2.8)} ${String(19 - i * 2.8)} 0 0 1 ${String(38 - i * 5.6)} 0`}
          pathLength="1"
          fill="none"
          stroke={colour}
          strokeWidth="2.9"
        />
      ))}
      <path
        d="M2 38a5 5 0 017-5 6 6 0 019 5zM30 38a6 6 0 019-5 5 5 0 017 5z"
        fill="#eaf4ff"
        stroke="#9cbfe0"
      />
    </>
  ),
  ghost: ({ main, deep }) => (
    <g className="pi-boo">
      <path
        d="M10 42V22a14 14 0 0128 0v20l-4.700-4-4.600 4-4.700-4-4.700 4-4.600-4z"
        fill={main}
        stroke={deep}
        strokeWidth="1.8"
      />
      <ellipse cx="19" cy="21" rx="2.600" ry="3.600" fill={INK} />
      <ellipse cx="29" cy="21" rx="2.600" ry="3.600" fill={INK} />
      <ellipse cx="24" cy="29.500" rx="3" ry="3.800" fill={INK} />
    </g>
  ),
  balloon: ({ main, deep, light }) => (
    <g className="pi-lift">
      <path d="M24 33c-4 5 5 6 0 13" fill="none" stroke={deep} strokeWidth="1.4" />
      <ellipse cx="24" cy="18" rx="13" ry="15" fill={main} stroke={deep} strokeWidth="1.5" />
      <path d="M21 35.500l3-3 3 3z" fill={deep} />
      <path d="M17 15q1-6 6-8" fill="none" stroke={light} strokeWidth="3" />
    </g>
  ),
  cookie: ({ main, deep, light }) => (
    <>
      <g className="pi-bite">
        <path
          d="M24 5a19 19 0 1019 19c-4 1-7-2-6-5-4 1-7-2-6-6-4 0-7-3-7-8z"
          fill={main}
          stroke={deep}
          strokeWidth="1.8"
        />
        <path d="M11 20q1-7 8-10" fill="none" stroke={light} strokeWidth="2.4" />
        <path
          d="M17 19h.1M15 30h.1M25 35h.1M33 29h.1M25 24h.1"
          fill="none"
          stroke="#5a3316"
          strokeWidth="5"
        />
      </g>
      <path
        className="pi-crumb"
        d="M37 9h.1M43 13h.1M39 16h.1"
        fill="none"
        stroke={deep}
        strokeWidth="3"
      />
    </>
  ),
  writing: ({ main }) => (
    <>
      <path
        d="M2 11Q14 9 25 2l16 35q-10 4-19 9-7 1-9-6Q8 25 2 11z"
        fill="#fff"
        stroke="#141418"
        strokeWidth="2.200"
      />
      <g fill="none" stroke="#0c6fff" strokeWidth="2.400">
        <path className="pi-line1" d="M9 17q5-.5 8-2t9-1" pathLength="1" />
        <path className="pi-line2" d="M12 26q4-1 8-2.500t8-1.500" pathLength="1" />
        <path className="pi-line3" d="M13 37q3-1.500 5.500-1t5.500-2" pathLength="1" />
      </g>
      <g className="pi-scribble">
        <path d="M27 30L39.500 10" fill="none" stroke="#141418" strokeWidth="4.400" />
        <path d="M24 34.500l1.200-5.500 3.600 2.300z" fill="#141418" />
        <path d="M36.500 14.800l2.500-4" fill="none" stroke="#0c6fff" strokeWidth="2" />
        <path
          d="M47.500 30C45 25 43 21 38.500 20.500C34 20 30 24 27.500 28C26 30.500 28.500 32.500 30.500 31L33.500 28C31 31 29.500 34.500 31.500 35.800C33 36.800 35 35.500 36 34C34.500 37 34.500 39.500 36.500 40C38.500 40.500 39.500 39 40.500 37.500C41 40.500 43 43 45.500 45"
          fill={main}
          stroke="#141418"
          strokeWidth="2"
        />
        <path
          d="M36 34q2-2.500 4.500-3M40.500 37.500q.5-2 2.500-3M36 24q3 0 5 3"
          fill="none"
          stroke="#141418"
          strokeWidth="1.300"
        />
      </g>
    </>
  ),
  eye: ({ main, deep }) => (
    <>
      <path d="M6 8Q19-1 43 6q-2 1.500-3 2Q22 3.500 6 8z" fill="#6b4430" />
      <g className="pi-shut">
        <path d="M3 27Q12 14 25 14t20 11Q36 37 24 37T3 27z" fill="#fff" />
        <g className="pi-glance">
          <circle cx="24" cy="25" r="9.500" fill={main} stroke={deep} strokeWidth="1.8" />
          <path
            d="M24 17.500v4M24 28.500v4M16.500 25h4M27.500 25h4M18.700 19.700l2.800 2.800M26.500 27.500l2.800 2.800M29.300 19.700l-2.800 2.800M21.500 27.500l-2.800 2.800"
            fill="none"
            stroke={deep}
            strokeWidth="0.8"
          />
          <circle cx="24" cy="25" r="4.200" fill="#120c0a" />
          <circle cx="27.300" cy="21.800" r="2.200" fill="#fff" />
          <circle cx="20.800" cy="28" r="1" fill="#fff" />
        </g>
        <path d="M3 27q2.500-1 5 0-1 2-2.500 1.500z" fill="#e9868a" />
        <path d="M3 27Q12 13.500 25 13.500T45 25Q35 18 25 18T3 27z" fill="#2a1712" />
        <path
          d="M10 20.500q-3-2-4-5M15 17q-2-3-2-6.500M21 15q-1-3.500 0-7M28 15q1-3.500 3-6M34 16.500q2.500-3 5.500-4.500M40 20q3-2 6-2.500"
          fill="none"
          stroke="#2a1712"
          strokeWidth="1.7"
        />
        <path d="M6 28q8 9 18 9t20-11" fill="none" stroke="#8a5a48" strokeWidth="1.2" />
        <path
          d="M14 35l-1.500 2.500M21 37l-.5 3M29 36.500l1 3M36 33.500l2 2.500"
          fill="none"
          stroke="#2a1712"
          strokeWidth="1"
        />
      </g>
    </>
  ),
  manicure: ({ main, deep, light }) => (
    <>
      <g className="pi-flaunt">
        <path d="M1 36Q8 38 13 44t8 3.500L8 48Q2 45 1 36z" fill={main} />
        <g fill={main} stroke={deep} strokeWidth="1">
          <path d="M1.500 36C6 30 10 26 14.500 23.500C17.500 22 20 24.500 18 27.500C15 31.500 12 35.500 9 40.500" />
          <path d="M7.500 41C13 34.500 18 29.500 23.500 26.500C26.500 25 28.500 28 26.500 30.500C22 34.500 18 40 14.500 45" />
          <path d="M13 45.500C18.500 40.500 23 37 28 35.500C31 35 32.500 38 30.500 40C27 43.500 23 46 19 47.500" />
        </g>
        <path
          d="M6 33q4-4.500 8-7M12 38q4-5 9-8.500M17 43q4-3.500 9-6"
          fill="none"
          stroke={light}
          strokeWidth="1.400"
        />
        <g fill="#d457c9" stroke="#8a2387" strokeWidth="0.800">
          <path
            className="pi-coat1"
            d="M13.800 24.200C16 20.500 19.500 17.500 22.500 17C24.800 16.800 25.300 19 24 20.800C22 23.500 20 25.500 17.800 27C15.500 28 13 26 13.800 24.200z"
          />
          <path
            className="pi-coat2"
            d="M22.600 27.200C24.800 23.500 28.300 20.500 31.300 20C33.600 19.800 34.100 22 32.800 23.800C30.800 26.500 28.800 28.500 26.600 30C24.300 31 21.800 29 22.600 27.200z"
          />
          <path
            className="pi-coat3"
            d="M26.800 36.200C29 32.500 32.500 29.500 35.500 29C37.800 28.800 38.300 31 37 32.800C35 35.500 33 37.500 30.800 39C28.500 40 26 38 26.800 36.200z"
          />
        </g>
        <path
          d="M16.500 23.500q2.500-3.500 5-4.500M25.500 26.500q2.500-3.500 5-4.500M29.500 35.500q2.500-3.500 5-4.500"
          fill="none"
          stroke="#f7b3ef"
          strokeWidth="1"
        />
      </g>
      <g className="pi-brush">
        <path d="M41.500 10Q40.500 20 37.500 28" fill="none" stroke="#c43fb8" strokeWidth="2.200" />
        <ellipse
          cx="42"
          cy="6.500"
          rx="3.800"
          ry="5.800"
          fill="#e06ad5"
          stroke="#8a2387"
          strokeWidth="0.800"
        />
        <path d="M40.500 4q.5-2 2-2" fill="none" stroke="#f7b3ef" strokeWidth="1.200" />
        <path d="M37 26.500q2.500 1 1.500 3.500t-3 3q-.5-3.500 1.500-6.500z" fill="#8a2387" />
      </g>
      <path
        className="pi-glint"
        d="M8 5l1.300 3.700L13 10l-3.700 1.300L8 15l-1.300-3.700L3 10l3.700-1.300z"
        fill="#ffc933"
      />
    </>
  ),
  lipbite: ({ main, deep, light }) => (
    <g className="pi-smirk">
      <path d="M2 28C10 24 17 21 24 21s14 3 22 7c-8 7-14 8-22 8S10 35 2 28z" fill="#150409" />
      <path d="M11 24C15 20.500 20 19 24 19s9 1.500 13 5c-8-1-18-1-26 0z" fill="#fff" />
      <g className="pi-nibble">
        <path
          d="M2 28c8 2 14 1.500 22 1.500S38 30 46 28c-5 8-12 12.500-22 12.500S7 36 2 28z"
          fill={main}
          stroke={deep}
          strokeWidth="0.800"
        />
        <path
          d="M13 34.500q5 3.500 11 3.500t11-3.500"
          fill="none"
          stroke={light}
          strokeWidth="2.200"
        />
      </g>
      <path
        d="M2 28C8 24 13 10 18.500 8.500c2.500-.7 3.500 2 5.500 2s3-2.700 5.500-2C35 10 40 24 46 28c-8-2-15-9-22-9S10 26 2 28z"
        fill={deep}
        stroke={deep}
        strokeWidth="0.800"
      />
      <path
        d="M12 19q3-5.500 6-7M36 19q-3-5.500-6-7"
        fill="none"
        stroke={main}
        strokeWidth="1.600"
      />
    </g>
  ),
  pepper: ({ main, deep, light }) => (
    <>
      <path
        className="pi-flare"
        d="M22 46C9 46 3 36 8 26q1 6 5 6Q9 19 20 9q-1 9 5 11 1-9 9-14-3 11 4 16 2-2 2-6 10 11 2 22-6 8-20 8z"
        fill="#ffb02e"
      />
      <g className="pi-sizzle">
        <path
          d="M31 13c9 2 9 14 1 22-7 7-16 10-25 8q-2-1 0-2c8-2 13-6 15-12 2-7 2-15 9-16z"
          fill={main}
          stroke={deep}
          strokeWidth="1.500"
        />
        <path d="M27 15q4-5 9 0l-2 3q-2-2-3 1-2-3-4-1z" fill="#3fae6a" />
        <path d="M31 13q0-6 7-8" fill="none" stroke="#2c7d49" strokeWidth="3" />
        <path d="M34 21q1 7-6 13" fill="none" stroke={light} strokeWidth="2.400" />
      </g>
    </>
  ),
  wilted: ({ main, deep, light }) => (
    <>
      <path d="M21 46q6-12 3-23q-1-9 8-11" fill="none" stroke="#3d5a3a" strokeWidth="2.600" />
      <path d="M24 33q-9-6-15 1 8 7 15-1z" fill="#4d7049" />
      <g className="pi-droop">
        <path
          d="M28 9q9-6 15 2 3 11-5 18-9 4-14-4-3-9 4-16z"
          fill={main}
          stroke={deep}
          strokeWidth="1.400"
        />
        <path
          d="M31 14q7-3 9 4-1 8-7 7-5-2-2-7 3-2 4 1M27 22q5 8 13 3"
          fill="none"
          stroke={light}
        />
      </g>
      <path className="pi-petal" d="M37 38q7-2 7 4-3 5-8 2-2-4 1-6z" fill={main} stroke={deep} />
    </>
  ),
  blackheart: ({ main, deep, light }) => (
    <>
      <path
        className="pi-smoke"
        d="M16 14q-5-4 0-7t0-6M30 13q6-3 1-7t1-5"
        fill="none"
        stroke="#9a93ad"
        strokeWidth="2.400"
      />
      <g className="pi-throb">
        <path
          d="M24 43C12 35 5 28 5 20c0-6 4.500-10 10-10 4 0 7 2 9 5.500C26 12 29 10 33 10c5.500 0 10 4 10 10 0 8-7 15-19 23z"
          fill={main}
          stroke={deep}
          strokeWidth="1.500"
        />
        <path d="M10 21q0-6 6-7" fill="none" stroke={light} strokeWidth="3" />
      </g>
    </>
  ),
  wine: ({ main, deep }) => (
    <g className="pi-swirl">
      <path
        d="M12 5h24q3 22-12 24Q9 27 12 5z"
        fill="#eef6fb"
        stroke="#8fa9bd"
        strokeWidth="1.500"
      />
      <path
        className="pi-slosh"
        d="M11.800 15q6-3 12 0t12.400 0Q34 27 24 27.500T11.800 15z"
        fill={main}
      />
      <path d="M24 29v13M15 44h18" fill="none" stroke="#8fa9bd" strokeWidth="2.600" />
      <path d="M16 8q-1.500 8 1.500 13" fill="none" stroke="#fff" strokeWidth="2.200" />
      <path
        className="pi-splash"
        d="M39 9h.1M43 15h.1M8 11h.1"
        fill="none"
        stroke={deep}
        strokeWidth="3.400"
      />
    </g>
  ),
  skull: ({ main, deep }) => (
    <g className="pi-rattle">
      <path
        className="pi-jaw"
        d="M14 31h20v7q-2 6-10 6t-10-6z"
        fill={main}
        stroke={deep}
        strokeWidth="1.500"
      />
      <path
        d="M24 4C13 4 6 12 6 21q0 7 6 10v4q2 2 4 0 2 2 4 0 2 2 4 0 2 2 4 0 2 2 4 0 2 2 4 0v-4q6-3 6-10C42 12 35 4 24 4z"
        fill={main}
        stroke={deep}
        strokeWidth="1.500"
      />
      <path d="M12 20q4-4 10 0 0 7-5.500 7T12 20zM26 20q6-4 10 0 0 7-4.500 7T26 20z" fill={INK} />
      <path d="M24 26l-2.500 5h5z" fill={INK} />
    </g>
  ),
  heartbreak: ({ main, deep, light }) => (
    <>
      <g className="pi-apart-left">
        <path
          d="M22 12C19.500 9 17 8 13.500 8C8 8 4 12.500 4 19c0 9 8 16 18 23l-2-8 5-6-6-6 5-5z"
          fill={main}
          stroke={deep}
          strokeWidth="1.500"
        />
        <path d="M9 19q0-6 6-7" fill="none" stroke={light} strokeWidth="3" />
      </g>
      <path
        className="pi-apart-right"
        d="M26 12c2.500-3 5-4 8.500-4C40 8 44 12.500 44 19c0 9-8 16-18 23l-2-8 5-6-6-6 5-5z"
        fill={main}
        stroke={deep}
        strokeWidth="1.500"
      />
      <path
        className="pi-shard"
        d="M23 4v-2M17 5l-2-3M30 5l2-3"
        fill="none"
        stroke={deep}
        strokeWidth="2.200"
      />
    </>
  ),
  rocket: ({ main, deep, light }) => (
    <g className="pi-launch">
      <g transform="rotate(45)">
        <path className="pi-flame" d="M19 34q5 16 10 0z" fill="#f4682a" />
        <path d="M17 24l-7 12 8-2zM31 24l7 12-8-2z" fill="#e8435f" />
        <path
          d="M24 2c9 8 9 22 6 33H18c-3-11-3-25 6-33z"
          fill={main}
          stroke={deep}
          strokeWidth="1.5"
        />
        <circle cx="24" cy="18" r="4.500" fill="#7cc4f5" stroke={deep} strokeWidth="1.8" />
        <path d="M21 9q-3 5-3 11" fill="none" stroke={light} strokeWidth="2" />
      </g>
    </g>
  ),
  fox: ({ main, deep }) => (
    <g className="pi-cock">
      <path
        d="M6 5l13 8h10l13-8-2 20q-3 12-16 19Q11 37 8 25z"
        fill={main}
        stroke={deep}
        strokeWidth="1.5"
      />
      <path d="M9 9l8 6-7 5zM39 9l-8 6 7 5z" fill={deep} />
      <path d="M8 25q9 0 13 8l3 11Q11 37 8 25zM40 25q-9 0-13 8l-3 11q13-7 16-19z" fill="#fff7ec" />
      <g className="pi-blink">
        <ellipse cx="17" cy="24" rx="2.200" ry="3" fill={INK} />
        <ellipse cx="31" cy="24" rx="2.200" ry="3" fill={INK} />
      </g>
      <ellipse cx="24" cy="38" rx="3.500" ry="2.600" fill={INK} />
    </g>
  ),
  whale: ({ main, deep }) => (
    <>
      <path
        className="pi-spout"
        d="M18 15V7M18 8q-2-6-8-3M18 8q2-6 8-3"
        fill="none"
        stroke="#7cc4f5"
        strokeWidth="2.6"
      />
      <g className="pi-swim">
        <path
          d="M4 29c0-9 8-13 16-13s16 5 18 11l3-6-1-7 4 4 4-3-2 8-5 5c-2 10-10 15-20 15S4 38 4 29z"
          fill={main}
          stroke={deep}
          strokeWidth="1.5"
        />
        <path d="M6 34q14 7 30-1-5 10-15 10T6 34z" fill="#eaf6ff" />
        <circle cx="13" cy="27" r="2.400" fill={INK} />
        <path d="M6 32q4 3 9 1" fill="none" stroke={deep} strokeWidth="1.6" />
      </g>
    </>
  ),
  jellyfish: ({ main, deep, light }) => (
    <g className="pi-drift">
      <g className="pi-tentacles">
        <path
          d="M13 26q-5 6 0 10t-1 9M21 27q-4 7 1 10t-1 9M29 27q5 7 0 10t2 9M35 26q5 6 0 10t1 9"
          fill="none"
          stroke={deep}
          strokeWidth="2.2"
        />
      </g>
      <g className="pi-pulse">
        <path
          d="M6 27C6 13 14 4 24 4s18 9 18 23q-4.500-3-9 0-4.500-3-9 0-4.500-3-9 0-4.500-3-9 0z"
          fill={main}
          stroke={deep}
          strokeWidth="1.5"
        />
        <path d="M13 17q3-7 9-8" fill="none" stroke={light} strokeWidth="3" />
        <path d="M18 19h.1M30 19h.1" fill="none" stroke={INK} strokeWidth="4" />
        <path d="M21 22q3 2.500 6 0" fill="none" stroke={INK} strokeWidth="1.6" />
      </g>
    </g>
  ),
  volcano: ({ main, deep }) => (
    <>
      <g className="pi-erupt" fill="none" strokeWidth="5">
        <path d="M24 12h.1M14 8h.1" stroke="#f4682a" />
        <path d="M34 7h.1M25 3h.1" stroke="#ffd65c" />
      </g>
      <g className="pi-quake">
        <path d="M3 44l14-26h14l14 26z" fill={main} stroke={deep} strokeWidth="1.5" />
        <path d="M17 18h14l3 6q-3 1-3 7t-4 4q-2-1-2-7t-4-2-4 1q-2 2-3-1z" fill="#f4682a" />
        <ellipse cx="24" cy="18" rx="7" ry="2.500" fill="#ffd65c" />
      </g>
    </>
  ),
  thumb: ({ main, light, deep }) => (
    <g className="pi-nod">
      <path
        d="M15 23c5-2 7-6 8.500-12 .5-5 1.500-7.500 4.500-7 4 1 4.500 6 3 11l-1 4h10c4 0 5.500 4 3 6.500 3 1.500 2.500 6-.5 7 2 2.500 1 6-2 6.500 1 3-1 5.500-4.500 5.500H25c-4 0-6-1.500-10-2.500z"
        fill={main}
        stroke={deep}
        strokeWidth="1.5"
      />
      <path
        d="M43 25.500H33.500M42.500 32.500h-9M40.500 39H32"
        fill="none"
        stroke={deep}
        strokeWidth="1.5"
        opacity="0.75"
      />
      <path
        d="M26.500 8c-1 6-3 11-7 15"
        fill="none"
        stroke={light}
        strokeWidth="2.6"
        opacity="0.9"
      />
      <rect x="3" y="21" width="12" height="23" rx="3.500" fill="#3f6fd1" />
      <path
        d="M3 24.500c0-2 1.500-3.500 3.500-3.500H9v23H6.500c-2 0-3.500-1.500-3.500-3.500z"
        fill="#7da7f0"
      />
      <circle cx="10.500" cy="38" r="2.200" fill="#ffe08a" stroke="#a8731a" strokeWidth="0.8" />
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
      <circle cx="10.5" cy="27" r="3" fill="#f5776a" opacity="0.55" />
      <circle cx="37.5" cy="27" r="3" fill="#f5776a" opacity="0.55" />
      <circle cx="9" cy="21" r="1.6" fill="#56b4f5" />
      <circle cx="39" cy="21" r="1.6" fill="#56b4f5" />
    </g>
  ),
  wow: ({ main }) => (
    <>
      {face(main)}
      <path d="M12 13.5q3-3 6-2M30 11.5q3-1 6 2" fill="none" stroke={INK} strokeWidth="2.2" />
      <ellipse cx="16.5" cy="20.5" rx="2.8" ry="3.7" fill={INK} />
      <ellipse cx="31.5" cy="20.5" rx="2.8" ry="3.7" fill={INK} />
      <ellipse className="pi-rock" cx="24" cy="33" rx="5" ry="6.5" fill="#7a2a1c" />
      <circle cx="10.5" cy="27" r="3" fill="#f5776a" opacity="0.55" />
      <circle cx="37.5" cy="27" r="3" fill="#f5776a" opacity="0.55" />
    </>
  ),
  support: ({ main }) => (
    <>
      <g className="pi-beat">
        <path
          d="M25 25C17 20 13 16 13 11c0-3.7 2.7-6 6-6 2.5 0 4.7 1.3 6 3.5C26.3 6.3 28.5 5 31 5c3.3 0 6 2.3 6 6 0 5-4 9-12 14z"
          fill={main}
        />
        <ellipse
          cx="18.5"
          cy="10.5"
          rx="3"
          ry="1.8"
          fill="#fff"
          opacity="0.6"
          transform="rotate(-35)"
        />
        <path d="M5.500 32h4M5.500 36h4" fill="none" stroke="#cfe0ff" strokeWidth="1.4" />
        <circle cx="7.5" cy="41.5" r="1.3" fill="#fff" />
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
      <path
        d="M25 3c1 7 6 10 9.500 15 1-1.500 1.500-3 1.500-5 4 4.500 6 9 6 14.500C42 38 34 45 24 45c8-2 13-8 13-16 0-10-10-15-12-26z"
        fill="#c0301c"
        opacity="0.55"
      />
      <path
        d="M24 34c.500 2.500 3.500 3.500 3.500 6a3.500 3.500 0 01-7 0c0-2.500 2.500-3 3.500-6z"
        fill="#fff6d2"
      />
      <circle cx="9" cy="13" r="1.6" fill="#ffb33c" />
      <circle cx="40" cy="7" r="1.3" fill="#ffb33c" />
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
      <path d="M9 36.500h30" fill="none" stroke="#fff2b8" strokeWidth="1.4" />
      <path d="M9 19l8 6.500 7-11" fill="none" stroke="#fff2b8" strokeWidth="1.4" opacity="0.8" />
      <circle cx="24" cy="38.7" r="2.3" fill="#e0486a" />
      <circle cx="23.3" cy="38" r="0.8" fill="#fff" />
      <circle cx="4.5" cy="12.2" r="1" fill="#fff2b8" />
      <circle cx="24" cy="6.2" r="1.2" fill="#fff2b8" />
      <circle cx="43.5" cy="12.2" r="1" fill="#fff2b8" />
    </g>
  ),
  sparkle: ({ main, middle }) => (
    <>
      <path d={spark(20, 25, 17)} fill={main} />
      <path className="pi-twinkle" d={spark(38, 11, 8.5)} fill={middle} />
      <path className="pi-twinkle pi-late" d={spark(39, 38, 6)} fill={middle} />
      <path
        d="M20 16q1.600 7.400 9 9-7.400 1.600-9 9-1.600-7.400-9-9 7.400-1.600 9-9z"
        fill="#fff6c8"
      />
      <circle cx="8" cy="9" r="1.8" fill="#f2bd3a" />
      <circle cx="29" cy="42" r="1.4" fill="#f2bd3a" />
      <circle cx="6" cy="41" r="1" fill="#f2bd3a" />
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
      <circle cx="10.5" cy="27" r="3" fill="#f5776a" opacity="0.55" />
      <circle cx="37.5" cy="27" r="3" fill="#f5776a" opacity="0.55" />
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
      <path d="M31 14l7-8.500" fill="none" stroke="#fff" strokeWidth="1.6" opacity="0.6" />
      <path d="M28.500 17.500l9.500 9" fill="none" stroke="#f2c14e" strokeWidth="2.4" />
      <path
        d="M40 34c2 3 3.500 4.500 3.500 6a3.500 3.500 0 01-7 0c0-1.500 1.500-3 3.500-6z"
        fill="#343d73"
      />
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
      <path d="M31 8.500h6v18l-3-3-3 3z" fill="#e0485f" />
      <path
        d="M6 41c6-1.500 12-.500 18 3 6-3.500 12-4.500 18-3"
        fill="none"
        stroke="#fffaf0"
        strokeWidth="1.2"
        opacity="0.8"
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
