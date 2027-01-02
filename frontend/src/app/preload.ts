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
export async function preload(routes: RouteObject[], pathname: string): Promise<void> {
  await Promise.all(
    (matchRoutes(routes, pathname) ?? []).map(({ route }) =>
      typeof route.lazy === 'function'
        ? // Offline or a new release: opening the page itself will say what went wrong.
          route.lazy().catch(() => undefined)
        : undefined,
    ),
  );
}

/** Pictures in sight that have not come yet. */
const awaitsPictures = () =>
  Array.from(document.images).some((image) => {
    if (image.complete) return false;
    const { top, bottom, width } = image.getBoundingClientRect();
    return width > 0 && bottom > 0 && top < window.innerHeight;
  });

/**
 * Runs once the page that is open has all it asked for, its pictures included: what may be needed later
 * must not take the connection from what is needed now.
 */
export function whenQuiet(run: () => Promise<void>, busy: () => boolean): () => void {
  let calm = 0;
  const timer = window.setInterval(() => {
    calm = busy() || awaitsPictures() ? 0 : calm + 1;
    if (calm < 3) return;
    window.clearInterval(timer);
    void run();
  }, 400);
  return () => {
    window.clearInterval(timer);
  };
}

/**
 * Makes moving around feel immediate: the page behind a link starts loading as soon as the link is
 * pointed at, touched or focused, before it is pressed.
 */
export function preloadLinks(
  routes: RouteObject[],
  data?: (pathname: string) => void,
  /** Whether the page that is open still waits for its data. */
  busy: () => boolean = () => false,
): () => void {
  const ahead = (event: Event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (link instanceof HTMLAnchorElement && link.origin === window.location.origin) {
      void preload(routes, link.pathname);
      data?.(link.pathname);
    }
  };
  const events = ['pointerover', 'touchstart', 'focusin'] as const;
  for (const name of events) document.addEventListener(name, ahead, { passive: true });

  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const stop = saving
    ? () => undefined
    : whenQuiet(async () => {
        for (const path of SECTIONS) await preload(routes, path);
      }, busy);
  return () => {
    stop();
    for (const name of events) document.removeEventListener(name, ahead);
  };
}
