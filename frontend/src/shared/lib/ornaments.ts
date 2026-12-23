/*
 * The ornaments that part a text, in place of a bare «***». Each one is stored as its own line of signs,
 * so the server, the word counts and every excerpt read it as it is: a line holding only these signs is
 * drawn as the ornament. Spaces inside the line do not matter.
 */

export const ORNAMENTS = [
  { id: 'stars', sign: '* * *', name: 'Три зірки' },
  { id: 'asterism', sign: '⁂', name: 'Сузірʼя' },
  { id: 'vine', sign: '~ ❧ ~', name: 'Лоза' },
  { id: 'heart', sign: '❦', name: 'Серцелист' },
  { id: 'wave', sign: '≈ ≈ ≈', name: 'Хвиля' },
  { id: 'curl', sign: '∽ ∗ ∽', name: 'Завиток' },
  { id: 'moon', sign: '☾ ✦ ☽', name: 'Місячна ніч' },
  { id: 'bloom', sign: '✿ ❀ ✿', name: 'Цвіт' },
  { id: 'snow', sign: '❄ ❅ ❄', name: 'Снігопад' },
  { id: 'spark', sign: '✧ ✦ ✧', name: 'Іскри' },
] as const;

export type Ornament = (typeof ORNAMENTS)[number];
export type OrnamentId = Ornament['id'];

// Phones may add the invisible «draw me as emoji» sign after ❄ and the like.
const bare = (line: string) => line.replace(/[\s\uFE0E\uFE0F]+/g, '');

const BY_SIGN = new Map<string, Ornament>(ORNAMENTS.map((one) => [bare(one.sign), one]));

/** The text cut at its ornament lines; an ornament takes its own line break with it. */
export function splitOrnaments(text: string): (string | Ornament)[] {
  const out: (string | Ornament)[] = [];
  let from = 0;
  for (const found of text.matchAll(/^[^\n]+$/gm)) {
    const ornament = BY_SIGN.get(bare(found[0]));
    if (!ornament) continue;
    if (found.index > from) out.push(text.slice(from, found.index));
    out.push(ornament);
    from = found.index + found[0].length + 1;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** The words without the ornaments between them, for counting. */
export function withoutOrnaments(text: string): string {
  return splitOrnaments(text)
    .filter((part) => typeof part === 'string')
    .join('');
}

/** Sets the ornament on a line of its own at the given place, with air above and below. */
export function placeOrnament(value: string, start: number, end: number, sign: string) {
  const before = value.slice(0, start).replace(/\s+$/, '');
  // Only empty lines go: the indent of the next verse stays.
  const after = value.slice(end).replace(/^(?:[ \t]*\n)+/, '');
  const head = `${before}${before ? '\n\n' : ''}${sign}\n\n`;
  return { value: head + after, start: head.length, end: head.length };
}
