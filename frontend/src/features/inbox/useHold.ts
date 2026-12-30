import { type PointerEvent, useEffect, useRef } from 'react';

const HOLD = 450;

/**
 * A long press on something that can itself be pressed opens the actions of the message around it.
 * iPhones send no `contextmenu` for a long press, and a tap is taken by the thing itself.
 */
export function useHold() {
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const release = () => {
    window.clearTimeout(timer.current);
  };
  useEffect(() => release, []);
  return {
    /** Whether the press that has just ended was a long one: then it is not a tap. */
    wasHeld: () => held.current,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        held.current = false;
        if (event.pointerType !== 'touch') return;
        const { currentTarget: target, clientX, clientY } = event;
        timer.current = window.setTimeout(() => {
          held.current = true;
          target.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }),
          );
        }, HOLD);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (Math.abs(event.movementX) + Math.abs(event.movementY) > 4) release();
      },
      onPointerUp: release,
      onPointerCancel: release,
    },
  };
}
