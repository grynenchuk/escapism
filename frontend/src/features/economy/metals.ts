/*
 * The metals of badges, avatar emblems and the Premium crown. They are often worn side by side, so they are cast
 * from the same gold: a pale champagne one, since a yellow one looks like an emoji next to a name.
 * Each has a lit, a middle and a shaded tone, every one a gradient from light to dark.
 */

export type Metal = readonly (readonly [light: string, dark: string])[];

export const SILVER = [
  ['#f8f9fb', '#c3c8d1'],
  ['#b2b8c3', '#7f8693'],
  ['#7e8592', '#454b57'],
] as const satisfies Metal;

export const GOLD = [
  ['#fbf2dc', '#d9c08c'],
  ['#cdb27a', '#92733f'],
  ['#8f7142', '#4d3a1e'],
] as const satisfies Metal;

/** The same gold, half a tone deeper: the crown has no dark enamel behind it, only the page. */
export const CROWN_GOLD = [
  ['#f0deb0', '#b39154'],
  ['#c2a162', '#80612f'],
  ['#8f7142', '#4d3a1e'],
] as const satisfies Metal;
