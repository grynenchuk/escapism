import '@/features/admin/admin.css';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';

import { ADMIN_GROUPS, ADMIN_SECTIONS } from '@/features/admin/sections';
import { useMe } from '@/features/auth/session';
import { useCounts } from '@/features/social/social';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

/**
 * The frame of the administration: the menu of what this person may open, always in sight, and the
 * section with its own title. On narrow screens the menu folds into one button that names the section.
 */
export function AdminLayout() {
  const me = useMe();
  const { pathname } = useLocation();
  const counts = useCounts();
  const [open, setOpen] = useState(false);
  if (me.isPending) return <Loader full label="Завантажуємо адміністрування…" />;
  const has = (permission: string) =>
    Boolean(me.data?.permissions.some((own) => own === permission));
  const groups = ADMIN_GROUPS.map((group) => ({
    ...group,
    sections: group.sections.filter((section) => has(section.permission)),
  })).filter((group) => group.sections.length);
  const first = groups[0]?.sections[0];
  if (!first) return <Navigate to="/reader" replace />;

  const here = pathname.replace(/\/+$/, '');
  const current = ADMIN_SECTIONS.find((section) =>
    section.to === '/admin'
      ? here === '/admin'
      : here === section.to || here.startsWith(`${section.to}/`),
  );
  // A moderator has no overview: the first section they may open stands in for it.
  if (current && !has(current.permission)) return <Navigate to={first.to} replace />;
  // What waits for a decision, by the section that decides it; only what this person may open.
  const waiting: Record<string, number> = {
    '/admin/organizers': has('organizers.manage') ? counts.requests : 0,
    '/admin/complaints': counts.complaints,
    '/admin/suggestions': counts.suggestions,
  };
  const total = Object.values(waiting).reduce((sum, one) => sum + one, 0);
  // A card of one person or work names itself, and so do the older pages.
  const titled = current && !current.own && here === current.to;
  const Icon = current?.icon;

  return (
    <div className="adm">
      {current && !current.own ? (
        <title>{`${current.label} · Адміністрування · Escapism`}</title>
      ) : null}
      <div className="adm-side">
        <button
          type="button"
          className="adm-menu-button"
          aria-expanded={open}
          aria-controls="adm-nav"
          onClick={() => {
            setOpen(!open);
          }}
        >
          {Icon ? <Icon aria-hidden="true" size={20} /> : null}
          <span>
            <small>Розділ адміністрування</small>
            {current?.label ?? 'Обрати'}
          </span>
          {total ? (
            <span className="adm-count" aria-label={`${String(total)} звернень чекає`}>
              {total > 99 ? '99+' : total}
            </span>
          ) : null}
          <ChevronDown aria-hidden="true" size={20} className="adm-menu-arrow" />
        </button>
        <nav
          id="adm-nav"
          aria-label="Розділи адміністрування"
          className="adm-nav"
          data-open={open || undefined}
        >
          {groups.map((group) => (
            <div key={group.title} className="adm-nav-group">
              <p>{group.title}</p>
              {group.sections.map((section) => (
                <NavLink
                  key={section.to}
                  to={section.to}
                  end={section.to === '/admin'}
                  onClick={() => {
                    setOpen(false);
                  }}
                >
                  <section.icon aria-hidden="true" size={18} />
                  <span>{section.label}</span>
                  {waiting[section.to] ? (
                    <span className="adm-count" aria-label={`${String(waiting[section.to])} чекає`}>
                      {Math.min(waiting[section.to] ?? 0, 99)}
                    </span>
                  ) : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </div>
      <div className="adm-main">
        {titled ? <Masthead title={current.label} lead={current.lead} /> : null}
        <Outlet />
      </div>
    </div>
  );
}
