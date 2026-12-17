import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { VEIL } from '@/features/economy/backgrounds';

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

/** The paper veil laid over the worst pixel a picture can hold: black on light, white on dark. */
function veiled(paper = '', worst: number, veil: number): string {
  return `#${[1, 3, 5]
    .map((at) => {
      const channel = parseInt(paper.slice(at, at + 2), 16);
      return Math.round((channel * veil + worst * (100 - veil)) / 100)
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
}

describe.each([
  ['light', palette(0), 0],
  ['dark', palette(1), 255],
])('%s text over a background picture', (_, colours, worst) => {
  it.each(['ink', 'ink-quiet'])('%s stays readable', (name) => {
    for (const veil of [VEIL.art, VEIL.image])
      expect(contrast(colours[name], veiled(colours['paper'], worst, veil))).toBeGreaterThanOrEqual(
        4.5,
      );
  });
});

it('the dark theme is the same whether chosen or taken from the system', () => {
  expect(Object.keys(palette(1))).toEqual(Object.keys(palette(0)));
  expect(palette(2)).toEqual(palette(1));
});
