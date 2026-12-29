import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';

import { AccountLink } from '@/features/auth/AccountLink';
import { useMe } from '@/features/auth/session';
import { HeaderDecor, NameDecor, PageDecor } from '@/features/decor/Decor';
import { FooterLinks } from '@/features/feedback/FooterLinks';
import { AppShell } from '@/features/shell/AppShell';
import { isStandalone, navigationFor } from '@/features/shell/navigation';
import { useRevealRoot } from '@/shared/motion';
import { LegalLinks } from '@/shared/components/LegalLinks';
import { Mark } from '@/shared/components/Mark';
import { ScrollTop } from '@/shared/components/ScrollTop';
import { PopupHost } from '@/shared/popups/PopupHost';
import { isIndexable } from '@/shared/seo/indexing';
import { ThemeSwitch } from '@/shared/theme/ThemeSwitch';

import { useRecognising, useUncover } from '../boot';

/*
 * The one layout of the site. A signed-in person gets the app frame (rail, tab bar, system panel) on
 * every page; a visitor gets the paper page with a slim header. Both are built from navigation.ts.
 */
export function SiteLayout() {
  const { pathname } = useLocation();
  return (
    <>
      {isIndexable(pathname) ? null : <meta name="robots" content="noindex" />}
      <Frame />
      <PageDecor />
      <PopupHost />
      <ScrollTop />
    </>
  );
}

function Frame() {
  const me = useMe().data;
  const { pathname } = useLocation();
  useRevealRoot();
  const waiting = useRecognising() && !isStandalone(pathname);
  // At "/" a signed-in person is on the way to their own page, so the empty frame stays covered.
  useUncover(!waiting && !(me && pathname === '/'));
  if (waiting) return null;
  // Visitors see the page at once. Sign-in and one-time-link pages always stay in the plain frame, so
  // their state is never remounted midway.
  if (me && !isStandalone(pathname)) {
    return (
      <AppShell>
        <Outlet />
        <ScrollRestoration />
      </AppShell>
    );
  }
  return <GuestFrame />;
}

function GuestFrame() {
  const links = navigationFor(null).guest;
  return (
    <div className="sheet">
      <a
        href="#content"
        className="sr-only z-10 bg-margin px-4 py-3 text-on-margin focus:not-sr-only focus:absolute focus:top-3 focus:left-8"
      >
        Перейти до вмісту
      </a>

      <header className="sheet-row relative py-4 lg:py-6">
        <div className="sheet-body flex items-center justify-between gap-2">
          <Link to="/" className="flex min-h-11 items-center gap-2 sm:gap-3">
            <Mark className="h-6 w-auto text-margin max-[26rem]:hidden sm:h-7" />
            {/* Narrow phones have room for one of the two: the name in full. */}
            <span className="font-display text-xl leading-none font-medium max-[22rem]:text-base sm:text-2xl">
              Escapism
              <NameDecor />
            </span>
          </Link>
          <div className="flex items-center gap-1 max-[22rem]:gap-0 sm:gap-3">
            <nav aria-label="Основна навігація" className="flex">
              {links.map(({ id, to, label, icon: Icon }) => (
                <NavLink
                  key={id}
                  to={to}
                  className={({ isActive }) =>
                    `flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-sm px-2 font-medium hover:bg-raised ${isActive ? 'text-margin' : ''}`
                  }
                >
                  <Icon aria-hidden="true" className="size-5" />
                  <span className="sr-only sm:not-sr-only">{label}</span>
                </NavLink>
              ))}
            </nav>
            <AccountLink />
            <ThemeSwitch />
          </div>
        </div>
        <HeaderDecor />
      </header>

      <main id="content" tabIndex={-1} className="grow py-10 outline-none lg:py-20">
        <Outlet />
      </main>

      <footer className="sheet-row py-8 text-sm text-quiet">
        <div className="sheet-body flex flex-wrap items-center justify-between gap-x-6">
          <p>Escapism, простір для авторів та їхніх історій</p>
          <FooterLinks />
          <LegalLinks className="w-full" />
        </div>
      </footer>
      <ScrollRestoration />
    </div>
  );
}
