import { useEffect } from 'react';

/** Fields that bring the on-screen keyboard up; a list, a slider or a button does not. */
const WRITES =
  'textarea, [contenteditable]:not([contenteditable="false"]), input:not([type="radio"], [type="checkbox"], [type="range"], [type="color"], [type="file"], [type="button"], [type="submit"], [type="reset"])';

/** The browser's own bars move by up to about 100px; every keyboard is taller than this. */
export const KEYBOARD = 150;

/** Someone is in a field that needs the keyboard. */
export const isWriting = () => document.activeElement?.matches(WRITES) ?? false;

/**
 * Marks the page while the on-screen keyboard is really up, so that the tab bar gives it its place.
 *
 * The focus alone does not tell: the "back" button of Android and a scroll put the keyboard away while the
 * field keeps the focus, and the tab bar would stay hidden until a tap elsewhere.
 */
export function useKeyboard() {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement;
    // The height without a keyboard: the last one seen while nobody was writing.
    let { width, height: full } = view;
    const check = () => {
      if (view.scale > 1.01) return;
      const writing = isWriting();
      if (!writing || view.width !== width) {
        // The keyboard may still be on its way down here; the next resize puts the full height right.
        ({ width, height: full } = view);
      } else {
        full = Math.max(full, view.height);
      }
      root.classList.toggle('is-keyboard-open', writing && full - view.height > KEYBOARD);
    };
    // Leaving a field shows the bar at once. The height is not read here: the keyboard is still up.
    const left = () => {
      root.classList.remove('is-keyboard-open');
    };
    // From one field to the next the keyboard stays and nothing changes size.
    const entered = () => {
      const writing = isWriting();
      if (writing && full - view.height > KEYBOARD) root.classList.add('is-keyboard-open');
    };
    view.addEventListener('resize', check);
    document.addEventListener('focusout', left);
    document.addEventListener('focusin', entered);
    return () => {
      view.removeEventListener('resize', check);
      document.removeEventListener('focusout', left);
      document.removeEventListener('focusin', entered);
      root.classList.remove('is-keyboard-open');
    };
  }, []);
}
