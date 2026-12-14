import type { ReactNode } from 'react';

import { useReveal } from '@/shared/motion';

/** One numbered card of the settings page. */
export function Section({
  number,
  title,
  danger = false,
  children,
}: {
  number: string;
  title: string;
  danger?: boolean;
  children: ReactNode;
}) {
  const { ref, shown } = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      aria-label={title}
      className={`auth-card account-card ${danger ? 'account-danger' : ''} ${shown ? 'is-shown' : ''}`}
    >
      <span aria-hidden="true" className="account-number">
        {number}
      </span>
      <h2 className="pr-16 font-display text-2xl font-medium">{title}</h2>
      {children}
    </section>
  );
}
