import './book-face.css';

import type { CSSProperties } from 'react';

import { Leaf } from '@/pages/reader/Leaf';
import type { components } from '@/shared/api/schema';
import { hue } from '@/shared/lib/hue';

type Work = components['schemas']['WorkCard'];

/** A book stands as a book: spine and pages, on a shelf of its own colour. Without a cover it bears its title. */
export function BookFace({ work, className = '' }: { work: Work; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`book-face ${className}`}
      style={{ '--h': hue(work.slug) } as CSSProperties}
    >
      <span className="book">
        <Leaf work={{ ...work, excerpt: '', summary: '' }} className="book-cover" />
      </span>
    </span>
  );
}
