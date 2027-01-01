import './celebration.css';

import { type CSSProperties, useEffect, useRef, useState } from 'react';

import type { IconKind } from './PoeticIcon';

/** The things that fly, each drawn on a 24×24 field. */
const SHAPES = {
  heart:
    'M12 21C5 16 2 12.5 2 8.3 2 5 4.6 3 7.3 3c2 0 3.700 1.100 4.700 3 1-1.900 2.700-3 4.700-3C19.400 3 22 5 22 8.300c0 4.200-3 7.700-10 12.700z',
  star: 'M12 1q2 9 11 11-9 2-11 11-2-9-11-11 9-2 11-11z',
  petal: 'M12 2c7 4 9 13 0 20C3 15 5 6 12 2z',
  leaf: 'M20 3C8 4 3 11 5 19l-2 3h3l1-2c9 2 15-5 13-17z',
  drop: 'M12 2c5 7 7 10 7 13.500a7 7 0 01-14 0C5 12 7 9 12 2z',
  dot: 'M12 5a7 7 0 100 14 7 7 0 000-14z',
  flake:
    'M11 2h2v5l3-2 1 2-4 2.500V11h1.500L17 7l2 1-2 3h5v2h-5l2 3-2 1-2.500-4H13v1.500l4 2.500-1 2-3-2v5h-2v-5l-3 2-1-2 4-2.500V13H9.500L7 17l-2-1 2-3H2v-2h5L5 8l2-1 2.500 4H11V9.500L7 7l1-2 3 2z',
  note: 'M9 3l11-2v15.500a3.500 3.500 0 11-2-3.200V6l-7 1.300v12.200a3.500 3.500 0 11-2-3.200z',
  feather: 'M21 3C11 3 5 10 5 18l-3 4 2 1 3-4c9 0 14-7 14-16z',
  zed: 'M4 3h16v3L9 18h11v3H4v-3L15 6H4z',
  strip: 'M8 2h8v20H8z',
  wing: 'M12 12C9 2 1 3 2 9s6 5 10 3c4 2 9 3 10-3s-7-7-10 3zm0 0c-7 0-9 8-4 9s4-5 4-9c0 4-1 10 4 9s3-9-4-9z',
} satisfies Record<string, string>;

type Shape = keyof typeof SHAPES;

interface Theme {
  shapes: Shape[];
  colours: string[];
  move: 'burst' | 'rise' | 'fall';
  /** Circles spreading from the spot, as on water. */
  rings?: boolean;
}

const theme = (
  move: Theme['move'],
  shapes: Shape[],
  colours: string[],
  rings?: boolean,
): Theme => ({ move, shapes, colours, ...(rings ? { rings } : {}) });

const GOLD = ['#ffd65c', '#f2a93b', '#fff0a8'];
const ROSE = ['#ff6f91', '#e8435f', '#ffb3c6'];
const SKY = ['#7cc4f5', '#3f9be8', '#c5e6ff'];
const GREEN = ['#8fce5a', '#3fae6a', '#c7ec8b'];
const AUTUMN = ['#f29a45', '#d9702c', '#ffc86b'];
const VIOLET = ['#b59cf0', '#8579e6', '#dcd0ff'];
const PARTY = ['#ff6f91', '#ffd65c', '#3f9be8', '#3fae6a', '#9d6ae0'];

