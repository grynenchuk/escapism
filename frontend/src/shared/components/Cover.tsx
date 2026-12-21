import './cover.css';

import { type CSSProperties, type ReactNode, useState } from 'react';

import { hue } from '@/shared/lib/hue';

/**
 * A large picture for an event or a community. Without one (or when it fails to load) it is a calm
 * field of colour with a large initial, the same for the same name every time.
 */
export function Cover({
  src,
  name,
  className = '',
  eager = false,
  children,
}: {
  src: string | null;
  name: string;
  className?: string;
  eager?: boolean;
  /** Laid over the picture: a date, a state, the title of a page. */
  children?: ReactNode;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const shown = src && src !== broken ? src : null;
  return (
    <div className={`cover ${className}`} style={{ '--h': hue(name) } as CSSProperties}>
      {shown ? (
        <img
          src={shown}
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          onError={() => {
            setBroken(shown);
          }}
        />
      ) : (
        <span aria-hidden="true" className="cover-initial">
          {name.trim().charAt(0).toUpperCase()}
        </span>
      )}
      {children}
    </div>
  );
}
