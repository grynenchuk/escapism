import type { ReactNode } from 'react';

import type { LeafKind } from './leafKind';

/* A sign for each kind of writing, drawn with one thin line as if engraved, 48 by 48. */

const SIGNS: Record<LeafKind, ReactNode> = {
  // A quill under a star.
  poetry: (
    <>
      <path d="M39 5C22 8 12 19 11 34c17-1 28-12 28-29z" />
      <path d="M39 5C27 14 17 25 8 43M19 27l11-2M25 19l10-2M15 33l9-1" />
      <path d="M11 7v7M7.5 10.500h7" />
    </>
  ),
  // An open book with a ribbon.
  prose: (
    <>
      <path d="M24 13C19 9 12 8 5 9v27c7-1 14 0 19 4 5-4 12-5 19-4V9c-7-1-14 0-19 4zM24 13v27" />
      <path d="M10 16c3 0 6 .5 9 2M10 22c3 0 6 .5 9 2M10 28c3 0 6 .5 9 2M38 16c-3 0-6 .5-9 2M38 22c-3 0-6 .5-9 2" />
      <path d="M33 26v11l3-2 3 2V26" />
    </>
  ),
  // A bound volume.
  book: (
    <>
      <path d="M14 5h23v32H15c-3 0-5 2-5 4V9c0-2 2-4 4-4zM10 41c0 2 2 3 5 3h22v-7" />
      <path d="M16 5v32" />
      <path d="M26.5 13l2 5 5 .4-4 3.2 1.3 5-4.3-2.8-4.3 2.8 1.3-5-4-3.2 5-.4z" />
    </>
  ),
  // A mask on ribbons.
  drama: (
    <>
      <path d="M9 10c10 4 20 4 30 0 2 15-3 28-15 32C12 38 7 25 9 10z" />
      <path d="M15 20c2-3 5-3 7 0M26 20c2-3 5-3 7 0M17 28c4 2 10 2 14 0-1 5-4 7-7 7s-6-2-7-7z" />
      <path d="M9 12c-4 2-6 6-5 11M39 12c4 2 6 6 5 11" />
    </>
  ),
  // A candle to think by.
  essay: (
    <>
      <path d="M24 4c5 5 6 9 0 13-6-4-5-8 0-13zM24 17v4" />
      <path d="M18 22c4-2 8-2 12 0v15H18zM22 22c0 4 0 6-1.5 8" />
      <path d="M9 37h30c-1 5-5 6-9 6H18c-4 0-8-1-9-6zM39 38c5-2 5-7 1-7" />
      <path d="M12 9l3 2M36 9l-3 2M10 17h4M38 17h-4" />
    </>
  ),
  // Spectacles over the lines.
  criticism: (
    <>
      <circle cx="14" cy="22" r="8" />
      <circle cx="34" cy="22" r="8" />
      <path d="M22 21c1-2 3-2 4 0M6 20L3 12M42 20l3-8M10 20c1-2 2-3 4-3M30 20c1-2 2-3 4-3" />
      <path d="M10 37h28M15 42h18" />
    </>
  ),
  // One page seen through another.
  translation: (
    <>
      <path d="M7 6h20v8M7 6v26h11M18 14h23v28H18z" />
      <path d="M11 12h11M11 17h4M11 22h4M23 21h13M23 26h13M23 31h9" />
      <path d="M31 8h7m-3-3 3 3-3 3M14 38H9m3 3-3-3 3-3" />
    </>
  ),
  // A constellation of one's own.
  fanfiction: (
    <>
      <path d="M8 38l9-13M20 23l8 5M31 26l5-12" strokeDasharray="1.5 2.5" />
      <path d="M38 4l1.5 5.500L45 11l-5.5 1.500L38 18l-1.5-5.500L31 11l5.5-1.500z" />
      <path d="M18 17l1.2 4 4 1.2-4 1.2-1.2 4-1.2-4-4-1.2 4-1.200z" />
      <path d="M30 24l1.2 4 4 1.2-4 1.2-1.2 4-1.2-4-4-1.2 4-1.200z" />
      <circle cx="7" cy="40" r="2" />
      <path d="M10 8v4M8 10h4M41 38v4M39 40h4" />
    </>
  ),
  // A cup beside the reading.
  'literary-blog': (
    <>
      <path d="M8 20h26v9c0 7-5 10-13 10S8 36 8 29zM34 23h3c6 0 6 10-1 10h-3" />
      <path d="M5 43h32M15 15c-3-3 3-5 0-9M21 15c-3-3 3-5 0-9M27 15c-3-3 3-5 0-9" />
      <path d="M14 26c4 2 10 2 14 0" />
    </>
  ),
  // A sealed letter.
  general: (
    <>
      <path d="M5 12h38v26H5zM5 13l19 15 19-15M5 37l13-13M43 37L30 24" />
      <circle cx="24" cy="28" r="4.5" />
      <path d="M24 26v4M22 28h4" />
    </>
  ),
};

/** Under the sign, how the text itself lies on the page: verse in uneven lines, prose in even ones. */
const VERSE = 'M13 54h22M16 58.500h16M11 63h26';
const EVEN = 'M12 54h27M9 58.500h30M9 63h19';

export function LeafArt({ kind }: { kind: LeafKind }) {
  return (
    <svg className="leaf-art" viewBox="0 0 48 66" aria-hidden="true">
      {SIGNS[kind]}
      <path className="leaf-art-lines" d={kind === 'poetry' ? VERSE : EVEN} />
    </svg>
  );
}
