import {
  Bold,
  Code,
  EyeOff,
  Italic,
  Link2Off,
  type LucideIcon,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Underline,
} from 'lucide-react';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { RichFieldElement } from '@/shared/components/RichField';
import type { Style } from '@/shared/lib/richDoc';

const STYLES: Record<Style, { label: string; Icon: LucideIcon }> = {
  bold: { label: 'жирний', Icon: Bold },
  italic: { label: 'курсив', Icon: Italic },
  underline: { label: 'підкреслення', Icon: Underline },
  strike: { label: 'закреслення', Icon: Strikethrough },
  mono: { label: 'моноширинний', Icon: Code },
  spoiler: { label: 'спойлер', Icon: EyeOff },
  quote: { label: 'цитату', Icon: Quote },
  link: { label: 'посилання', Icon: Link2Off },
};

/** Long enough to carry the pointer from the words up to the buttons. */
const LINGER = 350;

/**
 * Stands by marked words the pointer is over (or that were tapped) and offers to take each style off.
 * `quiet` while there is a selection: the bar of marks is there then.
 */
export function StyleHint({
  field,
  quiet,
}: {
  field: RefObject<RichFieldElement | null>;
  quiet: boolean;
}) {
  const [over, setOver] = useState<{ node: HTMLElement; styles: Style[] } | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const stay = () => {
    window.clearTimeout(timer.current);
  };
  const leave = () => {
    stay();
    timer.current = window.setTimeout(() => {
      setOver(null);
    }, LINGER);
  };

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const look = (event: Event) => {
      const target = event.target as Node;
      const styles = el.stylesAt(target);
      window.clearTimeout(timer.current);
      if (styles) setOver(styles);
      else
        timer.current = window.setTimeout(() => {
          setOver(null);
        }, LINGER);
    };
    const away = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setOver(null);
      }, LINGER);
    };
    // Typing moves the words from under the buttons.
    const gone = () => {
      window.clearTimeout(timer.current);
      setOver(null);
    };
    el.addEventListener('pointerover', look);
    el.addEventListener('click', look);
    el.addEventListener('pointerleave', away);
    el.addEventListener('input', gone);
    el.addEventListener('keydown', gone);
    return () => {
      window.clearTimeout(timer.current);
      el.removeEventListener('pointerover', look);
      el.removeEventListener('click', look);
      el.removeEventListener('pointerleave', away);
      el.removeEventListener('input', gone);
      el.removeEventListener('keydown', gone);
    };
  }, [field]);

  const shown = !quiet && over?.node.isConnected ? over : null;

  useLayoutEffect(() => {
    if (!shown || !anchor.current || !box.current) return;
    const at = anchor.current.getBoundingClientRect();
    // The first line of the words, where they run over several.
    const words = shown.node.getClientRects()[0] ?? at;
    const left = words.left + words.width / 2 - at.left - box.current.offsetWidth / 2;
    // Under the words when there is no room over them.
    const over = words.top - box.current.offsetHeight - 10;
    box.current.style.top = `${String((over < 8 ? words.bottom + 10 : over) - at.top)}px`;
    box.current.style.left = `${String(
      Math.max(0, Math.min(left, at.width - box.current.offsetWidth)),
    )}px`;
  });

  const remove = (styles: Style[]) => {
    if (!shown) return;
    field.current?.unmark(shown.node, styles);
    setOver(null);
  };
  const button = (key: string, label: string, Icon: LucideIcon, styles: Style[]) => (
    <button
      key={key}
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => {
        remove(styles);
      }}
    >
      <Icon aria-hidden="true" size={16} />
    </button>
  );

  return (
    <div className="rt-anchor" ref={anchor}>
      {shown ? (
        // The pointer on the buttons keeps them there.
        <div className="rt-float rt-hint" ref={box} onPointerEnter={stay} onPointerLeave={leave}>
          <div className="rt-bar" role="toolbar" aria-label="Прибрати оформлення">
            <span aria-hidden="true">Прибрати</span>
            {shown.styles.map((style) =>
              button(style, `Прибрати ${STYLES[style].label}`, STYLES[style].Icon, [style]),
            )}
            {shown.styles.length > 1
              ? button('all', 'Прибрати все оформлення', RemoveFormatting, shown.styles)
              : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
