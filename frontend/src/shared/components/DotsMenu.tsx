import './dots-menu.css';

import { MoreHorizontal } from 'lucide-react';
import { type ReactNode, useId, useRef } from 'react';

/**
 * Three dots that open a short list of actions. A native popover, so it stands above cards and windows
 * alike and closes on a tap beside it.
 */
export function DotsMenu({
  label,
  title,
  className = '',
  disabled = false,
  children,
}: {
  label: string;
  title: string;
  className?: string;
  disabled?: boolean;
  /** The actions: links and buttons. Any of them closes the list. */
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  /** Under the button, or over it where the screen ends; never past its edges. */
  const place = () => {
    const box = button.current?.getBoundingClientRect();
    const list = menu.current;
    if (!box || !list) return;
    const { offsetWidth: width, offsetHeight: height } = list;
    const below = box.bottom + 4;
    const top = below + height > window.innerHeight - 8 ? box.top - height - 4 : below;
    list.style.top = `${String(Math.max(8, top))}px`;
    list.style.left = `${String(Math.max(8, Math.min(box.right, window.innerWidth - 8) - width))}px`;
  };
  const close = () => {
    menu.current?.hidePopover();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`dots-button ${className}`}
        popoverTarget={id}
        aria-label={label}
        title={title}
        disabled={disabled}
      >
        <MoreHorizontal aria-hidden="true" size={20} />
      </button>
      {/* The keyboard reaches the actions themselves; their clicks pass through here. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        ref={menu}
        id={id}
        popover="auto"
        className="dots-menu"
        onClick={(event) => {
          if ((event.target as Element).closest('a, button')) close();
        }}
        onToggle={(event) => {
          if (event.newState !== 'open') return;
          place();
          // It would stay in place while what it belongs to goes away under it.
          window.addEventListener('scroll', close, { capture: true, passive: true, once: true });
        }}
      >
        {children}
      </div>
    </>
  );
}
