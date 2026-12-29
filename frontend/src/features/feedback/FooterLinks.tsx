import { Link } from 'react-router';

import { HELP_LINKS } from './links';

/** Where to find the people behind the site and how to reach them, under every page. */
export function FooterLinks() {
  return (
    <nav aria-label="Зворотний зв'язок" className="flex flex-wrap gap-x-5">
      {HELP_LINKS.map((link) => (
        <Link
          key={link.to}
          to={link.to}
          className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
