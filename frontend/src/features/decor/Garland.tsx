import { useEffect, useId, useRef, useState } from 'react';

import type { Decor } from './api';
import { type Bulb, draw, loops } from './wire';

type Tone = Decor['garland']['tone'];

export const COLOURS: Record<Tone, [string, ...string[]]> = {
  warm: ['#efb65a'],
  festive: ['#d9707a', '#efb65a', '#6fae8c', '#7fa6d6'],
};

/** The soft light of each colour, to be defined in every drawing that uses it. */
export function useGlow(tone: Tone) {
  const id = useId();
  const colours = COLOURS[tone];
  return {
    gold: `url(#${id}-gold)`,
    of: (index: number) => `url(#${id}-${String(index % colours.length)})`,
    defs: (
      <defs>
        {/* Light runs along the wire as along real gold thread. */}
        <linearGradient
          id={`${id}-gold`}
          gradientUnits="userSpaceOnUse"
          x2="90"
          y2="12"
          spreadMethod="reflect"
        >
          <stop offset="0" stopColor="#a87c3c" />
          <stop offset="0.55" stopColor="#d3a65a" />
          <stop offset="1" stopColor="#f0d192" />
        </linearGradient>
        {colours.map((colour, index) => (
          <radialGradient key={colour} id={`${id}-${String(index)}`}>
            <stop offset="0" stopColor={colour} stopOpacity="0.6" />
            <stop offset="0.35" stopColor={colour} stopOpacity="0.2" />
            <stop offset="1" stopColor={colour} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
    ),
  };
}

/** A drop hanging from the wire on a short stem, or a bead on the wire above the letters. */
export function Light({
  x,
  y,
  size,
  hangs,
  colour,
  glow,
  late,
}: Bulb & {
  colour: string | undefined;
  glow: string;
  /** Glows while the others dim. */
  late: boolean;
}) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${String(size)})`}>
      <circle
        className={late ? 'garland-glow garland-glow-late' : 'garland-glow'}
        cy={hangs ? 5.4 : 0}
        r="11"
        fill={glow}
      />
      {hangs ? (
        <>
          <path className="garland-stem" d="M0 0V2.6" />
          <path d="M0 2.2C2.5 4.6 2.3 8 0 8S-2.5 4.6 0 2.2Z" fill={colour} />
          <circle cy="6" r="0.9" fill="#fff8e6" />
        </>
      ) : (
        <>
          <circle r="1.7" fill={colour} />
          <circle r="0.8" fill="#fff8e6" />
        </>
      )}
    </g>
  );
}

/** The size of the letters and the width of the name that holds the garland. */
export function nameSize(name: Element) {
  return {
    width: name.getBoundingClientRect().width,
    size: parseFloat(getComputedStyle(name).fontSize),
  };
}

/**
 * The strands that pass behind the letters. Everything in front is one line with the rest of the header's
 * wire (Thread.tsx), which finds the name by this drawing.
 */
export function Garland() {
  const ref = useRef<SVGSVGElement>(null);
  const [path, setPath] = useState('');

  useEffect(() => {
    const name = ref.current?.parentElement;
    if (!name || typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(() => {
      const { width, size } = nameSize(name);
      const { over, behind } = loops(width, size);
      setPath(draw([...over, ...behind]));
    });
    observer.observe(name);
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <svg
      ref={ref}
      className="garland"
      width="1"
      height="1"
      aria-hidden="true"
      data-testid="garland"
      data-garland-start=""
    >
      <path d={path} />
    </svg>
  );
}
