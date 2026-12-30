import { type RefObject, useEffect } from 'react';

import { isWriting, KEYBOARD, SLIDES } from '@/shared/lib/useKeyboard';

/**
 * Tells a full-screen window what the on-screen keyboard leaves of it: `--tall` is its height without a
 * keyboard, `--keys` how much the keyboard covers, `--seen-top` how far iOS has moved the page up. The
 * window itself keeps its size, so nothing in it jumps when the keyboard comes.
 */
export function useVisibleArea(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    const view = window.visualViewport;
    if (!el || !view) return;
    let { width } = view;
    let tall = 0;
    const fit = () => {
      if (view.scale > 1.01) return;
      const page = document.documentElement.clientHeight;
      // Android shrinks the page itself, so its height counts only while nobody writes.
      tall = isWriting() && view.width === width ? Math.max(tall, page) : page;
      ({ width } = view);
      const covered = tall - view.offsetTop - view.height;
      const open = isWriting() && tall - view.height > KEYBOARD;
      el.style.setProperty('--tall', `${String(tall)}px`);
      el.style.setProperty('--keys', `${String(open ? Math.max(0, covered) : 0)}px`);
      el.style.setProperty('--seen-top', `${String(open ? view.offsetTop : 0)}px`);
    };
    let timers: number[] = [];
    const later = () => {
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
      timers = SLIDES.map((after) => window.setTimeout(fit, after));
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    document.addEventListener('focusin', later);
    document.addEventListener('focusout', later);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
      document.removeEventListener('focusin', later);
      document.removeEventListener('focusout', later);
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, [ref]);
}
