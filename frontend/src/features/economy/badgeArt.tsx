import type { ReactNode } from 'react';

/*
 * Badges of the first Escapism, which were thin lines, emoji or words there, modelled here in one
 * hand: lit from above on the left, with depth and small details. Keys are their numbers; a badge without a drawing of its own is cut from its emblem.
 */

/** Names of the gradient, from light to deep, and the plain middle and deep colours. */
export interface Paint {
  main: string;
  light: string;
  deep: string;
}

const glint = (d: string) => (
  <path
    d={d}
    fill="none"
    stroke="#fff"
    strokeOpacity="0.6"
    strokeWidth="2.4"
    strokeLinecap="round"
  />
);
const word = (text: string) =>
  function Word({ main }: Paint) {
    return (
      <>
        <rect x="0" y="12" width="48" height="24" rx="7" fill={main} />
        <text
          x="24"
          y="30"
          fill="#fff"
          fontFamily="Arial, sans-serif"
          fontSize={text.length > 3 ? 14 : 17}
          fontWeight="700"
          textAnchor="middle"
        >
          {text}
        </text>
      </>
    );
  };
const medal = (place: number) =>
  function Medal({ main, light, deep }: Paint) {
    return (
      <>
        <path d="M12 2h10l5 16h-9z" fill="#3f7fd0" />
        <path d="M36 2H26l-5 16h9z" fill="#2a5a9c" />
        <circle cx="24" cy="31" r="15" fill={main} />
        <circle
          cx="24"
          cy="31"
          r="11"
          fill="none"
          stroke={light}
          strokeOpacity="0.8"
          strokeWidth="1.6"
        />
        <text
          x="24"
          y="37"
          fill={deep}
          fontFamily="Arial, sans-serif"
          fontSize="17"
          fontWeight="700"
          textAnchor="middle"
        >
          {place}
        </text>
      </>
    );
  };
const comet = ({ main, light, deep }: Paint) => (
  <>
    <path d="M3 4l27 16-10 11z" fill={deep} opacity="0.35" />
    <path d="M14 3l18 17-7 6zM3 17l22 9-4 8z" fill={light} opacity="0.8" />
    <path
      d="M32 16.5l3.9 7.6 8.6 1.3-6.1 6.1 1.3 8.5L32 36.2 24.3 40l1.3-8.5-6.1-6.1 8.6-1.3z"
      fill={main}
    />
  </>
);
const pages = ({ main, deep }: Paint) => (
  <>
    <path d="M3 13c8-2.5 15-1.5 21 3v28c-6-4-13-5-21-3z" fill={main} />
    <path d="M45 13c-8-2.5-15-1.5-21 3v28c6-4 13-5 21-3z" fill={deep} />
    <path d="M6.5 10c7-2 13-1 17.5 4v26c-5-4-11-5-17.5-3.5z" fill="#fffaf0" />
    <path d="M41.5 10c-7-2-13-1-17.5 4v26c5-4 11-5 17.5-3.5z" fill="#ecdfc6" />
    <path
      d="M11 17q5-.5 9 2M11 23q5-.5 9 2M11 29q5-.5 9 2M37 17q-5-.5-9 2M37 23q-5-.5-9 2M37 29q-5-.5-9 2"
      fill="none"
      stroke="#a08a66"
      strokeWidth="1.7"
    />
  </>
);
const STARS = 'M8 34L17 17L29 23L41 8L38 38L29 23';

