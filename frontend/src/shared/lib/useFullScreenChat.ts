import { useEffect } from 'react';

import { isWriting, KEYBOARD, SLIDES } from './useKeyboard';

/** Hides the app's top bar and tab bar on phones while a conversation is open: the chat is the screen. */
export function useFullScreenChat(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.classList.add('is-chat-open');
    const view = window.visualViewport;
    const whole = () => {
      root.style.removeProperty('--chat-height');
      root.style.removeProperty('--chat-top');
    };
    // iOS lays the keyboard over the page instead of shrinking it: then the chat takes what is visible.
    // Only then: once the keyboard is gone Safari may go on reporting where the page had been moved to,
    // also after a return from another app, and the head of the chat would hang in the middle of the screen
    // with the field below its edge.
    const fit = () => {
      if (!view || view.scale > 1.01) return;
      const covered = root.clientHeight - view.height;
      if (!isWriting() || covered < KEYBOARD) {
        whole();
        return;
      }
      root.style.setProperty('--chat-height', `${String(view.height)}px`);
      root.style.setProperty('--chat-top', `${String(Math.min(view.offsetTop, covered))}px`);
    };
    // The focus goes from one field to another through a moment without any.
    // The last sizes come late, sometimes with no event to tell of them.
    let timers: number[] = [];
    const left = () => {
      window.requestAnimationFrame(fit);
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
      timers = SLIDES.map((after) => window.setTimeout(fit, after));
    };
    fit();
    view?.addEventListener('resize', fit);
    view?.addEventListener('scroll', fit);
    document.addEventListener('focusin', fit);
    document.addEventListener('focusout', left);
    document.addEventListener('visibilitychange', left);
    window.addEventListener('pageshow', left);
    return () => {
      root.classList.remove('is-chat-open');
      whole();
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
      document.removeEventListener('focusin', fit);
      document.removeEventListener('focusout', left);
      document.removeEventListener('visibilitychange', left);
      window.removeEventListener('pageshow', left);
      timers.forEach((timer) => {
        window.clearTimeout(timer);
      });
    };
  }, [active]);
}
