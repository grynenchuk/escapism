import { useEffect } from 'react';

/** Hides the app's top bar and tab bar on phones while a conversation is open: the chat is the screen. */
export function useFullScreenChat(active: boolean) {
  useEffect(() => {
    if (!active) return;
    document.documentElement.classList.add('is-chat-open');
    return () => {
      document.documentElement.classList.remove('is-chat-open');
    };
  }, [active]);
}
