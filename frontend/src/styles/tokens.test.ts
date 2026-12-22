import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const css = readFileSync('src/styles/tokens.css', 'utf8');

/** The variables of the n-th block that declares colours: light, dark by choice, dark by system. */
function palette(index: number): Record<string, string> {
  const block = [...css.matchAll(/\{([^{}]*--paper[^{}]*)\}/g)][index]?.[1] ?? '';
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, name = '', value = '']) => [
      name,
      value,
    ]),
  );
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one = '', two = ''): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(two)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

describe.each([
  ['light', palette(0)],
  ['dark', palette(1)],
])('%s colours', (_, colours) => {
  it.each(['ink', 'ink-quiet', 'margin', 'success', 'warning'])(
    '%s is readable as text',
    (name) => {
      expect(contrast(colours[name], colours['paper'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(colours[name], colours['raised'])).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('primary button text is readable', () => {
    expect(contrast(colours['on-margin'], colours['margin'])).toBeGreaterThanOrEqual(4.5);
  });

  it('input borders are visible', () => {
    expect(contrast(colours['field'], colours['paper'])).toBeGreaterThanOrEqual(3);
  });
});

// Pictures from the shop may hold any colour, so text is never set on them: every frame that carries
// text over a backdrop is painted with the page's own paper, whose contrast is checked above.
it.each(['.shell .shell-content', '.feed.shell :is(.feed-rail, .feed-tabs)'])(
  '%s lies on plain paper over a background picture',
  (frame) => {
    const rules = readFileSync('src/styles/backdrop.css', 'utf8');
    const block = rules.split(`html[data-backdrop] ${frame} {`)[1]?.split('}')[0];
    expect(block).toContain('background: var(--paper);');
  },
);

it('the dark theme is the same whether chosen or taken from the system', () => {
  expect(Object.keys(palette(1))).toEqual(Object.keys(palette(0)));
  expect(palette(2)).toEqual(palette(1));
});

// A sheet from the shop repaints the field with its own dark ink. At night every one of those
// colours has to go back to the theme's, or the text stays dark on a dark sheet.
it('writing paper gives back every colour it takes when the theme is dark', () => {
  const rules = readFileSync('src/features/economy/paper.css', 'utf8');
  const names = (block = '') => [...block.matchAll(/(--[\w-]+):/g)].map(([, name]) => name);
  const taken = names(rules.split('.paper-sample {')[1]?.split('}')[0]).filter(
    (name) => !['--line', '--rule-at', '--surface'].includes(name ?? ''),
  );
  const given = [...rules.matchAll(/\.writing-paper \{([^{}]*--paper: inherit;[^{}]*)\}/g)];

  expect(given).toHaveLength(2);
  for (const [, block] of given) expect(names(block)).toEqual(expect.arrayContaining(taken));
});
