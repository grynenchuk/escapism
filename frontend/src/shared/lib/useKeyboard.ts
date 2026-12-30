import { useEffect } from 'react';

/** Fields that bring the on-screen keyboard up; a list, a slider or a button does not. */
const WRITES =
  'textarea, [contenteditable]:not([contenteditable="false"]), input:not([type="radio"], [type="checkbox"], [type="range"], [type="color"], [type="file"], [type="button"], [type="submit"], [type="reset"])';

/** The browser's own bars move by up to about 100px; every keyboard is taller than this. */
export const KEYBOARD = 150;

/** Someone is in a field that needs the keyboard. */
export const isWriting = () => document.activeElement?.matches(WRITES) ?? false;

/** iOS and slow phones report the last sizes only after the keyboard has slid away. */
export const SLIDES = [0, 150, 450];

/** Only here can a page bring the keyboard up again without a touch. */
const isAndroid = () => /android/i.test(navigator.userAgent);
/** The window and its keyboard go in either order, this close to each other. */
const TOGETHER = 1000;

type Writable = HTMLElement & Partial<Pick<HTMLInputElement, 'selectionStart' | 'selectionEnd'>>;

/** The focus put into the field anew is what makes the phone show its keyboard. */
function reopen(el: Writable) {
  const { selectionStart: start, selectionEnd: end } = el;
  el.blur();
  el.focus({ preventScroll: true });
  if (typeof start === 'number' && 'setSelectionRange' in el)
    (el as HTMLInputElement).setSelectionRange(start, end ?? start);
}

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
    const up = () => root.classList.contains('is-keyboard-open');
    let seen = -Infinity;
    let timers: number[] = [];
    // To show the field iOS moves the page up, even one with nothing to scroll, and may leave it so when
    // the keyboard is gone: an empty strip stays where the keyboard was.
    const settle = () => {
      if (isWriting() && full - view.height > KEYBOARD) return;
      const most = Math.max(0, root.scrollHeight - root.clientHeight);
      if (window.scrollY > most) window.scrollTo(0, most);
    };
    const mark = (open: boolean) => {
      if (open || up()) seen = performance.now();
      if (!open && up()) {
        timers.forEach((timer) => {
          window.clearTimeout(timer);
        });
        timers = SLIDES.map((after) => window.setTimeout(settle, after));
      }
      root.classList.toggle('is-keyboard-open', open);
    };
    const check = () => {
      if (view.scale > 1.01) return;
      const writing = isWriting();
      if (!writing || view.width !== width) {
        // The keyboard may still be on its way down here; the next resize puts the full height right.
        ({ width, height: full } = view);
      } else {
        full = Math.max(full, view.height);
      }
      mark(writing && full - view.height > KEYBOARD);
    };
    // Leaving a field shows the bar at once. The height is not read here: the keyboard is still up.
    const left = () => {
      // When the whole window loses the focus, as for a screenshot, the field is still the chosen one.
      if (!isWriting()) mark(false);
    };
    // From one field to the next the keyboard stays and nothing changes size.
    const entered = () => {
      const writing = isWriting();
      if (writing && full - view.height > KEYBOARD) mark(true);
    };
    // A screenshot takes the window's focus for a moment and the keyboard goes with it: it comes back,
    // unless the person went to another app or to another field.
    let lost: Element | null = null;
    const away = () => {
      const recent = up() || performance.now() - seen < TOGETHER;
      lost = isAndroid() && isWriting() && recent ? document.activeElement : null;
    };
    const hidden = () => {
      if (document.hidden) lost = null;
    };
    const back = () => {
      const el = lost;
      lost = null;
      if (!el) return;
      timers.push(
        window.setTimeout(() => {
          if (document.activeElement === el && !up()) reopen(el as Writable);
        }, 300),
      );
    };
    view.addEventListener('resize', check);
    document.addEventListener('focusout', left);
    document.addEventListener('focusin', entered);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('blur', away);
    window.addEventListener('focus', back);
    return () => {
      view.removeEventListener('resize', check);
      document.removeEventListener('focusout', left);
      document.removeEventListener('focusin', entered);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('blur', away);
      window.removeEventListener('focus', back);
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
      root.classList.remove('is-keyboard-open');
    };
  }, []);
}
