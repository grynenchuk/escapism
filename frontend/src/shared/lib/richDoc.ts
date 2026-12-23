/*
 * The text of a field as it is seen: lines of words with their marks, without the signs that stand for
 * them in storage. `decode` reads stored text into lines, `encode` writes lines back; both say where
 * every visible character sits in the stored text, so the caret can be told in either.
 */

import { ADDRESS, LABELLED, type Mark, MARKS, masked, PAIR, trimmed } from './rich';

/** The marks in the order they nest; code is innermost, as nothing is read inside it. */
export const ORDER: Mark[] = ['spoiler', 'bold', 'italic', 'underline', 'strike', 'mono'];

export const bit = (mark: Mark) => 1 << ORDER.indexOf(mark);

export interface Run {
  text: string;
  /** Bits of `ORDER`. */
  marks: number;
  /** The address behind words that are a link. */
  href?: string | undefined;
}

export interface Line {
  quote: boolean;
  runs: Run[];
}

export interface Stored {
  value: string;
  /** For every visible character, line breaks included, its place in `value`. */
  at: number[];
}

const OF_SIGN = Object.fromEntries(Object.entries(MARKS).map(([mark, sign]) => [sign, mark]));

/** Appends a run, joined with the one before if they look the same. */
function push(runs: Run[], run: Run) {
  if (!run.text) return;
  const last = runs[runs.length - 1];
  if (last && last.marks === run.marks && last.href === run.href) last.text += run.text;
  else runs.push({ ...run });
}

/** The words of `text` with their marks; `from` is where each piece starts in `text`. */
function inline(
  text: string,
  base: number,
  marks: number,
  href: string | undefined,
  out: (Run & { from: number })[],
) {
  let done = 0;
  const words = (to: number) => {
    if (to > done) out.push({ text: text.slice(done, to), marks, href, from: base + done });
  };
  for (;;) {
    const rest = text.slice(done);
    const found = PAIR.exec(masked(rest));
    const labelled = LABELLED.exec(rest);
    const address = ADDRESS.exec(rest);
    const first = Math.min(
      found?.index ?? Infinity,
      labelled?.index ?? Infinity,
      address?.index ?? Infinity,
    );
    if (first === Infinity) break;
    words(done + first);
    const start = done + first;
    if (labelled?.index === first) {
      const [whole, label = '', to = ''] = labelled;
      inline(label, base + start + 1, marks, to, out);
      done = start + whole.length;
    } else if (address?.index === first) {
      const link = trimmed(address[0]);
      out.push({ text: link, marks, href, from: base + start });
      done = start + link.length;
    } else if (found) {
      const [whole, sign = ''] = found;
      const inner = text.slice(start + sign.length, start + whole.length - sign.length);
      const mark = OF_SIGN[sign] as Mark;
      const place = base + start + sign.length;
      if (mark === 'mono') out.push({ text: inner, marks: marks | bit(mark), href, from: place });
      else inline(inner, place, marks | bit(mark), href, out);
      done = start + whole.length;
    }
  }
  words(text.length);
}

export function decode(value: string): { lines: Line[]; at: number[] } {
  const lines: Line[] = [];
  const at: number[] = [];
  const stored = value.split('\n');
  const quoted = (line: string) => /^>(?: |$)/.test(line);
  let offset = 0;
  // Marks may run over several lines, but not out of a quote or into one.
  for (let first = 0; first < stored.length;) {
    const quote = quoted(stored[first] ?? '');
    let text = '';
    const places: number[] = [];
    let next = first;
    for (; next < stored.length && quoted(stored[next] ?? '') === quote; next += 1) {
      const line = stored[next] ?? '';
      const skip = quote ? (/^> ?/.exec(line)?.[0].length ?? 0) : 0;
      if (next > first) {
        places.push(offset - 1);
        text += '\n';
      }
      for (let i = skip; i < line.length; i += 1) places.push(offset + i);
      text += line.slice(skip);
      offset += line.length + 1;
    }
    const runs: (Run & { from: number })[] = [];
    inline(text, 0, 0, undefined, runs);
    // The break between this block and the one before.
    if (lines.length) at.push(offsetOfBreak(stored, first));
    let line: Line = { quote, runs: [] };
    lines.push(line);
    for (const run of runs) {
      for (let i = 0; i < run.text.length; i += 1) at.push(places[run.from + i] ?? value.length);
      run.text.split('\n').forEach((part, index) => {
        if (index) {
          line = { quote, runs: [] };
          lines.push(line);
        }
        push(line.runs, { text: part, marks: run.marks, href: run.href });
      });
    }
    first = next;
  }
  return { lines, at };
}

