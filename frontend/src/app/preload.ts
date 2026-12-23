import { matchRoutes, type RouteObject } from 'react-router';

/** Where people go next from anywhere: loaded in the background once the first page is quiet. */
const SECTIONS = [
  '/reader',
  '/read',
  '/shelf',
  '/works/x',
  '/authors/x',
  '/discussions',
  '/discover',
  '/community',
  '/communities/x',
  '/posts/x',
  '/events',
  '/contests',
  '/contests/x',
  '/duels',
  '/chat',
  '/people',
  '/messages',
  '/notifications',
  '/author',
  '/shop',
  '/premium',
  '/account',
];

/** Loads the code of a page before it is opened. The browser keeps it, so a second call costs nothing. */
export function preload(routes: RouteObject[], pathname: string): void {
  for (const { route } of matchRoutes(routes, pathname) ?? [])
    if (typeof route.lazy === 'function')
      // Offline or a new release: opening the page itself will say what went wrong.
      route.lazy().catch(() => undefined);
}

/**
 * Makes moving around feel immediate: the page behind a link starts loading as soon as the link is
 * pointed at, touched or focused, before it is pressed.
 */
export function preloadLinks(routes: RouteObject[], data?: (pathname: string) => void): () => void {
  const ahead = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (link instanceof HTMLAnchorElement && link.origin === window.location.origin) {
      preload(routes, link.pathname);
      data?.(link.pathname);
    }
  };
  const events = ['pointerover', 'touchstart', 'focusin'] as const;
  for (const name of events) document.addEventListener(name, ahead, { passive: true });

  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const timer = saving
    ? undefined
    : window.setTimeout(() => {
        for (const path of SECTIONS) preload(routes, path);
      }, 1200);
  return () => {
    window.clearTimeout(timer);
    for (const name of events) document.removeEventListener(name, ahead);
  };
}
