import './workspace.css';

import { BookOpen, FilePenLine, Library, Shield, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

import { useMe } from '@/features/auth/session';

const LINKS = [
  { to: '/reader', label: 'Мій простір', icon: BookOpen },
  { to: '/read', label: 'Відкритий каталог', icon: Library },
  { to: '/author', label: 'Творча майстерня', icon: FilePenLine, permission: 'work.create' },
  { to: '/editor', label: 'Редакція', icon: Library, permission: 'work.review' },
  { to: '/moderation', label: 'Модерація', icon: UsersRound, permission: 'user.view' },
  { to: '/administration', label: 'Адміністрування', icon: Shield, permission: 'settings.manage' },
] as const;

export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const me = useMe().data;
  const links = LINKS.filter(
    (item) => !('permission' in item) || me?.permissions.includes(item.permission),
  );

  return (
    <div className="workspace-layout">
      <aside className="workspace-nav" aria-label="Особисті простори">
        <p className="workspace-nav-title">МІЙ ESCAPISM</p>
        <nav>
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `workspace-nav-link ${isActive ? 'is-active' : ''}`}
            >
              <Icon aria-hidden="true" size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <Link className="workspace-profile-link" to="/account">
          Профіль і налаштування →
        </Link>
      </aside>
      <div className="workspace-content">{children}</div>
    </div>
  );
}