function offsetOfBreak(stored: string[], line: number): number {
  let offset = 0;
  for (let i = 0; i < line; i += 1) offset += (stored[i]?.length ?? 0) + 1;
  return offset - 1;
}

interface Piece extends Run {
  space: boolean;
}

/** One block of lines of the same kind, written with its signs. */
function write(lines: Line[], start: number, at: number[]): string {
  const pieces: Piece[] = [];
  lines.forEach((line, index) => {
    if (index) pieces.push({ text: '\n', marks: 0, space: true });
    for (const run of line.runs)
      for (const text of run.text.split(/(\s+)/))
        if (text)
          pieces.push({
            text,
            marks: run.marks,
            // Square brackets would break a link apart.
            href: /[[\]]/.test(text) ? undefined : run.href,
            space: /^\s+$/.test(text),
          });
  });
  // A mark must hug its words: a space carries it only between two words that do.
  let before: Piece | undefined;
  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i] as Piece;
    if (!piece.space) {
      before = piece;
      continue;
    }
    const after = pieces.slice(i + 1).find((one) => !one.space);
    piece.marks = (before?.marks ?? 0) & (after?.marks ?? 0);
    piece.href =
      !piece.text.includes('\n') && before?.href === after?.href ? before?.href : undefined;
  }

  let out = '';
  // What is open, outermost first: a mark's name, or the address of a link.
  const open: string[] = [];
  const closing = (key: string) => (key in MARKS ? MARKS[key as Mark] : `](${key.slice(1)})`);
  const wants = (piece: Piece, key: string) =>
    key in MARKS ? (piece.marks & bit(key as Mark)) !== 0 : key === `@${piece.href ?? ''}`;
  const lasts = (from: number, key: string) => {
    let to = from;
    while (to < pieces.length && wants(pieces[to] as Piece, key)) to += 1;
    return to - from;
  };
  pieces.forEach((piece, index) => {
    let keep = open.findIndex((key) => !wants(piece, key));
    if (keep < 0) keep = open.length;
    const needed = [
      ...(piece.href ? [`@${piece.href}`] : []),
      ...ORDER.filter((mark) => piece.marks & bit(mark)),
    ].filter((key) => !open.slice(0, keep).includes(key));
    // Code is innermost: it closes before anything opens inside it.
    const code = open.indexOf('mono');
    if (needed.length && code >= 0 && code < keep) {
      keep = code;
      needed.push('mono');
    }
    while (open.length > keep) out += closing(open.pop() as string);
    needed
      .sort(
        (a, b) => Number(a === 'mono') - Number(b === 'mono') || lasts(index, b) - lasts(index, a),
      )
      .forEach((key) => {
        out += key in MARKS ? MARKS[key as Mark] : '[';
        open.push(key);
      });
    for (let i = 0; i < piece.text.length; i += 1) at.push(start + out.length + i);
    out += piece.text;
  });
  while (open.length) out += closing(open.pop() as string);
  return out;
}

export function encode(lines: Line[]): Stored {
  let value = '';
  const at: number[] = [];
  for (let first = 0; first < lines.length;) {
    const quote = lines[first]?.quote ?? false;
    let next = first;
    while (next < lines.length && lines[next]?.quote === quote) next += 1;
    if (first) {
      at.push(value.length);
      value += '\n';
    }
    const places: number[] = [];
    const text = write(lines.slice(first, next), 0, places);
    if (quote) {
      // Every line of a quote begins with its sign; the places move along.
      const marked = text.split('\n').map((line) => `> ${line}`);
      let line = 0;
      let seen = text.indexOf('\n');
      for (const place of places) {
        while (seen >= 0 && place > seen) {
          line += 1;
          seen = text.indexOf('\n', seen + 1);
        }
        at.push(value.length + place + 2 * (line + 1));
      }
      value += marked.join('\n');
    } else {
      for (const place of places) at.push(value.length + place);
      value += text;
    }
    first = next;
  }
  return { value, at };
}

export function length(lines: Line[]): number {
  return lines.reduce(
    (sum, line) => sum + line.runs.reduce((n, run) => n + run.text.length, 0),
    Math.max(lines.length - 1, 0),
  );
}

