import type { ReactNode } from 'react';

/** One card of the settings page. */
export function Section({
  title,
  danger = false,
  children,
}: {
  title: string;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={`account-card ${danger ? 'account-danger' : ''}`}>
      <h2 className="font-display text-2xl font-medium">{title}</h2>
      {children}
    </section>
  );
}
