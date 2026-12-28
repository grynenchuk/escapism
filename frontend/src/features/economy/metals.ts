/*
 * The metals of avatar emblems: silver, and for Premium a pale champagne gold, since a yellow one
 * looks like an emoji.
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
