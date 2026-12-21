import { useEffect } from 'react';

/** Hides the app's top bar and tab bar on phones while a conversation is open: the chat is the screen. */
export function useFullScreenChat(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    root.classList.add('is-chat-open');
    // iOS lays the keyboard over the page instead of shrinking it: follow what is actually visible.
    const view = window.visualViewport;
    const fit = () => {
      if (!view || view.scale > 1) return;
      root.style.setProperty('--chat-height', `${String(view.height)}px`);
      root.style.setProperty('--chat-top', `${String(view.offsetTop)}px`);
    };
    fit();
    view?.addEventListener('resize', fit);
    view?.addEventListener('scroll', fit);
    return () => {
      root.classList.remove('is-chat-open');
      root.style.removeProperty('--chat-height');
      root.style.removeProperty('--chat-top');
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
    };
  }, [active]);
}
