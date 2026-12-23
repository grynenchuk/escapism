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

/** Stands the floating bar by the chosen words: above them, or below on touch screens. */
function follow(anchor: HTMLElement, box: HTMLElement) {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const words = range && 'getBoundingClientRect' in range ? range.getBoundingClientRect() : null;
  // Without words to stand by, it stays right above the field.
  const at = anchor.getBoundingClientRect();
  const seen = words && (words.width || words.height) ? words : at;
  // The phone's own menu of a selection stands above it.
  const below = 'matchMedia' in window && window.matchMedia('(pointer: coarse)').matches;
  const top = below ? seen.bottom - at.top + 8 : seen.top - at.top - box.offsetHeight - 8;
  const left = seen.left + seen.width / 2 - at.left - box.offsetWidth / 2;
  box.style.top = `${String(top)}px`;
  box.style.left = `${String(Math.max(0, Math.min(left, at.width - box.offsetWidth)))}px`;
}

/**
 * Buttons and shortcuts that mark the words of a `RichField`. The bar floats by the selection and is
 * there only while something is selected; ornaments need no selection, so their button stays.
 */
export function FormatBar({
  field,
  onChange,
  links = false,
  ornaments = false,
}: {
  field: RefObject<RichFieldElement | null>;
  onChange: (value: string) => void;
  /** A button that makes a link with words of its own: for posts and the text of a work. */
  links?: boolean;
  /** The ornaments that part a text: for posts and works, not for comments and replies. */
  ornaments?: boolean;
}) {
  const [selected, setSelected] = useState(false);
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

  const apply = (kind: Kind) => {
    const el = field.current;
    el?.toggleMark(kind);
  };

  const ask = () => {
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
      setSelected(document.activeElement === el && el.selectionStart !== el.selectionEnd);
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
    const events = ['select', 'keyup', 'pointerup', 'blur', 'input'] as const;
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
  }, [field, links]);

  const anchor = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const floating = selected || Boolean(linking);
  useLayoutEffect(() => {
    // While a link is typed the selection is in its form: the bar stays where it was.
    if (floating && !linking && anchor.current && box.current) follow(anchor.current, box.current);
  });
  useEffect(() => {
    if (!floating || linking) return;
    const move = () => {
      if (anchor.current && box.current) follow(anchor.current, box.current);
    };
    document.addEventListener('selectionchange', move);
    return () => {
      document.removeEventListener('selectionchange', move);
    };
  }, [floating, linking]);
  return (
    <>
      <div className="rt-anchor" ref={anchor}>
        {floating ? (
          <div className="rt-float" ref={box}>
            <div className="rt-bar" role="toolbar" aria-label="Форматування тексту">
              {TOOLS.map(({ kind, label, Icon, keys }) => (
                <button
                  key={kind}
                  type="button"
                  aria-label={label}
                  title={`${label} (${keys})`}
                  // The field keeps its selection and the phone its keyboard.
                  onPointerDown={(event) => {
                    event.preventDefault();
                  }}
                  onClick={() => {
                    apply(kind);
                  }}
                >
                  <Icon aria-hidden="true" size={17} />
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
                  }}
                  onClick={() => {
                    if (linking) setLinking(null);
                    else ask();
                  }}
                >
                  <Link2 aria-hidden="true" size={17} />
                </button>
              ) : null}
            </div>
            {linking ? (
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
                  <p role="alert">
                    Потрібна веб-адреса або сторінка Escapism, що починається з «/».
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      <StyleHint field={field} quiet={floating} />
      {ornaments ? (
        <div className="rt-bar">
          <OrnamentButton
            open={decorating}
            onToggle={() => {
              setDecorating(!decorating);
            }}
          />
        </div>
      ) : null}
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
