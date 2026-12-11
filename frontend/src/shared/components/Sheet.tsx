import type { ReactNode } from 'react';

interface SheetRowProps {
  /** A remark in the margin: a number, a date, an editor's comment. Never the only place for anything vital. */
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** One strip of the page: text to the right of the margin line, and an optional note to the left. */
export function SheetRow({ note, children, className = '' }: SheetRowProps) {
  return (
    <div className={`sheet-row ${className}`}>
      {note ? <div className="sheet-note mb-2 lg:mb-0">{note}</div> : null}
      <div className="sheet-body">{children}</div>
    </div>
  );
}
