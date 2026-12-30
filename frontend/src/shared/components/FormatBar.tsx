import './rich-text.css';

import {
  Bold,
  Code,
  EyeOff,
  Italic,
  Link2,
  type LucideIcon,
  Quote,
  Strikethrough,
  Underline,
} from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { OrnamentButton, OrnamentDrawer } from '@/shared/components/OrnamentPicker';
import type { RichFieldElement } from '@/shared/components/RichField';
import { StyleHint } from '@/shared/components/StyleHint';
import { linkAddress, type Mark, MARKS } from '@/shared/lib/rich';

type Kind = Mark | 'quote';

const TOOLS: {
  kind: Kind;
  label: string;
  Icon: LucideIcon;
  /** `KeyboardEvent.code`, so the shortcut works on the Ukrainian layout too. */
  code: string;
  shift?: boolean;
  keys: string;
}[] = [
  { kind: 'bold', label: 'Жирний', Icon: Bold, code: 'KeyB', keys: 'Ctrl+B' },
  { kind: 'italic', label: 'Курсив', Icon: Italic, code: 'KeyI', keys: 'Ctrl+I' },
  { kind: 'underline', label: 'Підкреслений', Icon: Underline, code: 'KeyU', keys: 'Ctrl+U' },
  {
    kind: 'strike',
    label: 'Закреслений',
    Icon: Strikethrough,
    code: 'KeyX',
    shift: true,
    keys: 'Ctrl+Shift+X',
  },
  {
    kind: 'mono',
    label: 'Моноширинний',
    Icon: Code,
    code: 'KeyM',
    shift: true,
    keys: 'Ctrl+Shift+M',
  },
  {
    kind: 'spoiler',
    label: 'Спойлер',
    Icon: EyeOff,
    code: 'KeyP',
    shift: true,
    keys: 'Ctrl+Shift+P',
  },
  {
    kind: 'quote',
    label: 'Цитата',
    Icon: Quote,
    code: 'Period',
    shift: true,
    keys: 'Ctrl+Shift+.',
  },
];

interface Change {
  value: string;
  start: number;
  end: number;
}

/** Puts a mark around the selection, or takes it off if it is there already. */
export function format(value: string, start: number, end: number, kind: Kind): Change {
  if (kind === 'quote') {
    const from = value.lastIndexOf('\n', start - 1) + 1;
    const found = value.indexOf('\n', end);
    const to = found === -1 ? value.length : found;
    const lines = value.slice(from, to).split('\n');
    const quoted = (line: string) => /^>(?: |$)/.test(line);
    const off = lines.every(quoted);
    // Empty lines are quoted too: that is what keeps several paragraphs in one quote.
    const next = lines
      .map((line) => (off ? line.replace(/^> ?/, '') : quoted(line) ? line : `> ${line}`))
      .join('\n');
    return {
      value: value.slice(0, from) + next + value.slice(to),
      start: from,
      end: from + next.length,
    };
  }
  const sign = MARKS[kind];
  const size = sign.length;
  // Marks hug their words, so spaces and quote signs caught by the selection stay outside.
  const ahead = /^(?:\s|> )/;
  for (;;) {
    const lead = ahead.exec(value.slice(start, end));
    if (!lead) break;
    start += lead[0].length;
  }
  while (end > start && /\s/.test(value.charAt(end - 1))) end -= 1;
  const picked = value.slice(start, end);
  // The mark may stand around the selection, with other marks between: **__words__**.
  let from = start;
  let to = end;
  for (;;) {
    if (value.slice(from - size, from) === sign && value.slice(to, to + size) === sign)
      return {
        value: value.slice(0, from - size) + value.slice(from, to) + value.slice(to + size),
        start: start - size,
        end: end - size,
      };
    const other = Object.values(MARKS).find(
      (one) => value.slice(from - one.length, from) === one && value.startsWith(one, to),
    );
    if (!other) break;
    from -= other.length;
    to += other.length;
  }
  // …or be caught by the selection itself.
  if (picked.length > size * 2 && picked.startsWith(sign) && picked.endsWith(sign))
    return {
      value: value.slice(0, start) + picked.slice(size, -size) + value.slice(end),
      start,
      end: end - size * 2,
    };
  return {
    value: value.slice(0, start) + sign + picked + sign + value.slice(end),
    start: start + size,
    end: end + size,
  };
}

