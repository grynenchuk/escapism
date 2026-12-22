import '@/features/admin/admin.css';

import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router';

import { ADMIN_LINKS, ADMIN_SECTIONS } from '@/features/admin/sections';
import { useMe } from '@/features/auth/session';
import { useCounts } from '@/features/social/social';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

/** The frame of the administration: a title, the sections this person may open, and the section. */
export function AdminLayout() {
  const me = useMe();
  const { pathname } = useLocation();
  const counts = useCounts();
  const waiting: Record<string, number> = {
    organizers: counts.requests,
    complaints: counts.complaints,
    suggestions: counts.suggestions,
  };
  if (me.isPending) return <Loader full label="Завантажуємо адміністрування…" />;
  const has = (permission: string) =>
    Boolean(me.data?.permissions.some((own) => own === permission));
  const sections = ADMIN_SECTIONS.filter((section) => has(section.permission));
  const first = sections[0];
  if (!first) return <Navigate to="/reader" replace />;

  const inside = pathname.replace(/^\/admin\/?/, '').split('/')[0] ?? '';
  const current = ADMIN_SECTIONS.find((section) => section.path === inside);
  // A moderator has no overview: the first section they may open stands in for it.
  if (current && !has(current.permission)) return <Navigate to={`/admin/${first.path}`} replace />;

  return (
    <section aria-labelledby="admin-title" className="workspace-content">
      <Masthead title="Адміністрування" titleId="admin-title" />
      <nav aria-label="Розділи адміністрування" className="adm-nav">
        {sections.map((section) => (
          <NavLink key={section.path} to={`/admin/${section.path}`} end={section.path === ''}>
            {section.label}
            {waiting[section.path] ? (
              <span className="adm-count" aria-label={`${String(waiting[section.path])} чекає`}>
                {Math.min(waiting[section.path] ?? 0, 99)}
              </span>
            ) : null}
          </NavLink>
        ))}
        {ADMIN_LINKS.filter((link) => has(link.permission)).map((link) => (
          <Link key={link.to} to={link.to}>
            {link.label}
          </Link>
        ))}
      </nav>
      <div className="adm-stack">
        <Outlet />
      </div>
    </section>
  );
}
