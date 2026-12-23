import type { Work } from './volumes';

/** What is stamped on the spine. The same on the shelf and in flight, so the lettering never changes. */
export function SpineFace({ work }: { work: Work }) {
  return (
    <>
      <span className="bc-name">
        <strong>{work.title}</strong>
        <em>{work.author.alias}</em>
      </span>
      <small>{work.format === 'book' ? '❦' : `${String(work.minutes)}′`}</small>
    </>
  );
}
