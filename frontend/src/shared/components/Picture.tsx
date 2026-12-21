import { type ReactNode, useState } from 'react';

/** A picture that steps aside when there is none or its file does not load, for `fallback` instead. */
export function Picture({
  src,
  className,
  fallback = null,
}: {
  src: string | null;
  className?: string;
  fallback?: ReactNode;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (!src || src === broken) return fallback;
  return (
    <img
      className={className}
      src={src}
      alt=""
      loading="lazy"
      onError={() => {
        setBroken(src);
      }}
    />
  );
}
