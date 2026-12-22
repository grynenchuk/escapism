import { AlignCenter, AlignLeft, AlignRight, Trash2 } from 'lucide-react';

import type { StoryText } from './api';

const FONTS = [
  ['classic', 'Класика'],
  ['modern', 'Сучасний'],
  ['book', 'Книжковий'],
  ['typewriter', 'Машинка'],
  ['headline', 'Афіша'],
] as const;
const SIZES = [
  ['small', 'S', 'Малий'],
  ['medium', 'M', 'Середній'],
  ['large', 'L', 'Великий'],
] as const;
const ALIGNS = [
  ['left', AlignLeft, 'Ліворуч'],
  ['center', AlignCenter, 'По центру'],
  ['right', AlignRight, 'Праворуч'],
] as const;
const COLORS = [
  ['#ffffff', 'Білий'],
  ['#111111', 'Чорний'],
  ['#ffd166', 'Золотий'],
  ['#ff8fa3', 'Рожевий'],
  ['#8ecae6', 'Блакитний'],
  ['#b7e4c7', 'М’ятний'],
] as const;

/** The settings of one text over a story. */
export function TextLayer({
  index,
  item,
  onChange,
  onRemove,
}: {
  index: number;
  item: StoryText;
  onChange: (patch: Partial<StoryText>) => void;
  onRemove: () => void;
}) {
  const name = `Текст ${String(index + 1)}`;
  return (
    <fieldset className="st-layer">
      <legend>{name}</legend>
      <textarea
        aria-label={name}
        rows={2}
        maxLength={200}
        value={item.text}
        onFocus={(event) => {
          // The placeholder words are replaced by typing; one's own words are left alone.
          if (event.target.value === 'Твій текст') event.target.select();
        }}
        onChange={(event) => {
          onChange({ text: event.target.value });
        }}
      />
      <div className="st-fonts" role="radiogroup" aria-label="Стиль">
        {FONTS.map(([id, label]) => (
          <label key={id}>
            <input
              type="radio"
              className="sr-only"
              name={`st-font-${String(index)}`}
              checked={item.font === id}
              onChange={() => {
                onChange({ font: id });
              }}
            />
            <span aria-hidden="true" className={`is-font-${id}`}>
              Аа
            </span>
            {label}
          </label>
        ))}
      </div>
      <div className="st-row">
        <div className="st-segments" role="radiogroup" aria-label="Розмір">
          {SIZES.map(([id, short, label]) => (
            <label key={id} title={label}>
              <input
                type="radio"
                className="sr-only"
                aria-label={label}
                name={`st-size-${String(index)}`}
                checked={item.size === id}
                onChange={() => {
                  onChange({ size: id });
                }}
              />
              {short}
            </label>
          ))}
        </div>
        <div className="st-segments" role="radiogroup" aria-label="Вирівнювання">
          {ALIGNS.map(([id, Icon, label]) => (
            <label key={id} title={label}>
              <input
                type="radio"
                className="sr-only"
                aria-label={label}
                name={`st-align-${String(index)}`}
                checked={item.align === id}
                onChange={() => {
                  onChange({ align: id });
                }}
              />
              <Icon aria-hidden="true" size={18} />
            </label>
          ))}
        </div>
        <button type="button" aria-label={`Прибрати ${name.toLowerCase()}`} onClick={onRemove}>
          <Trash2 aria-hidden="true" size={18} />
        </button>
      </div>
      <div className="st-colors" role="group" aria-label="Колір тексту">
        {COLORS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-label={label}
            aria-pressed={item.color.toLowerCase() === value}
            style={{ background: value }}
            onClick={() => {
              onChange({ color: value });
            }}
          />
        ))}
        <input
          type="color"
          aria-label="Інший колір"
          value={item.color}
          onChange={(event) => {
            onChange({ color: event.target.value });
          }}
        />
      </div>
      <label className="st-check is-start">
        <input
          type="checkbox"
          checked={item.plate}
          onChange={(event) => {
            onChange({ plate: event.target.checked });
          }}
        />
        Тло під текстом
      </label>
      <details>
        <summary>Точне положення</summary>
        {(['x', 'y'] as const).map((axis) => (
          <label key={axis} className="st-check">
            {axis === 'x' ? 'Ліворуч — праворуч' : 'Вгору — вниз'}
            <input
              type="range"
              min={0}
              max={100}
              value={item[axis]}
              onChange={(event) => {
                onChange({ [axis]: Number(event.target.value) });
              }}
            />
          </label>
        ))}
      </details>
    </fieldset>
  );
}
