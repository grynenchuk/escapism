import { type CSSProperties, Fragment } from 'react';

// Letters as people see them, so that ї or й with a combining mark stays one letter.
const graphemes = new Intl.Segmenter('uk', { granularity: 'grapheme' });

const CHAR_MS = 26;
const LINE_MS = 260;

export function letters(text: string): string[] {
  return Array.from(graphemes.segment(text), ({ segment }) => segment);
}

/** When each letter appears, and when the whole text has been written. */
export function schedule(text: string): {
  lines: { char: string; at: number }[][][];
  total: number;
} {
  let at = 0;
  const lines = text.split('\n').map((line, row) => {
    if (row > 0) at += LINE_MS;
    return line.split(' ').map((word) =>
      letters(word).map((char) => {
        const letter = { char, at };
        at += CHAR_MS;
        return letter;
      }),
    );
  });
  return { lines, total: at };
}

export function timing(ms: number): CSSProperties {
  return { '--at': `${String(Math.round(ms))}ms` } as CSSProperties;
}

/** Text written letter by letter. The letters are for the eye only; a screen reader gets the plain text. */
export function InkedText({ text }: { text: string }) {
  return (
    <>
      <span aria-hidden="true">
        {schedule(text).lines.map((words, row) => (
          <span key={row} className="home-verse">
            {words.map((word, column) => (
              <Fragment key={column}>
                {column > 0 ? ' ' : null}
                <span className="home-word-ink">
                  {word.map((letter, at) => (
                    <span key={at} className="home-letter" style={timing(letter.at)}>
                      {letter.char}
                    </span>
                  ))}
                </span>
              </Fragment>
            ))}
          </span>
        ))}
      </span>
      <span className="sr-only">{text}</span>
    </>
  );
}

/** The stroke of an editor's pen, placed inside an element with the class `home-pen`. */
export function PenLine() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 14"
      preserveAspectRatio="none"
      className="home-pen-line"
    >
      <path d="M2 9 C 40 3, 80 12, 120 6 S 180 4, 198 8" pathLength="1" />
    </svg>
  );
}
