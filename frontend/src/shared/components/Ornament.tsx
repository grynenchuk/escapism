import './ornament.css';

import { Fragment, type ReactNode, useMemo } from 'react';

import { type OrnamentId, ORNAMENTS, splitOrnaments } from '@/shared/lib/ornaments';

/** A five-pointed star around (x, y). */
const star = (x: number, y: number, r: number) =>
  `M${[0, 1, 2, 3, 4]
    .map((at) => {
      const turn = ((at * 144 - 90) * Math.PI) / 180;
      return `${(x + r * Math.cos(turn)).toFixed(1)} ${(y + r * Math.sin(turn)).toFixed(1)}`;
    })
    .join('L')}Z`;

/** A spark with four drawn-in sides. */
const spark = (x: number, y: number, r: number) =>
  `M${String(x)} ${String(y - r)}Q${String(x)} ${String(y)} ${String(x + r)} ${String(y)}Q${String(x)} ${String(y)} ${String(x)} ${String(y + r)}Q${String(x)} ${String(y)} ${String(x - r)} ${String(y)}Q${String(x)} ${String(y)} ${String(x)} ${String(y - r)}Z`;

/** Six rays with barbs. */
const flake = (x: number, y: number, r: number) =>
  [0, 60, 120, 180, 240, 300]
    .map((angle) => {
      const at = (length: number, off: number) => {
        const turn = ((angle + off) * Math.PI) / 180;
        return `${(x + length * Math.cos(turn)).toFixed(1)} ${(y + length * Math.sin(turn)).toFixed(1)}`;
      };
      return `M${String(x)} ${String(y)}L${at(r, 0)}M${at(r * 0.6, 0)}L${at(r * 0.85, 22)}M${at(r * 0.6, 0)}L${at(r * 0.85, -22)}`;
    })
    .join('');

function Flower({ x, r }: { x: number; r: number }) {
  return (
    <>
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          cx={x}
          cy={12 - r / 2}
          rx={r / 3}
          ry={r / 2}
          transform={`rotate(${String(angle)} ${String(x)} 12)`}
        />
      ))}
      <circle cx={x} cy={12} r={r / 6} className="orn-fill" />
    </>
  );
}

// One side of the vine and of the curl; the other is its mirror.
const VINE =
  'M50 13C42 13 40 6 32 7S22 17 14 15S6 8 11 7S16 11 13 12M32 7Q34 2 40 3Q38 8 32 7M24 14Q22 20 16 21Q18 15 24 14';
const CURL = 'M52 12C44 4 34 5 30 11S20 20 14 16S12 8 18 9S22 14 19 14M30 11Q22 6 6 12';
const mirrored = 'translate(120 0) scale(-1 1)';

const DRAWN: Record<OrnamentId, ReactNode> = {
  stars: <path className="orn-fill" d={star(36, 12, 5) + star(60, 12, 5) + star(84, 12, 5)} />,
  asterism: (
    <path className="orn-fill" d={star(60, 7, 5.5) + star(50, 17, 5.5) + star(70, 17, 5.5)} />
  ),
  vine: (
    <>
      <path d={VINE} />
      <path d={VINE} transform={mirrored} />
      <path className="orn-fill" d="M60 18C52 13 52 6 57 6Q60 6 60 9Q60 6 63 6C68 6 68 13 60 18Z" />
    </>
  ),
  heart: (
    <path
      className="orn-fill"
      d="M60 22C46 14 47 3 54 3Q59 3 60 8Q61 3 66 3C73 3 74 14 60 22ZM44 14Q36 6 24 12Q36 18 44 14ZM76 14Q84 6 96 12Q84 18 76 14Z"
    />
  ),
  wave: (
    <path d="M12 9q8-7 16 0t16 0t16 0t16 0t16 0t16 0M24 17q6-5 12 0t12 0t12 0t12 0t12 0t12 0" />
  ),
  curl: (
    <>
      <path d={CURL} />
      <path d={CURL} transform={mirrored} />
      <circle className="orn-fill" cx={60} cy={12} r={2.6} />
    </>
  ),
  moon: (
    <path
      className="orn-fill"
      d={`M36 3A9 9 0 1 0 36 21A11 11 0 0 1 36 3ZM84 3A9 9 0 1 1 84 21A11 11 0 0 0 84 3Z${spark(60, 12, 8)}`}
    />
  ),
  bloom: (
    <>
      <Flower x={36} r={8} />
      <Flower x={60} r={11} />
      <Flower x={84} r={8} />
    </>
  ),
  snow: <path d={flake(34, 12, 7) + flake(60, 12, 10) + flake(86, 12, 7)} />,
  spark: <path className="orn-fill" d={spark(38, 14, 6) + spark(60, 11, 10) + spark(82, 14, 6)} />,
};

export function OrnamentArt({ id }: { id: OrnamentId }) {
  return (
    <svg className="orn-art" viewBox="0 0 120 24" aria-hidden="true" focusable="false">
      {DRAWN[id]}
    </svg>
  );
}

/* More than the widest text takes: what does not fit on the first line is cut off. */
const COPIES = Array.from({ length: 12 }, (_, at) => at);

/** An ornament between two parts of a text, repeated from one edge of the text to the other. */
export function OrnamentBreak({ id }: { id: OrnamentId }) {
  const name = ORNAMENTS.find((one) => one.id === id)?.name ?? '';
  return (
    <span className="orn-break" role="separator" aria-label={name}>
      {COPIES.map((at) => (
        <OrnamentArt key={at} id={id} />
      ))}
    </span>
  );
}

/** A text shown exactly as typed, but for its ornaments. The parent keeps line breaks. */
export function Ornamented({ text }: { text: string }) {
  const parts = useMemo(() => splitOrnaments(text), [text]);
  return parts.map((part, at) =>
    typeof part === 'string' ? (
      <Fragment key={at}>{part}</Fragment>
    ) : (
      <OrnamentBreak key={at} id={part.id} />
    ),
  );
}
