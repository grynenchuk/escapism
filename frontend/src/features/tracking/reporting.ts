import { api } from '@/shared/api/client';

import { mayReport } from './privacy';

// One broken page must not fill the statistics with itself.
const MOST_ERRORS = 10;
const seen = new Set<string>();
let started = false;

/** Reports an error of the page, once per visit. Does nothing until `startReporting` has run. */
export function reportError(error: unknown, source = '') {
  if (!started || !mayReport() || seen.size >= MOST_ERRORS) return;
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const stack = error instanceof Error ? (error.stack?.split('\n')[1] ?? '') : '';
  // The place in the site's own files, without the address of the site.
  const place = (source || stack).replaceAll(window.location.origin, '').trim();
  if (!message || seen.has(message + place)) return;
  seen.add(message + place);
  void api
    .POST('/api/v1/errors', {
      body: {
        path: window.location.pathname.slice(0, 300),
        message: message.slice(0, 2000),
        source: place.slice(0, 300),
      },
    })
    .catch(() => undefined);
}

interface Shift extends PerformanceEntry {
  value: number;
  hadRecentInput: boolean;
}

/** Calls `each` for the entries of a kind, the earlier ones too; browsers without it report nothing. */
function observe(type: string, each: (entry: PerformanceEntry) => void) {
  if (!('PerformanceObserver' in window) || !PerformanceObserver.supportedEntryTypes.includes(type))
    return false;
  new PerformanceObserver((list) => {
    list.getEntries().forEach(each);
  }).observe({ type, buffered: true, durationThreshold: 40 } as PerformanceObserverInit);
  return true;
}

/** Measures how this load of the site went, and reports it when the person first leaves the tab. */
function measureSpeed() {
  const path = window.location.pathname.slice(0, 300);
  // A tab opened in the background paints late through no fault of the site.
  const inBackground = document.visibilityState === 'hidden';
  let lcp: number | undefined;
  let inp: number | undefined;
  let shift = 0;
  observe('largest-contentful-paint', (entry) => {
    lcp = entry.startTime;
  });
  observe('event', (entry) => {
    inp = Math.max(inp ?? 0, entry.duration);
  });
  const shifts = observe('layout-shift', (entry) => {
    const moved = entry as Shift;
    if (!moved.hadRecentInput) shift += moved.value;
  });
  const send = () => {
    if (document.visibilityState !== 'hidden') return;
    document.removeEventListener('visibilitychange', send);
    if (inBackground) return;
    const load = globalThis.performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined;
    const whole = (value: number | undefined) =>
      value === undefined ? null : Math.min(600_000, Math.max(0, Math.round(value)));
    void api
      .POST('/api/v1/timings', {
        body: {
          path,
          lcp: whole(lcp),
          inp: whole(inp),
          cls: shifts ? Math.min(100_000, Math.round(shift * 1000)) : null,
          ttfb: whole(load?.responseStart),
        },
        keepalive: true,
      })
      .catch(() => undefined);
  };
  document.addEventListener('visibilitychange', send);
}

/** Called once by the application itself, so that tests of its parts report nothing. */
export function startReporting() {
  if (started || !mayReport()) return;
  started = true;
  window.addEventListener('error', (event) => {
    const place = event.filename ? `${event.filename}:${String(event.lineno)}` : '';
    reportError(event.error ?? event.message, place);
  });
  window.addEventListener('unhandledrejection', (event) => {
    // An answer of the API that a page did not handle is the server's matter, counted there.
    if ((event.reason as { name?: string } | null)?.name !== 'ApiError') reportError(event.reason);
  });
  measureSpeed();
}