/** Words that lead to an address, in place of the selection. */
export function link(
  value: string,
  start: number,
  end: number,
  words: string,
  address: string,
): Change {
  // Square brackets and line breaks would break the link apart.
  const label = words.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim() || address;
  const made = `[${label}](${address})`;
  const after = start + made.length;
  return { value: value.slice(0, start) + made + value.slice(end), start: after, end: after };
}

const touch = () => 'matchMedia' in window && window.matchMedia('(pointer: coarse)').matches;

function chosenWords(): DOMRect | null {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  return range && 'getBoundingClientRect' in range ? range.getBoundingClientRect() : null;
}

/** Room for the phone's own menu of a selection (Copy, Paste), above the words, and for its handles, below. */
const MENU = 76;
const HANDLES = 28;

/**
 * Where the bar of a phone goes: right above the keyboard, always in the same place, unless it would be
 * under the chosen words or the phone's own menu, which lies over everything. Then it stands over both.
 */
export function barTop(
  { ceiling, floor }: { ceiling: number; floor: number },
  bar: number,
  words: Pick<DOMRect, 'top' | 'bottom' | 'height'> | null,
): number {
  const top = floor - bar - 8;
  if (!words?.height || words.top >= floor || words.bottom <= ceiling) return top;
  // The phone's menu moves under the words when they are at the very top.
  const over = words.top - ceiling >= MENU;
  const busy = {
    from: over ? words.top - MENU : words.top,
    to: words.bottom + HANDLES + (over ? 0 : MENU),
  };
  if (busy.to <= top) return top;
  const above = busy.from - bar;
  if (above >= ceiling + 8) return Math.min(above, top);
  // No room beside them: then over the words themselves, on the side where the menu is not.
  return over ? top : ceiling + 8;
}

/** Puts the bar of a phone in its place. */
function dock(box: HTMLElement) {
  const view = window.visualViewport;
  const ceiling = view?.offsetTop ?? 0;
  const floor = ceiling + (view?.height ?? window.innerHeight);
  const width = view?.width ?? window.innerWidth;
  const words = chosenWords();
  const top = barTop({ ceiling, floor }, box.offsetHeight, words);
  const left = (view?.offsetLeft ?? 0) + (width - box.offsetWidth) / 2;
  // A window with a transform moves what is fixed inside it: measured from where zero really is.
  box.style.top = '0px';
  box.style.left = '0px';
  const zero = box.getBoundingClientRect();
  box.style.top = `${String(top - zero.top)}px`;
  box.style.left = `${String(left - zero.left)}px`;
}

/** Stands the floating bar above the chosen words. */
function follow(anchor: HTMLElement, box: HTMLElement) {
  const words = chosenWords();
  // Without words to stand by, it stays right above the field.
  const at = anchor.getBoundingClientRect();
  const seen = words && (words.width || words.height) ? words : at;
  // Under the words when there is no room over them.
  const over = seen.top - box.offsetHeight - 14;
  const top = (over < 8 ? seen.bottom + 14 : over) - at.top;
  const left = seen.left + seen.width / 2 - at.left - box.offsetWidth / 2;
  box.style.top = `${String(top)}px`;
  box.style.left = `${String(Math.max(0, Math.min(left, at.width - box.offsetWidth)))}px`;
}

/**
 * Buttons and shortcuts that mark the words of a `RichField`. By default the bar floats by the
 * selection and is there only while something is selected (ornaments need no selection, so their
 * button stays); `always` keeps the whole bar above the field, as the editors of long texts need. On a
 * phone the floating bar lies above the keyboard for as long as the field is written in, so a style can
 * be switched on before typing; with `row` it is instead a row of the page where the component stands,
 * so that it never covers the field of a chat.
 */
