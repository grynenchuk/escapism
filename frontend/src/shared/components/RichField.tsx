/*
 * A text field that shows marked text as it will be read: bold is bold, with no signs around it. Its
 * value is the stored text with the signs, and it answers like a textarea (`value`, `selectionStart`,
 * `setSelectionRange`), so whatever works with a textarea works with it.
 *
 * The browser types into it by itself, so that phone keyboards behave; only line breaks, pasting and
 * changes across several lines are made here.
 */

import './ornament.css';
import './rich-text.css';

import { type HTMLAttributes, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

import type { Mark } from '@/shared/lib/rich';
import { OrnamentArt } from '@/shared/components/Ornament';
import { ORNAMENTS, splitOrnaments } from '@/shared/lib/ornaments';
import {
  bit,
  decode,
  encode,
  length,
  type Line,
  ORDER,
  quote,
  replace,
  type Run,
  slice,
  type Stored,
  type Style,
  toggle,
  unmark,
} from '@/shared/lib/richDoc';

export interface RichFieldElement extends HTMLDivElement {
  value: string;
  maxLength: number;
  readonly selectionStart: number;
  readonly selectionEnd: number;
  /** The chosen words as they are seen. */
  readonly selectedText: string;
  setSelectionRange: (start: number, end: number) => void;
  toggleMark: (kind: Mark | 'quote') => void;
  /** The marked words or the quote that `target` belongs to, with their styles. */
  stylesAt: (target: Node) => { node: HTMLElement; styles: Style[] } | null;
  unmark: (node: HTMLElement, styles: Style[]) => void;
  /** The styles all the chosen words have, or the ones the next typed word will have. */
  activeStyles: () => Style[];
}

const BLOCK = /^(?:DIV|P|LI|BLOCKQUOTE|H[1-6])$/;
/** The clipboard keeps the marks for pasting back into a field. */
const CLIP = 'application/x-escapism';

function draw(root: HTMLElement, lines: Line[]) {
  const page = document.createDocumentFragment();
  for (const line of lines) {
    const row = document.createElement('div');
    if (line.quote) row.dataset.quote = '';
    for (const run of line.runs) {
      if (!run.marks && !run.href) {
        row.append(run.text);
        continue;
      }
      const span = document.createElement('span');
      span.dataset.marks = ORDER.filter((mark) => run.marks & bit(mark)).join(' ');
      if (run.href) span.dataset.href = run.href;
      span.textContent = run.text;
      row.append(span);
    }
    if (!row.firstChild) row.append(document.createElement('br'));
    page.append(row);
  }
  // An empty field has no line of its own yet: the browser would type beside it, not into it.
  const empty = length(lines) === 0 && !lines.some((line) => line.quote);
  root.replaceChildren(...(empty ? [] : [page]));
  mark(root, lines);
}

function mark(root: HTMLElement, lines: Line[]) {
  root.toggleAttribute('data-empty', length(lines) === 0 && !lines.some((line) => line.quote));
  for (const row of root.children) {
    const [part, rest] = splitOrnaments(row.textContent);
    if (typeof part === 'object' && !rest) row.setAttribute('data-orn', part.id);
    else row.removeAttribute('data-orn');
  }
}

interface Place {
  node: Node;
  offset: number;
}

/**
 * What stands in the field now. Tells how many visible characters come before each of `points`, and
 * finds the place in the page of each of `wanted`.
 */
function read(root: HTMLElement, points: Place[] = [], wanted: number[] = []) {
  const lines: Line[] = [];
  const indexes = points.map(() => -1);
  const places: (Place | undefined)[] = wanted.map(() => undefined);
  let line: Line | undefined;
  let count = 0;
  const open = (quoted: boolean) => {
    if (lines.length) count += 1;
    line = { quote: quoted, runs: [] };
    lines.push(line);
  };
  const hit = (node: Node, offset: number, extra = 0) => {
    points.forEach((point, i) => {
      if (point.node === node && point.offset === offset) indexes[i] = count + extra;
    });
  };
  const seek = (node: Node, offset: number, size: number) => {
    wanted.forEach((index, i) => {
      if (!places[i] && index >= count && index <= count + size)
        places[i] = { node, offset: offset + index - count };
    });
  };
  const walk = (parent: Node, marks: number, href: string | undefined, quoted: boolean) => {
    const children = [...parent.childNodes];
    children.forEach((node, at) => {
      hit(parent, at);
      if (node instanceof Text) {
        if (!line) open(quoted);
        const text = node.data.replace(/\u00a0/g, ' ');
        points.forEach((point, i) => {
          if (point.node === node) indexes[i] = count + point.offset;
        });
        seek(node, 0, text.length);
        // A break typed by the browser itself starts a line too.
        text.split('\n').forEach((part, index) => {
          if (index) open(quoted);
          if (part) line?.runs.push({ text: part, marks, href });
          count += part.length;
        });
        return;
      }
      if (!(node instanceof HTMLElement)) return;
      if (node.tagName === 'BR') {
        if (!line) open(quoted);
        seek(parent, at, 0);
        // The last break of a line only holds its place.
        if (children.slice(at + 1).some((next) => next.textContent !== '')) open(quoted);
        return;
      }
      const block = BLOCK.test(node.tagName);
      const inside = block ? node.dataset.quote !== undefined : quoted;
      if (block) open(inside);
      let flags = marks;
      for (const name of node.dataset.marks?.split(' ') ?? []) if (name) flags |= bit(name as Mark);
      walk(node, flags, node.dataset.href ?? href, inside);
      hit(node, node.childNodes.length);
      if (block) line = undefined;
    });
    hit(parent, children.length);
  };
  walk(root, 0, undefined, false);
  if (!lines.length) lines.push({ quote: false, runs: [] });
  const end: Place = { node: root, offset: root.childNodes.length };
  return {
    lines,
    indexes: indexes.map((index) => (index < 0 ? count : index)),
    places: places.map((place) => place ?? end),
  };
}

/* A drawing taken out of the page loses the page's styles, so it carries its own. */
const INK =
  '<style>*{fill:none;stroke:#000;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round}' +
  '.orn-fill{fill:#000;stroke:none}</style>';

/** Gives the field each ornament's drawing as a picture, for its lines that hold the signs. */
function lend(el: HTMLElement, drawings: HTMLElement) {
  ORNAMENTS.forEach(({ id }, at) => {
    const art = drawings.children[at];
    if (!art) return;
    const svg = new XMLSerializer().serializeToString(art).replace('>', `>${INK}`);
    el.style.setProperty(`--orn-${id}`, `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  });
}

/** Turns the element into a field. Returns what the component needs of it. */
function equip(el: RichFieldElement, changed: (value: string) => void) {
  let state: Stored = { value: '', at: [] };
  // The chosen characters, remembered while the focus is elsewhere.
  let last: [number, number] = [0, 0];
  // Marks switched on or off at the caret, for what is typed next.
  let pending: { at: number; marks: number } | null = null;
  let composing = false;
  const history: { value: string; caret: number }[] = [];
  let undone: { value: string; caret: number }[] = [];
  let typed = 0;

  const points = (range: AbstractRange): [number, number] => {
    const found = read(el, [
      { node: range.startContainer, offset: range.startOffset },
      { node: range.endContainer, offset: range.endOffset },
    ]).indexes;
    return [found[0] ?? 0, found[1] ?? 0];
  };
  const selected = (): [number, number] => {
    const selection = window.getSelection();
    if (selection?.rangeCount) {
      const range = selection.getRangeAt(0);
      if (el.contains(range.startContainer) && el.contains(range.endContainer))
        last = points(range);
    }
    return last;
  };
  const choose = (from: number, to: number) => {
    last = [from, to];
    const [a, b] = read(el, [], [from, to]).places;
    const selection = window.getSelection();
    if (a && b) selection?.setBaseAndExtent(a.node, a.offset, b.node, b.offset);
  };

  /** Where a visible character is in the stored text: before it, or right after the one before. */
  const place = (index: number, after: boolean) => {
    const before = state.at[index - 1];
    if (after && before !== undefined && state.value[before] !== '\n') return before + 1;
    return state.at[index] ?? (before === undefined ? state.value.length : before + 1);
  };
  const found = (position: number) => {
    const index = state.at.findIndex((at) => at >= position);
    return index < 0 ? state.at.length : index;
  };

  const show = (value: string) => {
    const { lines, at } = decode(value);
    state = { value, at };
    pending = null;
    draw(el, lines);
  };

  const remember = (merge: boolean) => {
    const now = Date.now();
    if (!merge || now - typed > 600) history.push({ value: state.value, caret: last[1] });
    if (history.length > 100) history.shift();
    typed = merge ? now : 0;
    undone = [];
  };

  /** Takes what the lines say as the new value. */
  const take = (lines: Line[], caret: [number, number], redraw: boolean, merge = false) => {
    const next = encode(lines);
    if (
      el.maxLength > 0 &&
      next.value.length > el.maxLength &&
      next.value.length > state.value.length
    ) {
      show(state.value);
      choose(last[1], last[1]);
      return;
    }
    if (next.value !== state.value) remember(merge);
    state = next;
    if (redraw) {
      draw(el, lines);
      choose(...caret);
    } else mark(el, lines);
    changed(next.value);
    // For those who watch the selection: the toolbar, the suggestions of names.
    el.dispatchEvent(new Event('select'));
  };

  const put = (from: number, to: number, middle: Line[]) => {
    const lines = replace(read(el).lines, from, to, middle);
    const caret = from + length(middle);
    take(lines, [caret, caret], true);
  };
  const words = (text: string, marks = 0): Line[] =>
    text.split(/\r\n?|\n/).map((part) => ({
      quote: false,
      runs: part ? [{ text: part, marks }] : [],
    }));

  const back = (from: typeof history, to: typeof history) => {
    const step = from.pop();
    if (!step) return;
    to.push({ value: state.value, caret: selected()[1] });
    show(step.value);
    choose(step.caret, step.caret);
    typed = 0;
    changed(step.value);
  };

  const lineAt = (lines: Line[], index: number) => {
    let start = 0;
    for (const line of lines) {
      const end = start + length([line]);
      if (index <= end) return { line, start, end };
      start = end + 1;
    }
    return { line: lines[lines.length - 1] as Line, start, end: start };
  };

  const enter = () => {
    const [from, to] = selected();
    const lines = read(el).lines;
    const { line, start, end } = lineAt(lines, from);
    // Enter on an empty line of a quote leaves the quote.
    if (line.quote && start === end && from === to) {
      take(quote(lines, from, to), [from, from], true);
      return;
    }
    const next = replace(lines, from, to, words('\n'));
    if (line.quote) lineAt(next, from + 1).line.quote = true;
    take(next, [from + 1, from + 1], true);
  };

  const before = (event: InputEvent) => {
    const type = event.inputType;
    if (type.startsWith('format')) {
      event.preventDefault();
      return;
    }
    if (type === 'historyUndo' || type === 'historyRedo') {
      event.preventDefault();
      if (type === 'historyUndo') back(history, undone);
      else back(undone, history);
      return;
    }
    if (type === 'insertParagraph' || type === 'insertLineBreak') {
      event.preventDefault();
      enter();
      return;
    }
    if (composing || type === 'insertCompositionText') return;
    if (type === 'insertFromPaste' || type === 'insertFromDrop') {
      event.preventDefault();
      return;
    }
    const [from, to] = selected();
    const target = 'getTargetRanges' in event ? event.getTargetRanges()[0] : undefined;
    const [a, b] = target ? points(target) : [from, to];
    if (type === 'insertText' && pending && pending.at === from && from === to && event.data) {
      event.preventDefault();
      const { marks } = pending;
      pending = null;
      put(from, to, words(event.data, marks));
      return;
    }
    const lines = read(el).lines;
    if (lineAt(lines, a).start !== lineAt(lines, b).start) {
      // The browser would join the lines its own way and lose their marks.
      event.preventDefault();
      put(a, b, words(type.startsWith('delete') ? '' : (event.data ?? '')));
    } else if (type === 'deleteContentBackward' && a === b) {
      const { line, start } = lineAt(lines, a);
      if (a === start && line.quote) {
        event.preventDefault();
        take(quote(lines, a, a), [a, a], true);
      }
    }
  };

  const input = () => {
    if (composing) return;
    selected();
    take(read(el).lines, last, false, true);
  };

  const paste = (event: ClipboardEvent) => {
    event.preventDefault();
    const marked = event.clipboardData?.getData(CLIP);
    const text = marked || event.clipboardData?.getData('text/plain') || '';
    if (!text) return;
    const [from, to] = selected();
    put(from, to, decode(text.replace(/\r\n?/g, '\n')).lines);
  };
  const copy = (event: ClipboardEvent) => {
    const [from, to] = selected();
    if (from === to || !event.clipboardData) return;
    event.preventDefault();
    const part = slice(read(el).lines, from, to);
    const seen = part.map((line) => line.runs.map((run: Run) => run.text).join('')).join('\n');
    event.clipboardData.setData('text/plain', seen);
    event.clipboardData.setData(CLIP, encode(part).value);
    if (event.type === 'cut') put(from, to, words(''));
  };

  const key = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const redo = event.code === 'KeyY' || (event.code === 'KeyZ' && event.shiftKey);
    if (!redo && event.code !== 'KeyZ') return;
    event.preventDefault();
    if (redo) back(undone, history);
    else back(history, undone);
  };

  const stylesAt = (target: Node) => {
    const from = target instanceof Element ? target : target.parentElement;
    if (!from || !el.contains(from)) return null;
    const words = from.closest<HTMLElement>('[data-marks], [data-href]');
    const row = from.closest<HTMLElement>('[data-quote]');
    const node = words ?? row;
    if (!node) return null;
    const styles = (words?.dataset.marks?.split(' ').filter(Boolean) ?? []) as Style[];
    if (words?.dataset.href) styles.push('link');
    if (row) styles.push('quote');
    return { node, styles };
  };

  const activeStyles = (): Style[] => {
    const [from, to] = selected();
    const lines = read(el).lines;
    const styles: Style[] = [];
    let marks: number;
    if (from === to)
      marks =
        pending?.at === from
          ? pending.marks
          : (slice(lines, Math.max(from - 1, 0), from)[0]?.runs[0]?.marks ?? 0);
    else {
      const runs = slice(lines, from, to).flatMap((line) => line.runs);
      marks = runs.length ? runs.reduce((all, run) => all & run.marks, ~0) : 0;
    }
    styles.push(...ORDER.filter((mark) => marks & bit(mark)));
    if (slice(lines, from, to).every((line) => line.quote)) styles.push('quote');
    return styles;
  };

  Object.defineProperties(el, {
    activeStyles: { configurable: true, value: activeStyles },
    stylesAt: { configurable: true, value: stylesAt },
    unmark: {
      configurable: true,
      value: (node: HTMLElement, styles: Style[]) => {
        const [index = 0] = read(el, [{ node: node.firstChild ?? node, offset: 0 }]).indexes;
        const lines = unmark(read(el).lines, index, styles);
        const caret = last;
        el.focus();
        take(lines, caret, true);
      },
    },
    value: { configurable: true, get: () => state.value },
    maxLength: { configurable: true, writable: true, value: -1 },
    selectionStart: {
      configurable: true,
      get: () => {
        const [from, to] = selected();
        return place(from, from === to);
      },
    },
    selectionEnd: { configurable: true, get: () => place(selected()[1], true) },
    selectedText: {
      configurable: true,
      get: () => {
        const [from, to] = selected();
        return slice(read(el).lines, from, to)
          .map((line) => line.runs.map((run) => run.text).join(''))
          .join('\n');
      },
    },
    setSelectionRange: {
      configurable: true,
      value: (start: number, end: number) => {
        choose(found(start), found(end));
      },
    },
    toggleMark: {
      configurable: true,
      value: (kind: Mark | 'quote') => {
        const [from, to] = selected();
        const lines = read(el).lines;
        if (kind === 'quote') take(quote(lines, from, to), [from, to], true);
        else if (from !== to) take(toggle(lines, from, to, kind), [from, to], true);
        else {
          const around = slice(lines, Math.max(from - 1, 0), from)[0]?.runs[0]?.marks ?? 0;
          const marks = pending?.at === from ? pending.marks : around;
          pending = { at: from, marks: marks ^ bit(kind) };
          el.dispatchEvent(new Event('select'));
        }
        el.focus();
      },
    },
  });

  // Phone keyboards type by composing words, which cannot be stopped on the way in: the marks switched
  // on beforehand are put on the word once it is there.
  let carried: { at: number; marks: number } | null = null;
  const started = () => {
    composing = true;
    carried = pending?.at === selected()[0] ? pending : null;
  };
  const ended = () => {
    composing = false;
    const wanted = carried;
    carried = null;
    const to = selected()[1];
    if (!wanted || to <= wanted.at) {
      input();
      return;
    }
    pending = null;
    const lines = read(el).lines;
    const marked = slice(lines, wanted.at, to).map((line) => ({
      quote: line.quote,
      runs: line.runs.map((run) => ({ ...run, marks: wanted.marks })),
    }));
    take(replace(lines, wanted.at, to, marked), [to, to], true);
  };
  el.addEventListener('beforeinput', before);
  el.addEventListener('input', input);
  el.addEventListener('compositionstart', started);
  el.addEventListener('compositionend', ended);
  el.addEventListener('paste', paste);
  el.addEventListener('copy', copy);
  el.addEventListener('cut', copy);
  el.addEventListener('keydown', key);

  show('');

  return {
    show,
    limit: (most: number) => {
      el.maxLength = most;
    },
    end: () => {
      const size = length(read(el).lines);
      choose(size, size);
    },
    stop: () => {
      el.removeEventListener('beforeinput', before);
      el.removeEventListener('input', input);
      el.removeEventListener('compositionstart', started);
      el.removeEventListener('compositionend', ended);
      el.removeEventListener('paste', paste);
      el.removeEventListener('copy', copy);
      el.removeEventListener('cut', copy);
      el.removeEventListener('keydown', key);
    },
  };
}

export function RichField({
  field,
  value,
  onChange,
  maxLength,
  placeholder,
  autoFocus = false,
  className = '',
  ...rest
}: {
  field: RefObject<RichFieldElement | null>;
  value: string;
  /** The new stored text, and the field to read the caret from. */
  onChange: (value: string, el: RichFieldElement) => void;
  maxLength?: number;
  placeholder?: string;
  autoFocus?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, 'onChange' | 'autoFocus'>) {
  const editor = useRef<ReturnType<typeof equip> | null>(null);
  const change = useRef(onChange);
  useLayoutEffect(() => {
    change.current = onChange;
  });

  // Before the effects that listen to the field, such as the toolbar's.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    const made = equip(el, (next) => {
      change.current(next, el);
    });
    editor.current = made;
    return () => {
      made.stop();
      editor.current = null;
    };
  }, [field]);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    editor.current?.limit(maxLength ?? -1);
    if (el.value === value) return;
    editor.current?.show(value);
    if (document.activeElement === el) editor.current?.end();
  }, [field, value, maxLength]);

  const drawings = useRef<HTMLDivElement>(null);
  const ornamented = splitOrnaments(value).some((part) => typeof part === 'object');
  useLayoutEffect(() => {
    if (field.current && drawings.current) lend(field.current, drawings.current);
  }, [field, ornamented]);

  useEffect(() => {
    if (!autoFocus) return;
    field.current?.focus();
    editor.current?.end();
  }, [autoFocus, field]);

  return (
    <>
      <div
        {...rest}
        ref={field}
        className={`rt-field ${className}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        tabIndex={0}
        aria-multiline="true"
        aria-placeholder={placeholder}
        data-placeholder={placeholder}
      />
      {ornamented ? (
        <div ref={drawings} hidden>
          {ORNAMENTS.map(({ id }) => (
            <OrnamentArt key={id} id={id} />
          ))}
        </div>
      ) : null}
    </>
  );
}
