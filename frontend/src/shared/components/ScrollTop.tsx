import './ScrollTop.css';

import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';

/** How far down a page or a column has to be for the way back to be offered. */
const FAR = 500;

/**
 * «Нагору» for whatever was scrolled last: the window, or a tall column that scrolls on its own, as the
 * writing pages have on a wide screen.
 */
export function ScrollTop() {
  const { pathname } = useLocation();
  const [area, setArea] = useState<{ box: Element; path: string } | null>(null);

  useEffect(() => {
    const look = (event: Event) => {
      const box = event.target instanceof Element ? event.target : document.documentElement;
      // Short lists and menus that scroll are not the page.
      if (box.clientHeight < window.innerHeight / 2) return;
      const top = box === document.documentElement ? window.scrollY : box.scrollTop;
      setArea(top > FAR ? { box, path: pathname } : null);
    };
    // Scrolling does not bubble, so columns are heard on the way down.
    document.addEventListener('scroll', look, true);
    return () => {
      document.removeEventListener('scroll', look, true);
    };
  }, [pathname]);

  // What was scrolled on the page before is not this one.
  if (area?.path !== pathname) return null;
  // In a conversation the corner belongs to the send button.
  if (/^\/(chat|messages\/)/.test(pathname)) return null;
  return (
    <button
      type="button"
      className="scroll-top"
      aria-label="Нагору"
      onClick={() => {
        const box = area.box === document.documentElement ? window : area.box;
        box.scrollTo({ top: 0, behavior: 'smooth' });
      }}
    >
      <ArrowUp aria-hidden="true" size={20} />
    </button>
  );
}
