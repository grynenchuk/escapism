import { Link } from 'react-router';

import legal from '@/shared/content/legal.json';

/** The way to the legal pages from every frame of the site. */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav
      aria-label="Правова інформація"
      className={`flex flex-wrap gap-x-5 text-sm text-quiet ${className}`}
    >
      {Object.values(legal.documents).map(({ path, title }) => (
        <Link
          key={path}
          to={path}
          className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}
