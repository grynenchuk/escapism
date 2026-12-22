import sprite from './avatars.webp';

export const AVATAR_COUNT = 8;

/** One of the eight ready portraits, cut from a sheet of four by two. */
export function Avatar({ index, className = '' }: { index: number; className?: string }) {
  return (
    <span
      role="img"
      aria-label={`Аватар ${String(index + 1)}`}
      className={`sim-portrait ${className}`}
      style={{
        backgroundImage: `url(${sprite})`,
        backgroundPosition: `${String(((index % 4) * 100) / 3)}% ${String(Math.floor(index / 4) * 100)}%`,
      }}
    />
  );
}
