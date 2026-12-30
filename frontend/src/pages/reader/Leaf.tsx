import './leaf.css';

import type { CSSProperties } from 'react';

import { RichPreview } from '@/shared/components/RichText';
import { Picture } from '@/shared/components/Picture';
import { plain } from '@/shared/lib/rich';

import { LeafArt } from './LeafArt';
import { kindHue, kindOf, type LeafWork } from './leafKind';

const longest = (text: string) => Math.max(...text.split(/\s+/).map((word) => word.length));

/**
 * The face of a work: its picture or, without one, its own opening lines on a leaf coloured and signed by
 * what it is, verse or prose or a play. Where words do not fit, the sign stands alone.
 * Decorative: whatever carries it also names the work in text.
 */
export function Leaf({ work, className = '' }: { work: LeafWork; className?: string }) {
  const kind = kindOf(work);
  const text = work.excerpt || work.summary || work.title;
  return (
    <span
      aria-hidden="true"
      className={`leaf ${className}`}
      data-kind={kind}
      style={
        { '--h': kindHue(kind, work.slug), '--longest': longest(plain(text)) } as CSSProperties
      }
    >
      <Picture
        src={work.cover_url}
        fallback={
          <span className="leaf-lines">
            <span>
              <RichPreview text={text} />
            </span>
            <LeafArt kind={kind} />
          </span>
        }
      />
    </span>
  );
}