export const BADGE_ART: Record<number, (paint: Paint) => ReactNode> = {
  0: pages,
  2: () => (
    <>
      <path d="M7 5h4v41H7z" fill="#b98a3c" />
      <circle cx="9" cy="4" r="3" fill="#e9c46a" />
      <path d="M12 8c9-5 18 4 32-1v14c-14 5-23-4-32 1z" fill="#2f78d0" />
      <path d="M12 22c9-5 18 4 32-1v14c-14 5-23-4-32 1z" fill="#f7cc3b" />
      <path d="M22 6.6c5 .9 9 3 14 2.6v28c-5 .4-9-1.7-14-2.6z" fill="#fff" opacity="0.16" />
    </>
  ),
  4: ({ main }) => (
    <>
      <path
        d="M24 43C10 34 4 26 4 17.5 4 11 9 7 14.5 7c4 0 7.5 2.2 9.5 6 2-3.8 5.5-6 9.5-6C39 7 44 11 44 17.5 44 26 38 34 24 43z"
        fill={main}
      />
      {glint('M9.5 18c0-3 1.7-5 4.5-5.5')}
    </>
  ),
  9: ({ main, deep }) => (
    <>
      <path d="M33 5l10 10-26 26L7 31z" fill={main} />
      <path d="M38 10l5 5-26 26-5-5z" fill={deep} opacity="0.55" />
      <path d="M7 31l10 10L3 45z" fill="#f3d9ae" />
      <path d="M4.7 39.5l3.8 3.8L3 45z" fill="#3a2a20" />
      <path
        d="M33 5l2.5-2.5c1.5-1.5 4-1.5 5.5 0l4.5 4.5c1.5 1.5 1.5 4 0 5.5L43 15z"
        fill="#e58a94"
      />
      {glint('M31 11L13 29')}
    </>
  ),
  10: ({ main, deep }) => (
    <>
      <path d="M34 22h3a6.5 6.5 0 010 13h-5" fill="none" stroke={deep} strokeWidth="3.6" />
      <path d="M6 18h30v10c0 8-5 13-12 13h-6C11 41 6 36 6 28z" fill={main} />
      <ellipse cx="21" cy="18" rx="15" ry="3.8" fill="#4d2816" />
      <path d="M5 45h33" stroke={deep} strokeWidth="3" strokeLinecap="round" />
      <path
        d="M16 11c-3-3 3-5 0-9M26 11c-3-3 3-5 0-9"
        fill="none"
        stroke={deep}
        strokeOpacity="0.6"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {glint('M11 25c0 5 1 7 3 9')}
    </>
  ),
  12: ({ main, deep }) => (
    <>
      <path d="M16 24h16v18H16z" fill={main} />
      <path d="M27 24h5v18h-5z" fill={deep} opacity="0.4" />
      <path d="M24 25v-5" stroke="#4d2816" strokeWidth="2" />
      <path d="M24 1c5 6 7 9 7 12.5a7 7 0 01-14 0C17 10 19 7 24 1z" fill="#f59a23" />
      <path
        d="M24 9c2.5 3 3.3 4.5 3.3 6.3a3.3 3.3 0 01-6.6 0C20.7 13.5 21.5 12 24 9z"
        fill="#fff3c4"
      />
      <path d="M10 43h28" stroke={deep} strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  15: comet,
  18: ({ main, light, deep }) => (
    <>
      <path d="M12 30a9 9 0 01-1-18C13 5 19 2 25 2c7 0 12 4 13 10a9 9 0 01-1 18z" fill={main} />
      <path
        d="M14 35l-2 5M24 35l-3 9M35 35l-2 5"
        stroke={deep}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M12 17c0-4 4-9 10-10"
        fill="none"
        stroke={light}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </>
  ),
  22: ({ main }) => (
    <path
      d="M27 46c-5 1.5-10-.5-10-4.5 0-2 1.5-3.5 3.5-3.5s3.5 1.5 3.5 3.3c0 .9-.3 1.6-.8 2.2 3 .2 4.8-1.8 4.3-5l-.5-3C18 36.5 10 32 10 24.5 10 18 15 14 20.5 9.5 20 4 22 0 25.5 0 28.5 1 29 5 28.5 8c-.5 3-2.5 5.5-5 8l.8 5C31 20 36.5 23.5 36.5 28.5c0 3.7-2.5 6-6 6.8l.5 3.2c.8 4.3-1 6.7-4 7.5zM21.3 18.2C17.5 21.3 14.5 23 14.5 26.5c0 4 5 6 11.2 5.5l-1.2-7.3c-2 .5-3 2-2.5 3.8-2.5-1-3-5.5 1.7-7zm5.9 6.3l1.2 7.2c4.5-1.2 4.2-7.2-1.2-7.2zM22.8 11.2c2.7-2.5 3.7-4.7 3.2-7-2 0-3.7 3-3.2 7z"
      fill={main}
      fillRule="evenodd"
    />
  ),
  24: ({ main, light, deep }) => (
    <>
      <path d="M1 24C8 12 16 8 24 8s16 4 23 16c-7 12-15 16-23 16S8 36 1 24z" fill={deep} />
      <path
        d="M5.5 24C11 15 17 12 24 12s13 3 18.5 12C37 33 31 36 24 36S11 33 5.5 24z"
        fill="#fffaf2"
      />
      <circle cx="24" cy="24" r="11" fill={main} />
      <circle cx="24" cy="24" r="5" fill="#17131c" />
      <circle cx="28" cy="20" r="2.6" fill="#fff" />
      <path d="M16 26a8.5 8.5 0 005 6" fill="none" stroke={light} strokeWidth="1.8" />
    </>
  ),
  27: ({ main, light }) => (
    <>
      <circle cx="24" cy="24" r="22" fill="#231f2b" />
      <path
        d="M24 24L10 7a22 22 0 0112-5zM24 24l14 17a22 22 0 01-12 5z"
        fill="#fff"
        opacity="0.22"
      />
      <circle cx="24" cy="24" r="17.5" fill="none" stroke="#fff" strokeOpacity="0.16" />
      <circle cx="24" cy="24" r="13.5" fill="none" stroke="#fff" strokeOpacity="0.16" />
      <circle cx="24" cy="24" r="9" fill={main} />
      <circle cx="24" cy="24" r="6" fill="none" stroke={light} strokeOpacity="0.7" />
      <circle cx="24" cy="24" r="1.8" fill="#fffaf2" />
    </>
  ),
  29: ({ main, deep }) => (
    <>
      <path d="M20 11L1 4v15zM28 11l19-7v15z" fill="#ffd34d" opacity="0.65" />
      <path d="M18 18h12l4 24H14z" fill="#fbf3e6" />
      <path d="M17.3 22.5h13.4l1.1 6.5H16.2zM15.3 34.5h17.4l1.2 7.5H14z" fill={main} />
      <path d="M26 18h4l4 24h-7z" fill="#000" opacity="0.14" />
      <path d="M19 8h10v10H19z" fill="#ffe27a" />
      <path d="M16.5 9L24 2l7.5 7zM15.5 17h17v2.5h-17zM10 41h28v5H10z" fill={deep} />
    </>
  ),
  30: ({ main, light, deep }) => (
    <>
      <circle cx="37" cy="10" r="5.5" fill="#f6c453" />
      <path d="M22 42l12-22 13 22z" fill={deep} />
      <path d="M1 42L18 9l17 33z" fill={main} />
      <path d="M18 9l17 33H22l-6-14z" fill={deep} opacity="0.4" />
      <path d="M18 9l6.5 12.5-4-1.5-3 4-3-4-3.2 2z" fill="#fff" />
      <path d="M34 20l4.5 7.5-3-.8-2.5 2.5-2.3-3z" fill={light} />
    </>
  ),
  32: ({ main, deep }) => (
    <>
      <path
        d="M14 25V10a3.3 3.3 0 016.6 0V6a3.3 3.3 0 016.6 0v3a3.3 3.3 0 016.6 0v4a3.3 3.3 0 016.6 0v17c0 9-5 16-13.4 16-6 0-9.5-2.5-12.5-7.5L6.5 28c-1.7-3 1.5-6 4.3-4z"
        fill={main}
      />
      <path
        d="M20.6 9v13M27.2 9v13M33.8 13v10"
        stroke={deep}
        strokeOpacity="0.7"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M17 30c5-3 11-3 16 1"
        fill="none"
        stroke={deep}
        strokeOpacity="0.5"
        strokeWidth="1.8"
      />
    </>
  ),
  33: ({ main, deep }) => (
    <>
      <path
        d="M20 18h22c2.5 0 4 1.5 4 4v13c0 2.5-1.5 4-4 4v7l-8-7H20c-2.5 0-4-1.5-4-4V22c0-2.5 1.5-4 4-4z"
        fill={deep}
      />
      <path
        d="M6 4h26c2.5 0 4 1.5 4 4v15c0 2.5-1.5 4-4 4H16l-9 8v-8H6c-2.5 0-4-1.5-4-4V8c0-2.5 1.5-4 4-4z"
        fill={main}
      />
      <circle cx="11" cy="15.5" r="2.4" fill="#fff" />
      <circle cx="19" cy="15.5" r="2.4" fill="#fff" />
      <circle cx="27" cy="15.5" r="2.4" fill="#fff" />
    </>
  ),
  35: ({ main, light }) => (
    <>
      <path
        d="M24 24c-4-6-7-9.5-12-9.5a9.5 9.5 0 000 19c5 0 8-3.5 12-9.5s7-9.5 12-9.5a9.5 9.5 0 010 19c-5 0-8-3.5-12-9.5z"
        fill="none"
        stroke={main}
        strokeWidth="6.5"
      />
      <path
        d="M4.7 21.5a8 8 0 017.3-5c4 0 6.5 2.5 9.5 6.7"
        fill="none"
        stroke={light}
        strokeOpacity="0.8"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </>
  ),
  200: word('TOP'),
  201: word('VIP'),
  202: medal(1),
  203: medal(2),
  204: medal(3),
  207: pages,
  208: ({ main, light }) => (
    <>
      <path d={STARS} fill="none" stroke={light} strokeWidth="1.8" strokeLinejoin="round" />
      {[
        [8, 34, 4],
        [17, 17, 5],
        [29, 23, 6],
        [41, 8, 5],
        [38, 38, 4],
      ].map(([x = 0, y = 0, r]) => (
        <circle key={x} cx={x} cy={y} r={r} fill={main} />
      ))}
    </>
  ),
  209: comet,
  210: ({ main, deep }) => (
    <>
      <path d="M43 4C27 4 13 14 12 34c5-7 9-10 14-14z" fill={main} />
      <path d="M43 4c1 17-9 31-31 30 4-6 9-10 14-14z" fill={deep} />
      <path d="M7 43C13 31 22 20 36 10" fill="none" stroke="#fff3d6" strokeWidth="2.2" />
    </>
  ),
  211: ({ main, light, deep }) => (
    <>
      <path d="M17 9h14v8c7 3 11 8 11 15 0 9-6 13-18 13S6 41 6 32c0-7 4-12 11-15z" fill={main} />
      <path d="M8 30h32c1 9-4 13-16 13S7 39 8 30z" fill={deep} />
      <rect x="14" y="3" width="20" height="8" rx="2.5" fill={light} />
      {glint('M12 28c1-3 3-5 6-7')}
    </>
  ),
  216: ({ main, light, deep }) => (
    <>
      <path d="M13 6h22l10 13-21 25L3 19z" fill={main} />
      <path d="M13 6h22l-4 13H17zM3 19h14l7 25z" fill={light} opacity="0.65" />
      <path d="M35 6l10 13H31zM31 19h14L24 44z" fill={deep} opacity="0.45" />
    </>
  ),
  217: ({ main, light, deep }) => (
    <>
      <ellipse cx="24" cy="24" rx="17" ry="22" fill={main} />
      <ellipse cx="24" cy="24" rx="11.5" ry="16" fill={deep} />
      <path
        d="M24 12c8 1 9 15 2 17-5 1-7-7-2-8M24 36c-8-1-9-15-2-17"
        fill="none"
        stroke={light}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </>
  ),
  219: ({ main }) => (
    <>
      <path
        d="M25 2c1 7 6 10 9.5 15 1-1.5 1.5-3 1.5-5 4 4.5 6 9 6 14.5C42 38 34 45 24 45S6 38 6 28c0-7 4-11 7-15 .5 3 1.5 5 3.5 6.5C16.5 12 20 7 25 2z"
        fill={main}
      />
      <path
        d="M25 21c1 5 7 7 7 13.5 0 5-3.5 8-8 8s-8-3-8-7.5c0-3 1.5-5 3-7 .8 1.5 1.7 2.3 3 2.8C21.5 27 22.5 24 25 21z"
        fill="#ffe07a"
      />
    </>
  ),
  221: ({ main, light }) => (
    <>
      <path
        d="M2 38C4 18 16 6 31 8c9 1 14 8 13 14-3-5-9-6-13-3-5 4-2 12 6 13 4 .5 7-.5 9-2v14H2z"
        fill={main}
      />
      <path
        d="M9 38c1-13 8-22 18-23M17 40c0-7 2-12 6-15"
        fill="none"
        stroke={light}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </>
  ),
  223: (paint) => (
    <>
      {pages(paint)}
      <path
        d="M24 0q.8 5.2 6 6-5.2.8-6 6-.8-5.2-6-6 5.2-.8 6-6zM39 1q.5 3.5 4 4-3.5.5-4 4-.5-3.5-4-4 3.5-.5 4-4z"
        fill="#ffc83d"
      />
    </>
  ),
  302: comet,
};
