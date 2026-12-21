/** A stable hue per name, kept in the cool-to-rose part of the wheel that suits the paper. */
export function hue(seed: string): number {
  let sum = 0;
  for (const char of seed) sum = (sum * 31 + char.charCodeAt(0)) % 360;
  return 200 + (sum % 160);
}
