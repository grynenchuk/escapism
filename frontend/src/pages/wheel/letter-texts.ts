import first from './letters/first';
import home from './letters/home';
import nature from './letters/nature';
import night from './letters/night';
import roads from './letters/roads';
import words from './letters/words';

/** The verses in the envelopes beside the wheel: a year of them, nine on show each day. */
export interface Letter {
  title: string;
  lines: string[];
  from: string;
}

/** Blocks parted by an empty line: a title, the verse and, last, who it is from. */
function parse(text: string): Letter[] {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      const [title = '', ...lines] = block.split('\n');
      const from = lines.pop() ?? '';
      return { title, lines, from };
    });
}

export const LETTERS: Letter[] = [first, home, roads, nature, words, night].flatMap(parse);

/** How many envelopes there are (Envelope.tsx). */
const ENVELOPES = 9;

/**
 * The letters of the day that ends at `nextReset`, in the order of the envelopes: every day takes
 * the next nine, going round the whole list. The day is the server's, not the reader's clock.
 */
export function lettersOfDay(nextReset: string): Letter[] {
  // The server's midnight is a few hours off the UTC one, so rounding gives one number per day.
  const day = Math.round(Date.parse(nextReset) / 86_400_000);
  return Array.from(
    { length: ENVELOPES },
    (_, at) => LETTERS[(day * ENVELOPES + at) % LETTERS.length] as Letter,
  );
}
