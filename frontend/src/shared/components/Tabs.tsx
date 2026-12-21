import './cover.css';

import { type KeyboardEvent, type ReactNode, useId } from 'react';
import { useSearchParams } from 'react-router';

export interface Tab {
  id: string;
  label: string;
  content: ReactNode;
}

/** Text tabs whose choice lives in the address (`?tab=`), so a section can be linked and returned to. */
export function Tabs({ label, tabs }: { label: string; tabs: Tab[] }) {
  const [params, setParams] = useSearchParams();
  const base = useId();
  const current = tabs.find((tab) => tab.id === params.get('tab')) ?? tabs[0];
  if (!current) return null;

  const choose = (id: string) => {
    setParams(
      (before) => {
        const next = new URLSearchParams(before);
        next.set('tab', id);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  const move = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const next = tabs[(tabs.indexOf(current) + step + tabs.length) % tabs.length];
    if (!next) return;
    event.preventDefault();
    choose(next.id);
    document.getElementById(`${base}-${next.id}`)?.focus();
  };

  return (
    <div className="grid min-w-0 gap-6">
      <div role="tablist" aria-label={label} className="segmented tabs">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`${base}-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab === current}
            aria-controls={`${base}-panel`}
            tabIndex={tab === current ? 0 : -1}
            onKeyDown={move}
            onClick={() => {
              choose(tab.id);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${base}-panel`}
        aria-labelledby={`${base}-${current.id}`}
        className="grid min-w-0 gap-6"
      >
        {current.content}
      </div>
    </div>
  );
}
