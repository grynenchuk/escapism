export type Theme = 'light' | 'dark' | 'system';

// The legacy site uses the same key and values, so people keep their choice after the switch.
// public/theme.js reads it too.
const KEY = 'escapism-theme';
/** Tells whatever dresses the page that light or dark was chosen again. */
export const THEME_CHANGED = 'escapism:theme';

export function readTheme(): Theme {
  const applied = document.documentElement.dataset['theme'];
  return applied === 'light' || applied === 'dark' ? applied : 'system';
}

export function applyTheme(theme: Theme): void {
  if (theme === 'system') delete document.documentElement.dataset['theme'];
  else document.documentElement.dataset['theme'] = theme;
  try {
    if (theme === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  window.dispatchEvent(new Event(THEME_CHANGED));
}
