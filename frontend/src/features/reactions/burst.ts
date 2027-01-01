import './burst.css';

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
};

const BITS = 14;
const LASTS = 1700;
const SVG = 'http://www.w3.org/2000/svg';

function bit(shape: Shape, colour: string, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.classList.add('rx-bit');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', SHAPES[shape]);
  path.setAttribute('fill', colour);
  svg.append(path);
  return svg;
}

/** Lets the theme of a reaction out of the button that gave it. */
export function burst(button: Element, icon: Element) {
  if ('matchMedia' in window && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    return;
  const kind = icon.getAttribute('data-kind') as IconKind | null;
  const found = kind ? THEMES[kind] : undefined;
  if (!found) return;

  const at = button.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'rx-burst';
  layer.setAttribute('aria-hidden', 'true');
  layer.style.left = `${String(at.left + at.width / 2)}px`;
  layer.style.top = `${String(at.top + at.height / 2)}px`;

  if (found.rings) {
    for (const wait of [0, 0.18]) {
      const ring = document.createElement('i');
      ring.className = 'rx-ring';
      ring.style.setProperty('--tint', found.colours[0] ?? 'currentcolor');
      ring.style.setProperty('--wait', `${String(wait)}s`);
      layer.append(ring);
    }
  }
  const hero = icon.cloneNode(true) as SVGSVGElement;
  hero.setAttribute('width', '56');
  hero.setAttribute('height', '56');
  hero.classList.add('poetic-animate', 'rx-hero');
  layer.append(hero);

  for (let index = 0; index < BITS; index += 1) {
    const piece = bit(
      found.shapes[index % found.shapes.length] ?? 'dot',
      found.colours[index % found.colours.length] ?? 'currentcolor',
      9 + Math.round(Math.random() * 11),
    );
    const angle = (index / BITS) * Math.PI * 2 + Math.random() * 0.4;
    const far = 38 + Math.random() * 34;
    const set = (name: string, value: string) => {
      piece.style.setProperty(name, value);
    };
    set('--x', `${String(Math.round(Math.cos(angle) * far))}px`);
    set('--y', `${String(Math.round(Math.sin(angle) * far))}px`);
    set('--turn', `${String(Math.round(Math.random() * 240 - 120))}deg`);
    set('--wait', `${(Math.random() * 0.18).toFixed(2)}s`);
    set('--time', `${(0.9 + Math.random() * 0.45).toFixed(2)}s`);
    set('--move', `rx-${found.move}`);
    layer.append(piece);
  }
  document.body.append(layer);
  // A window opened as a dialog lies above everything else; so must this.
  if ('showPopover' in layer) {
    layer.popover = 'manual';
    layer.showPopover();
  }
  window.setTimeout(() => {
    layer.remove();
  }, LASTS);
}

/**
 * One listener for every place a reaction is given: posts, comments and chats. It hears the press before
 * the choice closes, and keeps quiet when a reaction is being taken back or cannot be had.
 */
function pressed(event: Event) {
  const button = event.target instanceof Element ? event.target.closest('button') : null;
  if (!button || button.disabled || button.classList.contains('is-locked')) return;
  if (button.getAttribute('aria-pressed') === 'true') return;
  const icon = button.querySelector('.poetic-icon[data-kind]');
  if (icon) burst(button, icon);
}

if (typeof document !== 'undefined') document.addEventListener('click', pressed, true);