/** The lines from one visible character to another. */
export function slice(lines: Line[], from: number, to: number): Line[] {
  const out: Line[] = [];
  let at = 0;
  for (const line of lines) {
    const size = length([line]);
    if (at + size >= from && at <= to) {
      const part: Line = { quote: line.quote, runs: [] };
      let seen = at;
      for (const run of line.runs) {
        const a = Math.max(from - seen, 0);
        const b = Math.min(to - seen, run.text.length);
        if (b > a) push(part.runs, { ...run, text: run.text.slice(a, b) });
        seen += run.text.length;
      }
      out.push(part);
    }
    at += size + 1;
  }
  return out.length ? out : [{ quote: false, runs: [] }];
}

/** Puts `middle` in place of what stands between two visible characters. */
export function replace(lines: Line[], from: number, to: number, middle: Line[]): Line[] {
  const parts = [slice(lines, 0, from), middle, slice(lines, to, length(lines))];
  return parts.reduce<Line[]>((all, part) => {
    const [head, ...tail] = part;
    const last = all[all.length - 1];
    if (!last || !head) return all.concat(part);
    const joined: Line = {
      // An empty line takes the kind of what joins it.
      quote: length([last]) ? last.quote : head.quote,
      runs: last.runs.map((run) => ({ ...run })),
    };
    head.runs.forEach((run) => {
      push(joined.runs, run);
    });
    return [...all.slice(0, -1), joined, ...tail];
  }, []);
}

/** Gives the mark to the chosen words, or takes it off if all of them have it. */
export function toggle(lines: Line[], from: number, to: number, mark: Mark): Line[] {
  const chosen = slice(lines, from, to);
  const flag = bit(mark);
  const off = chosen.every((line) =>
    line.runs.every((run) => !run.text.trim() || run.marks & flag),
  );
  const next = chosen.map((line) => ({
    quote: line.quote,
    runs: line.runs.map((run) => ({ ...run, marks: off ? run.marks & ~flag : run.marks | flag })),
  }));
  return replace(lines, from, to, next);
}

/** Makes the chosen lines a quote, or plain lines again. */
export function quote(lines: Line[], from: number, to: number): Line[] {
  let at = 0;
  const picked = lines.map((line) => {
    const start = at;
    at += length([line]) + 1;
    return start <= to && at - 1 >= from;
  });
  const off = lines.every((line, index) => !picked[index] || line.quote);
  return lines.map((line, index) => (picked[index] ? { ...line, quote: !off } : line));
}

/** A style that can be taken off a whole stretch of text. */
export type Style = Mark | 'quote' | 'link';

/**
 * Takes the styles off the whole stretch around the visible character at `index`: the marked words with
 * all their neighbours, the link, or the lines of the quote.
 */
export function unmark(lines: Line[], index: number, styles: Style[]): Line[] {
  let next = lines;
  for (const style of styles) {
    // Every character of the text in turn; a line break belongs to no run.
    const chars: (Run | undefined)[] = [];
    const rows: number[] = [];
    next.forEach((line, row) => {
      if (row) {
        chars.push(undefined);
        rows.push(row - 1);
      }
      for (const run of line.runs)
        for (let i = 0; i < run.text.length; i += 1) {
          chars.push(run);
          rows.push(row);
        }
    });
    if (style === 'quote') {
      const at = rows[index] ?? next.length - 1;
      let first = at;
      let end = at;
      while (next[first - 1]?.quote) first -= 1;
      while (next[end + 1]?.quote) end += 1;
      next = next.map((line, row) =>
        row >= first && row <= end ? { ...line, quote: false } : line,
      );
      continue;
    }
    const href = chars[index]?.href;
    const has = (run: Run | undefined) =>
      run !== undefined &&
      (style === 'link' ? href !== undefined && run.href === href : (run.marks & bit(style)) !== 0);
    if (!has(chars[index])) continue;
    // Over a line break the stretch goes on if the next line carries it too.
    const goes = (i: number, step: number) =>
      has(chars[i]) || (i >= 0 && i < chars.length && !chars[i] && has(chars[i + step]));
    let from = index;
    let to = index + 1;
    while (goes(from - 1, -1)) from -= 1;
    while (goes(to, 1)) to += 1;
    const part = slice(next, from, to).map((line) => ({
      quote: line.quote,
      runs: line.runs.map((run) =>
        style === 'link' ? { ...run, href: undefined } : { ...run, marks: run.marks & ~bit(style) },
      ),
    }));
    next = replace(next, from, to, part);
  }
  return next;
}
