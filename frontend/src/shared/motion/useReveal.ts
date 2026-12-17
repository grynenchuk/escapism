import { useEffect } from 'react';

const SEEN = 'data-seen';

/**
 * The one reveal mechanism for `[data-reveal]` blocks. Mounted once by the layout, it also picks up
 * blocks that appear later (loaded data, a new page), so nothing can stay invisible. CSS hides a block
 * only while `html[data-reveal-ready]` is set: without this hook everything is simply shown.
 */
export function useRevealRoot(): void {
  useEffect(() => {
    if (typeof IntersectionObserver !== 'function' || typeof MutationObserver !== 'function')
      return;
    const root = document.documentElement;
    // Any visible pixel counts: a ratio threshold is never reached by a block taller than the screen.
    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute(SEEN, '');
        seen.unobserve(entry.target);
      }
    });
    const watch = (node: Element) => {
      const selector = `[data-reveal]:not([${SEEN}])`;
      if (node.matches(selector)) seen.observe(node);
      node.querySelectorAll(selector).forEach((item) => {
        seen.observe(item);
      });
    };
    const added = new MutationObserver((records) => {
      for (const record of records)
        record.addedNodes.forEach((node) => {
          if (node instanceof Element) watch(node);
        });
    });
    root.dataset['revealReady'] = '';
    watch(document.body);
    added.observe(document.body, { childList: true, subtree: true });
    return () => {
      added.disconnect();
      seen.disconnect();
      delete root.dataset['revealReady'];
    };
  }, []);
}
