import './leaf.css';

import type { CSSProperties } from 'react';

import { RichPreview } from '@/shared/components/RichText';
import type { components } from '@/shared/api/schema';
import { Picture } from '@/shared/components/Picture';
import { hue } from '@/shared/lib/hue';
import { plain } from '@/shared/lib/rich';

type Work = components['schemas']['WorkCard'];

/** The first letter or digit of a title, past the quotes and dashes it may begin with. */
const initial = (title: string) => (/[\p{L}\p{N}]/u.exec(title)?.[0] ?? '«').toUpperCase();

const longest = (text: string) => Math.max(...text.split(/\s+/).map((word) => word.length));

/**
 * The face of a work: its picture or, without one, its own opening lines set on a coloured leaf.
 * Decorative: whatever carries it also names the work in text.
 */
export function Leaf({ work, className = '' }: { work: Work; className?: string }) {
  const text = work.excerpt || work.summary || work.title;
  return (
    <span
      aria-hidden="true"
      className={`leaf ${className}`}
      style={{ '--h': hue(work.slug), '--longest': longest(plain(text)) } as CSSProperties}
    >
      <Picture
        src={work.cover_url}
        fallback={
          <span className="leaf-lines">
            <span>
              <RichPreview text={text} />
            </span>
            <b className="leaf-initial">{initial(work.title)}</b>
          </span>
        }
      />
    </span>
  );
}
