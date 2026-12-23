import { type RefObject, useState } from 'react';

import type { RichFieldElement } from '@/shared/components/RichField';
import { OrnamentArt } from '@/shared/components/Ornament';
import { ORNAMENTS, placeOrnament } from '@/shared/lib/ornaments';

/** Puts the chosen ornament where the cursor is; `false` if the field has no room for it. */
function insert(
  field: RefObject<HTMLTextAreaElement | RichFieldElement | null>,
  onChange: (value: string) => void,
  sign: string,
): boolean {
  const el = field.current;
  if (!el) return false;
  const next = placeOrnament(el.value, el.selectionEnd, el.selectionEnd, sign);
  if (el.maxLength > 0 && next.value.length > el.maxLength) return false;
  onChange(next.value);
  // After the new value is in the field.
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(next.start, next.end);
  });
  return true;
}

export function OrnamentDrawer({
  field,
  onChange,
  onDone,
}: {
  field: RefObject<HTMLTextAreaElement | RichFieldElement | null>;
  onChange: (value: string) => void;
  onDone: () => void;
}) {
  return (
    // Escape from any of the buttons closes the drawer.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className="orn-picker"
      role="group"
      aria-label="Оберіть прикрасу"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onDone();
        field.current?.focus();
      }}
    >
      {ORNAMENTS.map(({ id, sign, name }) => (
        <button
          key={id}
          type="button"
          aria-label={name}
          title={name}
          // The field keeps its cursor and the phone its keyboard.
          onPointerDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            if (insert(field, onChange, sign)) onDone();
          }}
        >
          <OrnamentArt id={id} />
        </button>
      ))}
    </div>
  );
}

/** Opens the drawer: says in a word what it is, a lone sign was too easy to miss. */
export function OrnamentButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="orn-open"
      aria-label="Прикраса між частинами"
      title="Прикраса між частинами (замість ***)"
      aria-expanded={open}
      onPointerDown={(event) => {
        event.preventDefault();
      }}
      onClick={onToggle}
    >
      <OrnamentArt id="vine" />
      <span>Прикраса</span>
    </button>
  );
}

/** A button with its drawer, for fields that have no format bar. */
export function OrnamentPicker({
  field,
  onChange,
}: {
  field: RefObject<HTMLTextAreaElement | RichFieldElement | null>;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="rt-bar">
        <OrnamentButton
          open={open}
          onToggle={() => {
            setOpen(!open);
          }}
        />
      </div>
      {open ? (
        <OrnamentDrawer
          field={field}
          onChange={onChange}
          onDone={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