const THEMES: Record<IconKind, Theme> = {
  thumb: theme('burst', ['star', 'dot'], SKY),
  heart: theme('rise', ['heart'], ROSE),
  laugh: theme('burst', ['note', 'dot'], GOLD),
  wow: theme('burst', ['star'], GOLD, true),
  support: theme('rise', ['heart'], ROSE),
  fire: theme('rise', ['drop', 'dot'], ['#ffc24d', '#f4682a', '#d6392a']),
  crown: theme('fall', ['star', 'dot'], GOLD),
  sparkle: theme('burst', ['star'], GOLD),
  rofl: theme('burst', ['drop'], SKY),
  melt: theme('rise', ['heart'], ROSE),
  quill: theme('fall', ['feather', 'dot'], ['#6470ad', '#343d73', '#c5cbe8']),
  book: theme('fall', ['strip'], ['#fffaf0', '#ecdfc6', '#d9bd92']),
  dandelion: theme('rise', ['star', 'dot'], ['#fff3c4', '#e9b949', '#ffffff']),
  candle: theme('rise', ['drop', 'dot'], GOLD),
  moon: theme('burst', ['star', 'dot'], VIOLET),
  ripple: theme('rise', ['drop'], SKY, true),
  feather: theme('fall', ['feather'], ['#9ee8c8', '#27a67a', '#d8f5ea']),
  jester: theme('burst', ['strip', 'dot'], PARTY),
  cup: theme('rise', ['heart', 'dot'], ['#f6e7cd', '#dc6a3c', '#ffc09a']),
  leaf: theme('fall', ['leaf'], AUTUMN),
  lighthouse: theme('burst', ['dot', 'star'], ['#ffe27a', '#a9dcf2'], true),
  hourglass: theme('fall', ['dot'], ['#f0a93b', '#f3d9a6', '#bd9150']),
  comet: theme('burst', ['star'], VIOLET),
  mask: theme('fall', ['strip', 'petal'], ['#bb5fab', '#f3b0e4', '#ffd65c']),
  plane: theme('rise', ['feather', 'dot'], SKY),
  key: theme('burst', ['star'], GOLD, true),
  sprout: theme('rise', ['leaf'], GREEN),
  umbrella: theme('fall', ['drop'], ['#36a0a4', '#9fe3e0', '#7cc4f5']),
  rose: theme('fall', ['petal'], ['#d92f58', '#ff6f91', '#8c0f33']),
  raven: theme('fall', ['feather'], ['#454a6e', '#1f2238', '#8e93b8']),
  butterfly: theme('rise', ['wing'], ['#2f9fe0', '#8fe6ff', '#9d6ae0']),
  lantern: theme('rise', ['dot'], ['#ff9d7a', '#ffd65c', '#e0432f']),
  crystal: theme('burst', ['star', 'petal'], ['#a8e4f8', '#7fd0ea', '#e2fbff']),
  phoenix: theme('rise', ['feather', 'star'], ['#ffd66b', '#f46a2a', '#b81d4e']),
  hug: theme('rise', ['heart'], ['#ffb24a', '#ff6f91', '#ffd65c']),
  clap: theme('burst', ['star', 'strip'], GOLD),
  kiss: theme('rise', ['heart'], ['#e8435f', '#a31739', '#ff9aa8']),
  cry: theme('fall', ['drop'], SKY),
  think: theme('rise', ['dot'], VIOLET),
  party: theme('fall', ['strip', 'dot', 'star'], PARTY),
  shy: theme('rise', ['petal', 'heart'], ['#ffb3c6', '#ff8fa4']),
  sleepy: theme('rise', ['zed'], ['#4d6fd0', '#8579e6', '#a9c1ff']),
  cat: theme('rise', ['heart', 'dot'], AUTUMN),
  owl: theme('fall', ['feather', 'star'], ['#9a6b43', '#d9b78f', '#ffd65c']),
  snowman: theme('fall', ['flake'], ['#8fc4ee', '#c5e6ff', '#5fa3dd']),
  bear: theme('rise', ['heart'], ['#b0743f', '#e8435f', '#dcae7c']),
  fireworks: theme('burst', ['dot', 'star'], PARTY, true),
  dragon: theme('burst', ['drop', 'dot'], ['#f4682a', '#ffe07a', '#3fae6a']),
  sun: theme('burst', ['strip', 'dot'], GOLD, true),
  rainbow: theme('rise', ['dot', 'star'], PARTY),
  ghost: theme('rise', ['dot'], VIOLET),
  balloon: theme('rise', ['heart', 'dot'], ROSE),
  cookie: theme('fall', ['dot'], ['#d99f55', '#8a5424', '#f3cf8e']),
  writing: theme('fall', ['feather', 'dot'], ['#6470ad', '#343d73', '#c5cbe8']),
  eye: theme('burst', ['dot', 'star'], SKY, true),
  manicure: theme('burst', ['star'], ['#e0245e', '#ff6f91', '#ffd65c']),
  lipbite: theme('rise', ['heart'], ['#d93a5c', '#ff6f91', '#8c1536']),
  pepper: theme('rise', ['drop', 'dot'], ['#ffc24d', '#f4682a', '#d92b1f']),
  wilted: theme('fall', ['petal'], ['#a8395a', '#6d1233', '#3b0619']),
  blackheart: theme('rise', ['heart', 'dot'], ['#25212e', '#6a6478', '#9a93ad']),
  wine: theme('rise', ['drop', 'dot'], ['#d9486a', '#8c1238', '#ff9db2']),
  skull: theme('burst', ['star', 'dot'], ['#ecebf3', '#9a93ad', '#6d6885']),
  heartbreak: theme('fall', ['heart', 'drop'], ['#e0334f', '#8f0f28', '#ff8a9a']),
  rocket: theme('fall', ['drop', 'star'], ['#f4682a', '#ffd65c', '#c9d6f2']),
  fox: theme('fall', ['leaf'], AUTUMN),
  whale: theme('rise', ['drop'], SKY, true),
  jellyfish: theme('rise', ['dot', 'heart'], ['#f3c4f0', '#c97ad6', '#a9dcf2']),
  volcano: theme('burst', ['drop', 'dot'], ['#f4682a', '#ffd65c', '#d6392a']),
};

