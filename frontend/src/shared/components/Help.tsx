import './help.css';

import { type ReactNode, useId, useState } from 'react';

/** A field with a «?» in its corner that says what the field changes. */
export function Helped({
  about,
  text,
  children,
}: {
  about: string;
  text: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="helped">
      {children}
      <button
        type="button"
        className="help-toggle"
        aria-label={`Довідка: ${about}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          setOpen(!open);
        }}
        onBlur={() => {
          setOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
      >
        ?
      </button>
      {open ? (
        <p id={id} role="note" className="help-text">
          {text}
        </p>
      ) : null}
    </div>
  );
}
