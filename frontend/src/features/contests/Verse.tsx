import './poems.css';

import type { ReactNode } from 'react';

/** A poem as it is read: its title, its lines as one block and the author's name under the last one. */
export function Verse({
  title,
  body,
  author,
  heading: Title = 'p',
  empty = false,
  folded = false,
}: {
  title: string;
  body: string;
  author?: ReactNode;
  heading?: 'h3' | 'p';
  /** The lines are a hint, not a poem yet. */
  empty?: boolean;
  folded?: boolean;
}) {
  return (
    <>
      <Title className="poem-title">{title}</Title>
      <div className="poem-text">
        <p
          className={`poem-body ${folded ? 'line-clamp-[10]' : ''}`}
          data-empty={empty || undefined}
          data-folded={folded || undefined}
        >
          {body}
        </p>
        {author ? <p className="poem-author">{author}</p> : null}
      </div>
    </>
  );
}
