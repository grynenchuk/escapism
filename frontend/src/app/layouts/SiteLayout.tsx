import { Link, Outlet, ScrollRestoration } from 'react-router';

import { AccountLink } from '@/features/auth/AccountLink';
import { Mark } from '@/shared/components/Mark';
import { ThemeSwitch } from '@/shared/theme/ThemeSwitch';

export function SiteLayout() {
  return (
    <div className="sheet">
      <a
        href="#content"
        className="sr-only z-10 bg-margin px-4 py-3 text-on-margin focus:not-sr-only focus:absolute focus:top-3 focus:left-8"
      >
        Перейти до вмісту
      </a>

      <header className="sheet-row py-4 lg:py-6">
        <div className="sheet-body flex items-center justify-between gap-2">
          <Link to="/" className="flex min-h-11 items-center gap-2 sm:gap-3">
            <Mark className="h-6 w-auto text-margin sm:h-7" />
            {/* The narrowest phones have room for the mark alone; the name stays for screen readers. */}
            <span className="font-display text-xl leading-none font-medium max-[22.5rem]:sr-only sm:text-2xl">
              Escapism
            </span>
          </Link>
          <div className="flex items-center gap-1 sm:gap-3">
            <AccountLink />
            <ThemeSwitch />
          </div>
        </div>
      </header>

      <main id="content" tabIndex={-1} className="grow py-10 outline-none lg:py-20">
        <Outlet />
      </main>

      <footer className="sheet-row py-8 text-sm text-quiet">
        <p className="sheet-body">Escapism, простір для авторів та їхніх історій</p>
      </footer>
      <ScrollRestoration />
    </div>
  );
}
