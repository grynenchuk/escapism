import type { Design } from './api';
import { backdrop } from './backgrounds';
import { family, loadFace } from './fonts';

/*
 * Turns what a person wears into the site's own colour and font variables, so every page follows
 * without knowing about the shop. The result is also kept on this device, where public/theme.js puts
 * it back before the first paint.
 */

export const LOOK_KEY = 'escapism-look';

export interface Look {
  theme?: Design | undefined;
  accent?: Design | undefined;
  font?: Design | undefined;
  background?: Design | undefined;
}

type Mode = 'light' | 'dark';

const THEME_VARS: Record<string, string> = {
  paper: '--paper',
  raised: '--raised',
  ink: '--ink',
  ink_quiet: '--ink-quiet',
  rule: '--rule',
  field: '--field',
  margin: '--margin',
  on_margin: '--on-margin',
  success: '--success',
  warning: '--warning',
};

const VARIABLES = [...Object.values(THEME_VARS), '--face-sans', '--face-display', '--face-reading'];

export function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(one: string, two: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(two)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

function savedMode(): Mode | null {
  try {
    const saved = localStorage.getItem('escapism-theme');
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    // Storage is blocked: follow the system.
    return null;
  }
}

/** The light or dark choice made with the theme switch, or by the system. */
function chosenMode(): Mode {
  const dark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  return savedMode() ?? (dark ? 'dark' : 'light');
}

function themeMode(look: Look): Mode | undefined {
  return (look.theme?.value as { mode?: Mode } | undefined)?.mode;
}

export function variablesFor(look: Look, mode: Mode): Record<string, string> {
  const variables: Record<string, string> = {};
  const theme = look.theme?.value as Record<string, string> | undefined;
  if (theme) {
    for (const [name, variable] of Object.entries(THEME_VARS)) {
      const colour = theme[name];
      if (colour) variables[variable] = colour;
    }
  }
  const accent = look.accent?.value as { light: string; dark: string } | undefined;
  if (accent) {
    const effective = themeMode(look) ?? mode;
    const colour = accent[effective];
    const paper = theme?.['paper'] ?? (effective === 'dark' ? '#121722' : '#fbfcfd');
    // Some accents are too close to some themes: the theme's own colour then stays.
    if (contrast(colour, paper) >= 4.5) {
      variables['--margin'] = colour;
      variables['--on-margin'] = effective === 'dark' ? paper : '#ffffff';
    }
  }
  const font = look.font?.value as
    { interface: string; display: string; reading: string } | undefined;
  if (font) {
    const faces = {
      '--face-sans': font.interface,
      '--face-display': font.display,
      '--face-reading': font.reading,
    };
    for (const [variable, key] of Object.entries(faces)) {
      const value = family(key);
      if (value) variables[variable] = value;
      loadFace(key);
    }
  }
  return variables;
}

/** The backdrop last shown, so that only a real change of background fades. */
let shownBackdrop = '';

/**
 * Puts the look on the page. When the background itself changes, the old page fades into the new
 * one instead of jumping, so a chosen background settles in gently. Colours alone change at once.
 */
export function applyLook(look: Look): void {
  const drawn = look.background
    ? backdrop(look.background.value, look.background.preview_url)
    : null;
  const key = drawn ? `${drawn.image}|${drawn.overlay ?? ''}|${drawn.motion ?? ''}` : '';
  const changed = key !== shownBackdrop;
  shownBackdrop = key;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (changed && !reduced && 'startViewTransition' in document) {
    // Marks this fade, so that its slow timing does not apply to other transitions.
    const root = document.documentElement;
    root.dataset['lookFade'] = '';
    const transition = document.startViewTransition(() => {
      paintLook(look, drawn);
    });
    // Cut short by a newer change or a hidden tab: the look itself is already on.
    transition.ready.catch(() => undefined);
    void transition.finished.finally(() => delete root.dataset['lookFade']);
  } else {
    paintLook(look, drawn);
  }
}

function paintLook(look: Look, drawn: ReturnType<typeof backdrop>): void {
  const root = document.documentElement;
  const variables = variablesFor(look, chosenMode());
  for (const name of VARIABLES) {
    const value = variables[name];
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }

  const mode = themeMode(look) ?? savedMode();
  if (mode) root.dataset['theme'] = mode;
  else delete root.dataset['theme'];

  if (drawn) {
    root.style.setProperty('--backdrop-image', drawn.image);
    root.style.setProperty('--backdrop-size', drawn.size);
    root.style.setProperty('--backdrop-veil', `${String(drawn.veil)}%`);
    root.style.setProperty('--backdrop-blur', `${String(drawn.blur ?? 0)}px`);
    root.dataset['backdrop'] = '';
  } else {
    root.style.removeProperty('--backdrop-image');
    root.style.removeProperty('--backdrop-size');
    root.style.removeProperty('--backdrop-veil');
    root.style.removeProperty('--backdrop-blur');
    delete root.dataset['backdrop'];
  }
  if (drawn?.overlay) {
    root.style.setProperty('--backdrop-overlay', drawn.overlay);
    root.style.setProperty('--backdrop-overlay-size', drawn.overlaySize ?? 'auto');
  } else {
    root.style.removeProperty('--backdrop-overlay');
    root.style.removeProperty('--backdrop-overlay-size');
  }
  if (drawn?.motion) root.dataset['backdropMotion'] = drawn.motion;
  else delete root.dataset['backdropMotion'];
}

/** What the next visit starts with, before anything is loaded. */
export function rememberLook(look: Look): void {
  const mode = themeMode(look);
  const variables = variablesFor(look, chosenMode());
  try {
    if (mode || Object.keys(variables).length)
      localStorage.setItem(LOOK_KEY, JSON.stringify({ mode, variables }));
    else localStorage.removeItem(LOOK_KEY);
  } catch {
    // Storage is blocked: the look is applied once the account has loaded.
  }
}
