import { Check, Circle } from 'lucide-react';
import type { CSSProperties } from 'react';

import { Photo } from '@/features/shell/AppShell';
import { usePrefersReducedMotion } from '@/shared/motion';
import { InkedText, letters, PenLine } from '@/shared/components/Ink';

interface CoverProps {
  alias: string;
  slug: string;
  open: boolean;
  roles: string;
  emailConfirmed: boolean;
  welcome: boolean;
  /** The id of the person's own picture, if they have one. */
  photo?: string | undefined;
}

/**
 * The cover of the person's notebook. It follows the profile form as it is typed: the name is inked, and the
 * sheet changes colour when the profile is opened or closed.
 */
export function AccountCover({
  alias,
  slug,
  open,
  roles,
  emailConfirmed,
  welcome,
  photo,
}: CoverProps) {
  const reduced = usePrefersReducedMotion();
  const name = alias.trim() || '…';
  const marks = [
    { done: true, label: 'Обліковий запис створено' },
    { done: emailConfirmed, label: 'Пошту підтверджено' },
    { done: open, label: 'Профіль відкрито' },
  ];
  const filled = marks.filter((mark) => mark.done).length / marks.length;

  return (
    <div
      data-open={open}
      className={`home-stage account-cover is-shown ${reduced ? '' : 'is-animated'}`}
    >
      <span aria-hidden="true" className="home-stage-quote">
        «
      </span>
      <div className="account-cover-body">
        <div aria-hidden="true" className="account-medal">
          <svg viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="47" pathLength="1" />
          </svg>
          {photo ? (
            <Photo id={photo} letters={letters(name)[0]?.toLocaleUpperCase('uk') ?? ''} first />
          ) : (
            <span key={letters(name)[0]} className="font-display">
              {letters(name)[0]?.toLocaleUpperCase('uk')}
            </span>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium tracking-[0.18em] text-margin uppercase">{roles}</p>
          <h2 className="account-name font-display">
            <span className="home-pen">
              <InkedText text={name} />
              <PenLine />
            </span>
          </h2>
          <p className="account-address text-quiet">
            escapism / <span className="text-ink">{slug || '…'}</span>
            <span className="account-badge">{open ? 'відкритий' : 'закритий'}</span>
          </p>
        </div>
      </div>

      <div className="account-progress">
        <span aria-hidden="true" className="account-progress-line">
          <span style={{ '--filled': filled } as CSSProperties} />
        </span>
        <ul>
          {marks.map((mark) => (
            <li key={mark.label} data-done={mark.done}>
              {mark.done ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <Circle aria-hidden="true" className="size-4" />
              )}
              {mark.label}
              <span className="sr-only">{mark.done ? ': так' : ': ще ні'}</span>
            </li>
          ))}
        </ul>
      </div>
      {welcome ? (
        <p aria-hidden="true" className="auth-stamp account-stamp">
          Ласкаво просимо
        </p>
      ) : null}
    </div>
  );
}
