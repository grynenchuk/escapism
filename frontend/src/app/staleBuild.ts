/**
 * After a release the files of the previous build are gone, so a tab that was open all along cannot load
 * its next page. Opening the address again brings the new build.
 */
const MISSING =
  /dynamically imported module|Importing a module script failed|Unable to preload CSS/i;
const KEY = 'esc-reloaded-at';
const PAUSE = 30_000;

/** Whether loading the page anew is worth trying: not offline, and not twice in a row. */
export function mayReload(error: unknown): boolean {
  if (!(error instanceof Error) || !MISSING.test(error.message) || !navigator.onLine) return false;
  try {
    return Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) > PAUSE;
  } catch {
    // Without storage a second try could not be told from the first.
    return false;
  }
}

export function reloadOnce(): void {
  sessionStorage.setItem(KEY, String(Date.now()));
  window.location.reload();
}
