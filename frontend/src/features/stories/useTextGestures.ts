import { type MouseEvent, type PointerEvent, type WheelEvent, useRef, useState } from 'react';

import type { StoryPlace } from './api';
import { place, stretch, turn } from './textStyle';

/** What was tapped: a text, another part of the story by its name, or the empty story. */
export type Tapped = number | string | null;

interface Point {
  x: number;
  y: number;
}
interface Grip {
  /** The text in hand, or null when the finger is on something else. */
  index: number | null;
  fingers: Map<number, Point>;
  /** Where the fingers and the text were when the number of fingers last changed. */
  from: { middle: Point; apart: number; angle: number; item: StoryPlace } | null;
  start: Point;
  moved: boolean;
}

/** A finger never stands quite still: up to here it is a tap. */
const TAP = 6;
/** How near to the middle, in per cent, a text is drawn to it. */
const NEAR = 1.6;
/** The bin at the foot of the story. */
const BIN = { width: 64, height: 88 };

const between = (fingers: Map<number, Point>) => {
  const [a, b] = [...fingers.values()];
  if (!a) return { middle: { x: 0, y: 0 }, apart: 0, angle: 0 };
  if (!b) return { middle: a, apart: 0, angle: 0 };
  return {
    middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    apart: Math.hypot(b.x - a.x, b.y - a.y),
    angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
  };
};

const targetOf = (target: EventTarget): Tapped => {
  const el = target instanceof Element ? target : null;
  const text = el?.closest<HTMLElement>('[data-text]')?.dataset['text'];
  if (text !== undefined) return Number(text);
  return el?.closest<HTMLElement>('[data-part]')?.dataset['part'] ?? null;
};

/**
 * The hands on a story: one finger moves a text, two stretch and turn it, a tap opens it, and a text
 * dropped into the bin is gone. All of it is heard by the story itself, so the second finger may land
 * beside a text too small for both.
 */
export function useTextGestures({
  texts,
  onChange,
  onRemove,
  onTap,
}: {
  /** The texts, and after them the card, if there is one. */
  texts: StoryPlace[];
  onChange: (index: number, patch: Partial<StoryPlace>) => void;
  onRemove: (index: number) => void;
  onTap: (tapped: Tapped) => void;
}) {
  const grip = useRef<Grip | null>(null);
  const tapped = useRef<{ what: Tapped } | null>(null);
  const [held, setHeld] = useState<{
    index: number;
    centred: { x: boolean; y: boolean };
    binned: boolean;
  } | null>(null);

  const hold = (now: Grip) => {
    const item = now.index === null ? undefined : texts[now.index];
    now.from = item ? { ...between(now.fingers), item } : null;
  };

  const down = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button, label')) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = { x: event.clientX, y: event.clientY };
    let now = grip.current;
    if (!now) {
      const what = targetOf(event.target);
      now = {
        index: typeof what === 'number' ? what : null,
        fingers: new Map(),
        from: null,
        start: at,
        moved: false,
      };
      grip.current = now;
      tapped.current = { what };
    }
    if (now.fingers.size > 1) return;
    now.fingers.set(event.pointerId, at);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (now.fingers.size === 2) {
      now.moved = true;
      tapped.current = null;
      if (now.index === null && texts.length) {
        // Two fingers on the bare story take the text nearest to them.
        const { middle } = between(now.fingers);
        const far = (item: StoryPlace) =>
          Math.hypot(
            box.left + (item.x / 100) * box.width - middle.x,
            box.top + (item.y / 100) * box.height - middle.y,
          );
        now.index = texts.reduce(
          (best, item, index) => (far(item) < far(texts[best] ?? item) ? index : best),
          0,
        );
      }
    }
    hold(now);
  };

  const move = (event: PointerEvent<HTMLElement>) => {
    const now = grip.current;
    if (!now?.fingers.has(event.pointerId)) return;
    now.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!now.moved) {
      if (Math.hypot(event.clientX - now.start.x, event.clientY - now.start.y) < TAP) return;
      now.moved = true;
      tapped.current = null;
    }
    const { from, index } = now;
    if (index === null || !from) return;
    const box = event.currentTarget.getBoundingClientRect();
    const { middle, apart, angle } = between(now.fingers);
    let x = from.item.x + ((middle.x - from.middle.x) / box.width) * 100;
    let y = from.item.y + ((middle.y - from.middle.y) / box.height) * 100;
    const centred = { x: Math.abs(x - 50) < NEAR, y: Math.abs(y - 50) < NEAR };
    if (centred.x) x = 50;
    if (centred.y) y = 50;
    const binned =
      now.fingers.size === 1 &&
      Math.abs(middle.x - (box.left + box.width / 2)) < BIN.width &&
      middle.y > box.bottom - BIN.height;
    const news =
      (centred.x && !held?.centred.x) ||
      (centred.y && !held?.centred.y) ||
      (binned && !held?.binned);
    // Not every browser can: Safari has no vibration at all.
    if (news && 'vibrate' in navigator) navigator.vibrate(8);
    setHeld({ index, centred, binned });
    onChange(index, {
      x: place(x),
      y: place(y),
      ...(from.apart > 0 && apart > 0
        ? {
            scale: stretch((from.item.scale * apart) / from.apart),
            angle: turn(from.item.angle + angle - from.angle),
          }
        : {}),
    });
  };

  const up = (event: PointerEvent<HTMLElement>) => {
    const now = grip.current;
    if (!now?.fingers.delete(event.pointerId)) return;
    if (now.fingers.size) {
      hold(now);
      return;
    }
    grip.current = null;
    setHeld(null);
    if (event.type === 'pointercancel') tapped.current = null;
    else if (held?.binned) onRemove(held.index);
  };

  return {
    held,
    hands: {
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: up,
      // A tap acts on the click and not before it: only then does iOS let a page call the keyboard.
      onClick: (event: MouseEvent<HTMLElement>) => {
        const tap = tapped.current;
        tapped.current = null;
        if (tap && !(event.target as Element).closest('button, label')) onTap(tap.what);
      },
      onWheel: (event: WheelEvent<HTMLElement>) => {
        const index = targetOf(event.target);
        const item = typeof index === 'number' ? texts[index] : undefined;
        if (typeof index !== 'number' || !item) return;
        // With Shift the wheel of some mice reports itself as a sideways one.
        const way = event.deltaY || event.deltaX;
        onChange(
          index,
          event.shiftKey
            ? { angle: turn(item.angle + Math.sign(way) * 5) }
            : { scale: stretch(item.scale * Math.exp(-way * 0.001)) },
        );
      },
    },
  };
}
