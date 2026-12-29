import { useEffect, useRef, useState } from 'react';

import type { Decor } from './api';
import { COLOURS, Light, nameSize, useGlow } from './Garland';
import { type Bulb, bulbs, type Curve, draw, loops, move, wave } from './wire';

/*
 * The wire in front of the name and on along the lower edge of the header, below the search, the buttons
 * and the person's picture, to its very end. The name may stand in another part of the frame, so where
 * it is is measured.
 */

type Tone = Decor['garland']['tone'];

interface Place {
  /** Of the header. */
  width: number;
  height: number;
  /** The left edge of the name, halfway up, and the size of it. */
  name: { x: number; y: number; width: number; size: number };
}

function measure(header: Element): Place | null {
  const scope = header.closest('[data-garland-scope]') ?? header;
  const name = [...scope.querySelectorAll('[data-garland-start]')].find(
    (one) => one.getBoundingClientRect().width > 0,
  )?.parentElement;
  if (!name) return null;
  const box = header.getBoundingClientRect();
  const from = name.getBoundingClientRect();
  return {
    width: box.width,
    height: box.height,
    name: {
      x: from.left - box.left,
      y: from.top - box.top + from.height / 2,
      ...nameSize(name),
    },
  };
}

interface Drawing {
  wire: Curve[];
  /** A finer thread twined around the wire. */
  twine: Curve[];
  lights: Bulb[];
}

function around({ width, height, name }: Place): Drawing {
  const place = (curves: Curve[]) => move(curves, name.x, name.y);
  const { over, across, behind, under } = loops(name.width, name.size);
  const front = place(under);
  const start = front[0]?.[3] ?? name;
  const line = [...front, ...wave(start, width, height - 7, height - 12)];
  return {
    wire: [...place(across), ...line],
    twine: wave(start, width, height - 11, height - 8),
    lights: [
      // Only on the way down: beside the name the strands run close together.
      ...bulbs(place(over), false).filter(({ y }) => y > 3 && y < name.y - name.size),
      ...bulbs(place(behind), false),
      // The one at the very edge would be cut in half.
      ...bulbs(line, true).filter(({ x }) => x < width - 8),
    ],
  };
}

function Wire({ tone, drawing }: { tone: Tone; drawing: Drawing }) {
  const glow = useGlow(tone);
  const colours = COLOURS[tone];
  return (
    <>
      {glow.defs}
      <path className="garland-twine" d={draw(drawing.twine)} />
      <path d={draw(drawing.wire)} stroke={glow.gold} />
      {drawing.lights.map((bulb, index) => (
        <Light
          key={index}
          {...bulb}
          late={index % 2 === 1}
          colour={colours[index % colours.length]}
          glow={glow.of(index)}
        />
      ))}
    </>
  );
}

/** Goes inside a positioned header. */
export function Thread({ tone }: { tone: Tone }) {
  const ref = useRef<SVGSVGElement>(null);
  const [place, setPlace] = useState<Place | null>(null);

  useEffect(() => {
    const header = ref.current?.parentElement;
    if (!header || typeof ResizeObserver !== 'function') return;
    const update = () => {
      const next = measure(header);
      setPlace((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    const observer = new ResizeObserver(update);
    observer.observe(header);
    const scope = header.closest('[data-garland-scope]') ?? header;
    for (const one of scope.querySelectorAll('[data-garland-start]')) {
      if (one.parentElement) observer.observe(one.parentElement);
    }
    return () => {
      observer.disconnect();
    };
  }, []);

  return (
    <svg ref={ref} className="garland-thread" aria-hidden="true">
      {place ? <Wire tone={tone} drawing={around(place)} /> : null}
    </svg>
  );
}

const STRAND = 20;

/** A piece of the same wire by itself, from edge to edge. */
export function Strand({ tone }: { tone: Tone }) {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const strand = ref.current;
    if (!strand || typeof ResizeObserver !== 'function') return;
    // A closed panel has no width: it is measured when it opens.
    const observer = new ResizeObserver(() => {
      setWidth(strand.clientWidth);
    });
    observer.observe(strand);
    return () => {
      observer.disconnect();
    };
  }, []);

  const start = { x: 0, y: 6 };
  const wire = wave(start, width, STRAND - 7, STRAND - 13);
  const drawing = {
    wire,
    twine: wave(start, width, STRAND - 12, STRAND - 8),
    lights: bulbs(wire, true).filter(({ x }) => x < width - 8),
  };
  return (
    <svg ref={ref} className="garland-strand" height={STRAND} aria-hidden="true">
      {width ? <Wire tone={tone} drawing={drawing} /> : null}
    </svg>
  );
}
