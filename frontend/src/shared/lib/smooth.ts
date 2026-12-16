import { flushSync } from 'react-dom';

/*
 * What appears softly also leaves softly: on a computer the browser cross-fades the old screen into the
 * new one. Phones, older browsers and "reduce motion" switch at once.
 */
export function isSmooth(): boolean {
  return (
    typeof document.startViewTransition === 'function' &&
    window.matchMedia('(min-width: 64rem) and (prefers-reduced-motion: no-preference)').matches
  );
}

/** Runs a state change that removes or swaps something on screen, cross-fading it. */
export function smooth(update: () => void): void {
  if (!isSmooth()) {
    update();
    return;
  }
  const transition = document.startViewTransition(() => {
    flushSync(update);
  });
  // A newer change may cut this one short; the change itself has already happened.
  transition.ready.catch(() => undefined);
}
