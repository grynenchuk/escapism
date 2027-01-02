import { useState } from 'react';

/**
 * The person's own picture, over what stands for it (`letters`) until it has come or when it does not
 * load. Everywhere it is the small copy. `first` is for a face at the top of a page: it does not wait for
 * the layout and goes ahead of other pictures.
 */
export function Photo({
  id,
  letters,
  first = false,
}: {
  id: string;
  letters: string;
  first?: boolean | undefined;
}) {
  // By id: another picture of the same person starts anew.
  const [came, setCame] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <>
      {came === id ? null : <span className="feed-avatar-letters">{letters}</span>}
      {broken === id ? null : (
        <img
          className="feed-avatar-photo"
          src={`/api/v1/media/${id}/thumb`}
          alt=""
          width={320}
          height={320}
          decoding="async"
          loading={first ? 'eager' : 'lazy'}
          fetchPriority={first ? 'high' : 'auto'}
          onLoad={() => {
            setCame(id);
          }}
          onError={() => {
            setBroken(id);
          }}
        />
      )}
    </>
  );
}