/** What the drawing itself does as it settles: its own little turn, on top of how it already moves. */
const ACTS: Record<IconKind, string> = {
  thumb: 'jump',
  heart: 'beat',
  laugh: 'shake',
  wow: 'jump',
  support: 'beat',
  fire: 'jump',
  crown: 'tilt',
  sparkle: 'spin',
  rofl: 'roll',
  melt: 'squeeze',
  quill: 'sway',
  book: 'flip',
  dandelion: 'sway',
  candle: 'sway',
  moon: 'tilt',
  ripple: 'beat',
  feather: 'sway',
  jester: 'shake',
  cup: 'tilt',
  leaf: 'sway',
  lighthouse: 'spin',
  hourglass: 'spin',
  comet: 'loop',
  mask: 'flip',
  plane: 'loop',
  key: 'spin',
  sprout: 'grow',
  umbrella: 'spin',
  rose: 'grow',
  raven: 'loop',
  butterfly: 'loop',
  lantern: 'sway',
  crystal: 'flip',
  phoenix: 'grow',
  hug: 'squeeze',
  clap: 'recoil',
  kiss: 'tilt',
  cry: 'shake',
  think: 'tilt',
  party: 'jump',
  shy: 'peek',
  sleepy: 'sway',
  cat: 'peek',
  owl: 'tilt',
  snowman: 'roll',
  bear: 'squeeze',
  fireworks: 'grow',
  dragon: 'roar',
  sun: 'spin',
  rainbow: 'grow',
  ghost: 'peek',
  balloon: 'loop',
  cookie: 'roll',
  writing: 'pop',
  eye: 'pop',
  manicure: 'pop',
  lipbite: 'pop',
  pepper: 'pop',
  wilted: 'pop',
  blackheart: 'pop',
  wine: 'pop',
  skull: 'pop',
  heartbreak: 'pop',
  rocket: 'jump',
  fox: 'tilt',
  whale: 'sway',
  jellyfish: 'squeeze',
  volcano: 'shake',
};

const BITS = 12;
/** When the drawing starts to come to rest, and how long it takes over it. */
const SETTLES = 1500;
const SETTLING = 1100;
const LASTS = SETTLES + SETTLING + 100;

/**
 * Takes each moving part from wherever it is to how it is drawn when still, slowing as it arrives: a
 * movement that never ends by itself would otherwise break off. Gives back the parts it held.
 */
function settle(button: Element): SVGElement[] {
  if (!('getAnimations' in button)) return [];
  const held: SVGElement[] = [];
  for (const animation of button.getAnimations({ subtree: true })) {
    const part = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
    if (!(part instanceof SVGElement) || !part.parentElement?.closest('.poetic-icon')) continue;
    const { transform, opacity, strokeDashoffset } = getComputedStyle(part);
    part.style.animation = 'none';
    part.animate([{ transform, opacity, strokeDashoffset, offset: 0 }], {
      duration: SETTLING,
      easing: 'cubic-bezier(0.25, 0.6, 0.25, 1)',
    });
    held.push(part);
  }
  return held;
}

/** Where each piece flies. Uneven on purpose, and the same every time. */
const PIECES = Array.from({ length: BITS }, (_, index) => {
  const angle = (index / BITS) * Math.PI * 2 + ((index * 7) % 5) * 0.09;
  const far = 24 + ((index * 11) % 7) * 3.5;
  return {
    x: Math.round(Math.cos(angle) * far),
    y: Math.round(Math.sin(angle) * far),
    turn: ((index * 83) % 240) - 120,
    size: 7 + ((index * 5) % 4) * 2,
    wait: ((index * 3) % 4) * 0.03,
  };
});

/**
 * The moment a reaction is given, played where it now stands: it springs into its place and its own things
 * scatter around. Nothing flies over the page. It goes inside the button of the reaction.
 */
export function Celebration({ kind }: { kind: string }) {
  const [over, setOver] = useState(false);
  const here = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let held: SVGElement[] = [];
    const rest = window.setTimeout(() => {
      const button = here.current?.parentElement;
      if (button) held = settle(button);
    }, SETTLES);
    const end = window.setTimeout(() => {
      setOver(true);
      // After the page has dropped the effect, so that nothing starts moving again.
      window.requestAnimationFrame(() => {
        for (const part of held) part.style.animation = '';
      });
    }, LASTS);
    return () => {
      window.clearTimeout(rest);
      window.clearTimeout(end);
    };
  }, []);
  if (over || !Object.hasOwn(THEMES, kind)) return null;
  const { shapes, colours, move, rings } = THEMES[kind as IconKind];

  return (
    <span ref={here} className={`rx-fx rx-act-${ACTS[kind as IconKind]}`} aria-hidden="true">
      {(rings ? [0, 0.18] : [0]).map((wait) => (
        <span
          key={wait}
          className="rx-ring"
          style={{ '--tint': colours[0], '--wait': `${String(wait)}s` } as CSSProperties}
        />
      ))}
      {PIECES.map((piece, index) => (
        <svg
          key={index}
          className={`rx-bit is-${move}`}
          viewBox="0 0 24 24"
          width={piece.size}
          height={piece.size}
          style={
            {
              '--x': `${String(piece.x)}px`,
              '--y': `${String(piece.y)}px`,
              '--turn': `${String(piece.turn)}deg`,
              '--wait': `${piece.wait.toFixed(2)}s`,
            } as CSSProperties
          }
        >
          <path
            d={SHAPES[shapes[index % shapes.length] ?? 'dot']}
            fill={colours[index % colours.length]}
          />
        </svg>
      ))}
    </span>
  );
}
