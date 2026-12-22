import './tools.css';

import { Link, useLocation } from 'react-router';

import { AUTHOR_TOOLS } from './authorTools';

export function ToolsNav() {
  const { pathname } = useLocation();
  return (
    <nav className="people-tools" aria-label="Інструменти автора">
      {AUTHOR_TOOLS.map(({ icon: Icon, title, to }) => (
        <Link key={to} to={to} aria-current={to === pathname ? 'page' : undefined}>
          <Icon aria-hidden="true" size={15} />
          {title}
        </Link>
      ))}
    </nav>
  );
}
