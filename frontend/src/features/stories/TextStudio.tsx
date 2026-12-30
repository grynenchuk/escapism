import { AlignCenter, AlignLeft, AlignRight, Highlighter, RotateCcw, Trash2 } from 'lucide-react';
import {
  type CSSProperties,
  type MouseEvent,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import type { StoryText } from './api';
import { Price } from './EditorPanels';
import { COLORS, FONTS, LARGEST, lookOf, SMALLEST, SPECIAL_FONTS, stretch } from './textStyle';
import type { useStoryThings } from './things';

const ALIGNS = {
  left: [AlignLeft, 'ліворуч', 'center'],
  center: [AlignCenter, 'по центру', 'right'],
  right: [AlignRight, 'праворуч', 'left'],
} as const;

/** Said by an empty text in place of words. */
const HINTS = [
  'Рядок, що не дає спати…',
  'Що сьогодні на серці?',
  'Почни з одного слова…',
  'Тиша теж має слова…',
];

/** A press that leaves the field its focus: otherwise the keyboard would fall at every colour. */
const stay = (event: MouseEvent) => {
  if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
};

/**
 * A text is written right over the story, in its own face, colour and size. `frame` is the width of the
 * story on the screen, by which the letters are measured.
 */
export function TextStudio({
  item,
  frame,
  things,
  onDone,
  ref,
}: {
  item: StoryText;
  frame: number;
  /** The faces the shop sells stand after the free ones. */
  things: ReturnType<typeof useStoryThings>;
  /** Without words the text is not kept. */
  onDone: (item: StoryText) => void;
  /** For the "back" of the phone and Escape: what is written stays. */
  ref: Ref<{ done: () => void }>;
}) {
  const [draft, setDraft] = useState(item);
  const [hint] = useState(() => HINTS[Math.floor(Math.random() * HINTS.length)]);
  const field = useRef<HTMLTextAreaElement>(null);
  const change = (patch: Partial<StoryText>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };
  const done = () => {
    onDone({ ...draft, text: draft.text.trim() });
  };
  useImperativeHandle(ref, () => ({ done }));
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const [AlignIcon, alignment, nextAlign] = ALIGNS[draft.align];

  return (
    <div
      className="st-studio"
      role="group"
      aria-label="Текст історії"
      style={{ '--frame': `${String(frame)}px` } as CSSProperties}
    >
      <div className="st-studio-top" onMouseDown={stay} role="presentation">
        <button
          type="button"
          className="st-round"
          aria-label={`Вирівнювання: ${alignment}`}
          title="Вирівнювання"
          onClick={() => {
            change({ align: nextAlign });
          }}
        >
          <AlignIcon aria-hidden="true" size={21} />
        </button>
        <button
          type="button"
          className="st-round"
          aria-label="Тло під текстом"
          title="Тло під текстом"
          aria-pressed={draft.plate}
          onClick={() => {
            change({ plate: !draft.plate });
          }}
        >
          <Highlighter aria-hidden="true" size={20} />
        </button>
        {draft.angle ? (
          <button
            type="button"
            className="st-round"
            aria-label="Вирівняти нахил"
            title="Вирівняти нахил"
            onClick={() => {
              change({ angle: 0 });
            }}
          >
            <RotateCcw aria-hidden="true" size={20} />
          </button>
        ) : null}
        {item.text ? (
          <button
            type="button"
            className="st-round"
            aria-label="Прибрати текст"
            title="Прибрати текст"
            onClick={() => {
              onDone({ ...draft, text: '' });
            }}
          >
            <Trash2 aria-hidden="true" size={20} />
          </button>
        ) : null}
        <button type="button" className="st-gold" onClick={done}>
          Готово
        </button>
      </div>

      <div
        className={`st-page is-${draft.align}`}
        role="presentation"
        onClick={(event) => {
          if (event.target === event.currentTarget) done();
        }}
      >
        <div
          className={`st-write ${lookOf(draft)}`}
          style={{ '--s': draft.scale, color: draft.color } as CSSProperties}
        >
          {/* The same words lie under the field and give it their size, whatever the face. */}
          <span aria-hidden="true">{`${draft.text || (hint ?? '')}\u200b`}</span>
          <textarea
            ref={field}
            aria-label="Слова"
            placeholder={hint}
            maxLength={200}
            rows={1}
            value={draft.text}
            onChange={(event) => {
              change({ text: event.target.value });
            }}
          />
        </div>
      </div>
      <label className="st-size">
        <span className="sr-only">Розмір тексту</span>
        <input
          type="range"
          // By steps the eye takes for equal: each is so many times larger than the last.
          min={Math.log2(SMALLEST)}
          max={Math.log2(LARGEST)}
          step={0.02}
          value={Math.log2(draft.scale)}
          aria-valuetext={`${String(Math.round(draft.scale * 100))}%`}
          onChange={(event) => {
            change({ scale: stretch(2 ** Number(event.target.value)) });
          }}
          onPointerUp={() => {
            field.current?.focus({ preventScroll: true });
          }}
        />
      </label>

      <div className="st-studio-foot" onMouseDown={stay} role="presentation">
        <div className="st-colors" role="group" aria-label="Колір тексту">
          {COLORS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={draft.color.toLowerCase() === value}
              onClick={() => {
                change({ color: value });
              }}
            >
              <i style={{ background: value }} />
            </button>
          ))}
          <label className="st-any-color" title="Інший колір">
            <input
              type="color"
              aria-label="Інший колір"
              value={draft.color}
              onChange={(event) => {
                change({ color: event.target.value });
              }}
            />
          </label>
        </div>
        <div className="st-faces" role="group" aria-label="Шрифт">
          {[...FONTS, ...SPECIAL_FONTS.filter(([id]) => things.find('font', id))].map(
            ([id, label]) => (
              <button
                key={id}
                type="button"
                className={`is-font-${id}`}
                aria-pressed={draft.font === id}
                onClick={(event) => {
                  change({ font: id });
                  event.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' });
                }}
              >
                {label}
                {things.find('font', id)?.owned === false ? (
                  <Price value={things.find('font', id)?.price ?? 0} />
                ) : null}
              </button>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