export function FormatBar({
  field,
  onChange,
  always = false,
  links = false,
  ornaments = false,
  row = false,
}: {
  field: RefObject<RichFieldElement | null>;
  onChange: (value: string) => void;
  always?: boolean;
  /** A button that makes a link with words of its own: for posts and the text of a work. */
  links?: boolean;
  /** The ornaments that part a text: for posts and works, not for comments and replies. */
  ornaments?: boolean;
  /** On a phone: a row in the flow of the page, for a field that itself stands on the keyboard. */
  row?: boolean;
}) {
  const [selected, setSelected] = useState(false);
  // The row of a phone comes with the keyboard: coming with the selection, it would move the words from
  // under the finger that is choosing them.
  const [writing, setWriting] = useState(false);
  // A phone's keyboard is up for this field.
  const [typing, setTyping] = useState(false);
  // The styles the chosen words have, as one string so that nothing is drawn again without need.
  const [active, setActive] = useState('');
  // Where the bar of a phone is drawn: over the page, or in the open window the field belongs to.
  const [layer, setLayer] = useState<Element | null>(null);
  // The link being made, with the place in the field it will take.
  const [linking, setLinking] = useState<{
    start: number;
    end: number;
    words: string;
    address: string;
    wrong?: boolean;
  } | null>(null);
  const [decorating, setDecorating] = useState(false);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });

  const put = (next: Change) => {
    const el = field.current;
    if (!el) return false;
    if (el.maxLength > 0 && next.value.length > el.maxLength) return false;
    change.current(next.value);
    // After the new value is in the field.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
    return true;
  };

  // The words chosen when a button was touched: some phones drop the selection before the click comes.
  const held = useRef<[number, number] | null>(null);
  const forget = useRef(0);
  const hold = () => {
    window.clearTimeout(forget.current);
    const el = field.current;
    held.current = el ? [el.selectionStart, el.selectionEnd] : null;
  };
  /** The finger is gone: the click, if there is one, comes right after. */
  const letGo = () => {
    forget.current = window.setTimeout(() => {
      held.current = null;
    }, 400);
  };
  const restore = () => {
    if (held.current) field.current?.setSelectionRange(...held.current);
    held.current = null;
  };

  const apply = (kind: Kind) => {
    restore();
    field.current?.toggleMark(kind);
  };

  const ask = () => {
    restore();
    const el = field.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const picked = el.selectedText;
    // A selected address is the address; anything else is the words.
    const isAddress = /^(?:https?:\/\/|www\.)\S+$/i.test(picked.trim());
    setLinking({ start, end, words: isAddress ? '' : picked, address: isAddress ? picked : '' });
  };

  const insert = () => {
    const el = field.current;
    if (!el || !linking) return;
    const address = linkAddress(linking.address);
    if (!address) {
      setLinking({ ...linking, wrong: true });
      return;
    }
    if (put(link(el.value, linking.start, linking.end, linking.words, address))) setLinking(null);
  };
  const enter = (event: ReactKeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setLinking(null);
      field.current?.focus();
    }
    if (event.key !== 'Enter') return;
    // Not the form of the post around it.
    event.preventDefault();
    insert();
  };
  const asking = useRef(ask);
  useEffect(() => {
    asking.current = ask;
  });
  const run = useRef(apply);
  useEffect(() => {
    run.current = apply;
  });

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const look = () => {
      // The bar stays while its button is touched, or there would be nothing to click.
      if (held.current) return;
      const focused = document.activeElement === el;
      const phone = touch();
      setLayer(phone && !row ? (el.closest('dialog') ?? document.body) : null);
      setWriting(phone && row && focused);
      setTyping(phone && !row && focused);
      setSelected(focused && el.selectionStart !== el.selectionEnd);
      setActive(focused ? el.activeStyles().join(' ') : '');
    };
    const key = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (links && event.code === 'KeyK' && !event.shiftKey) {
        event.preventDefault();
        asking.current();
        return;
      }
      const tool = TOOLS.find(
        (item) => item.code === event.code && (item.shift ?? false) === event.shiftKey,
      );
      if (!tool) return;
      event.preventDefault();
      run.current(tool.kind);
    };
    const events = ['select', 'keyup', 'pointerup', 'focus', 'blur', 'input'] as const;
    events.forEach((name) => {
      el.addEventListener(name, look);
    });
    document.addEventListener('selectionchange', look);
    el.addEventListener('keydown', key);
    return () => {
      events.forEach((name) => {
        el.removeEventListener(name, look);
      });
      document.removeEventListener('selectionchange', look);
      el.removeEventListener('keydown', key);
    };
  }, [field, links, row]);

  const anchor = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // On a phone the standing bar is under the phone's own menu of a selection, so this one comes too.
  const floating =
    !writing &&
    (!always || Boolean(layer)) &&
    (selected || Boolean(linking) || (typing && !always));
  const big = Boolean(layer) || writing;
  const on = active.split(' ');
  useLayoutEffect(() => {
    if (!floating || !box.current) return;
    if (layer) dock(box.current);
    // While a link is typed the selection is in its form: the bar stays where it was.
    else if (!linking && anchor.current) follow(anchor.current, box.current);
  });
  useEffect(() => {
    if (!floating || (linking && !layer)) return;
    const move = () => {
      if (!box.current) return;
      if (layer) dock(box.current);
      else if (anchor.current) follow(anchor.current, box.current);
    };
    document.addEventListener('selectionchange', move);
    // The keyboard comes and goes, and the page moves under the bar.
    const view = layer ? window.visualViewport : null;
    view?.addEventListener('resize', move);
    view?.addEventListener('scroll', move);
    if (layer) document.addEventListener('scroll', move, true);
    return () => {
      document.removeEventListener('selectionchange', move);
      view?.removeEventListener('resize', move);
      view?.removeEventListener('scroll', move);
      document.removeEventListener('scroll', move, true);
    };
  }, [floating, linking, layer]);
  const ornament = ornaments ? (
    <OrnamentButton
      open={decorating}
      onToggle={() => {
        setDecorating(!decorating);
      }}
    />
  ) : null;
  const tools = (
    <>
      {TOOLS.map(({ kind, label, Icon, keys }) => (
        <button
          key={kind}
          type="button"
          aria-label={label}
          aria-pressed={on.includes(kind)}
          title={`${label} (${keys})`}
          // The field keeps its selection and the phone its keyboard.
          onPointerDown={(event) => {
            event.preventDefault();
            hold();
          }}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onClick={() => {
            apply(kind);
          }}
        >
          <Icon aria-hidden="true" size={big ? 21 : 17} />
        </button>
      ))}
      {links ? (
        <button
          type="button"
          aria-label="Посилання в тексті"
          title="Посилання в тексті (Ctrl+K)"
          aria-expanded={Boolean(linking)}
          onPointerDown={(event) => {
            event.preventDefault();
            hold();
          }}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onClick={() => {
            if (linking) setLinking(null);
            else ask();
          }}
        >
          <Link2 aria-hidden="true" size={big ? 21 : 17} />
        </button>
      ) : null}
    </>
  );
  const form = linking ? (
    <div className="rt-linking" role="group" aria-label="Нове посилання">
      <input
        aria-label="Текст посилання"
        placeholder="Текст посилання"
        value={linking.words}
        onChange={(event) => {
          setLinking({ ...linking, words: event.target.value });
        }}
        onKeyDown={enter}
      />
      <input
        aria-label="Адреса посилання"
        placeholder="example.com або /authors/імʼя"
        inputMode="url"
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        value={linking.address}
        onChange={(event) => {
          setLinking({ ...linking, address: event.target.value, wrong: false });
        }}
        onKeyDown={enter}
      />
      <button type="button" className="sp-button" onClick={insert}>
        Вставити
      </button>
      <button
        type="button"
        className="sp-button is-quiet"
        onClick={() => {
          setLinking(null);
        }}
      >
        Скасувати
      </button>
      {linking.wrong ? (
        <p role="alert">Потрібна веб-адреса або сторінка Escapism, що починається з «/».</p>
      ) : null}
    </div>
  ) : null;
  const float = floating ? (
    <div className={`rt-float ${layer ? 'is-docked' : ''}`} ref={box}>
      <div className="rt-bar" role="toolbar" aria-label="Форматування тексту">
        {tools}
      </div>
      {form}
    </div>
  ) : null;
  return (
    <>
      {always ? (
        <>
          <div className="rt-bar" role="toolbar" aria-label="Форматування тексту">
            {tools}
            {ornament}
          </div>
          {floating ? null : form}
        </>
      ) : null}
      <div className="rt-anchor" ref={anchor}>
        {layer ? null : float}
      </div>
      {layer && float ? createPortal(float, layer) : null}
      {writing ? (
        <div className="rt-row">
          <div className="rt-bar" role="toolbar" aria-label="Форматування тексту">
            {tools}
          </div>
          {form}
        </div>
      ) : null}
      <StyleHint field={field} quiet={selected || Boolean(linking)} />
      {!always && ornament ? <div className="rt-bar">{ornament}</div> : null}
      {decorating ? (
        <OrnamentDrawer
          field={field}
          onChange={onChange}
          onDone={() => {
            setDecorating(false);
          }}
        />
      ) : null}
    </>
  );
}
