import { useId } from 'react';

const SPARK =
  'M12 1c.9 6.2 4.8 10.1 11 11-6.2.9-10.1 4.8-11 11-.9-6.2-4.8-10.1-11-11C7.2 11.1 11.1 7.2 12 1Z';

/**
 * The currency's sign: a four-pointed spark of polished gold with a glint at its heart. Always next to
 * a number that is also read aloud.
 */
export function Spark({ size = 16, glow = false }: { size?: number; glow?: boolean }) {
  // Used inside url(#…): only characters that need no escaping.
  const id = `spark${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg
      className={`eco-spark ${glow ? 'is-glowing' : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`${id}-gold`}
          x1="3"
          y1="2"
          x2="21"
          y2="22"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#fff4c2" />
          <stop offset="0.35" stopColor="#ffc93c" />
          <stop offset="0.7" stopColor="#f08a24" />
          <stop offset="1" stopColor="#c2410c" />
        </linearGradient>
        <radialGradient id={`${id}-core`} cx="12" cy="12" r="5" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill={`url(#${id}-gold)`} d={SPARK} />
      <path fill="none" stroke="#7c2d12" strokeOpacity="0.35" strokeWidth="0.6" d={SPARK} />
      <circle cx="12" cy="12" r="5" fill={`url(#${id}-core)`} />
    </svg>
  );
}

/** An amount of Sparks: the sign and the number, with the word for screen readers. */
export function Amount({
  value,
  signed = false,
  size = 16,
}: {
  value: number;
  signed?: boolean;
  size?: number;
}) {
  return (
    <span className="eco-amount">
      <Spark size={size} />
      <span>
        {signed && value > 0 ? '+' : ''}
        {value.toLocaleString('uk-UA')}
      </span>
      <span className="sr-only"> Іскорок</span>
    </span>
  );
}
