import './rich-text.css';

import {
  Bold,
  Code,
  EyeOff,
  Italic,
  type LucideIcon,
  Quote,
  Strikethrough,
  Underline,
} from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { type Mark, MARKS } from '@/shared/lib/rich';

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
    const off = lines.every((line) => line.startsWith('> '));
    const next = lines.map((line) => (off ? line.slice(2) : `> ${line}`)).join('\n');
    return {
      value: value.slice(0, from) + next + value.slice(to),
      start: from,
      end: from + next.length,
    };
  }
  const sign = MARKS[kind];
  const size = sign.length;
  // Marks hug their words, so spaces caught by the selection stay outside.
  while (start < end && /\s/.test(value.charAt(start))) start += 1;
  while (end > start && /\s/.test(value.charAt(end - 1))) end -= 1;
  const picked = value.slice(start, end);
  if (value.slice(start - size, start) === sign && value.slice(end, end + size) === sign)
    return {
      value: value.slice(0, start - size) + picked + value.slice(end + size),
      start: start - size,
      end: end - size,
    };
  return {
    value: value.slice(0, start) + sign + picked + sign + value.slice(end),
    start: start + size,
    end: end + size,
  };
}

/**
 * Buttons and shortcuts that mark the selected words of a text field. By default the bar appears only
 * while something is selected; `always` keeps it in view under long editors.
 */
export function FormatBar({
  field,
  onChange,
  always = false,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
  always?: boolean;
}) {
  const [selected, setSelected] = useState(false);
  const change = useRef(onChange);
  useEffect(() => {
    change.current = onChange;
  });

  const apply = (kind: Kind) => {
    const el = field.current;
    if (!el) return;
    const next = format(el.value, el.selectionStart, el.selectionEnd, kind);
    if (el.maxLength > 0 && next.value.length > el.maxLength) return;
    change.current(next.value);
    // After the new value is in the field.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  };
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
  }, [field]);

  if (!always && !selected) return null;
  return (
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
    </div>
  );
}
