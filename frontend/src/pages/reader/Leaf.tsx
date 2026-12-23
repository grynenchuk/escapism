import './leaf.css';

import type { CSSProperties } from 'react';

import { RichPreview } from '@/shared/components/RichText';
import type { components } from '@/shared/api/schema';
import { Picture } from '@/shared/components/Picture';
import { hue } from '@/shared/lib/hue';

type Work = components['schemas']['WorkCard'];

/**
 * The face of a work: its picture or, without one, its own opening lines set on a coloured leaf.
 * Decorative: whatever carries it also names the work in text.
 */
export function Leaf({ work, className = '' }: { work: Work; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`leaf ${className}`}
      style={{ '--h': hue(work.slug) } as CSSProperties}
    >
      <Picture
        src={work.cover_url}
        fallback={
          <span className="leaf-lines">
            <span>
              <RichPreview text={work.excerpt || work.summary || work.title} />
            </span>
          </span>
        }
      />
    </span>
  );
}
