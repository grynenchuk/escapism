import './stories.css';

import type { ReactNode } from 'react';

import type { Story } from './api';

type Frame = Story['frame'];

/** The upper left corner of a frame, in a square of 64; the other three are its reflections. */
const CORNERS: Partial<Record<Frame, ReactNode>> = {
  gold: <path d="M9 3l6 6-6 6-6-6z M9 6.6L11.4 9 9 11.4 6.6 9z" />,
  laurel: (
    <>
      <path d="M5 62C3 36 12 14 40 5" />
      <path
        className="is-full"
        d="M5 50q-7-7-2-15 7 6 2 15zM6 46q10 0 13-9-11-1-13 9zM8 34q-5-8 2-15 5 8-2 15zM10 31q10 2 14-6-10-4-14 6zM16 21q-1-9 7-13 2 9-7 13zM19 18q8 5 15-1-7-7-15 1zM29 10q4-8 13-7-3 9-13 7z"
      />
    </>
  ),
  corners: (
    <>
      <path className="is-pale" d="M1 34V1h33z" />
      <path d="M1 34V1h33zM5 24V5h19" />
    </>
  ),
  deco: (
    <>
      <path d="M1 64V15h14V1h49M6 64V20h14V6h44M1 9V1h8" />
      <circle className="is-full" cx="9" cy="9" r="1.6" />
    </>
  ),
  vine: (
    <>
      <path d="M4 64V28C4 13 13 4 28 4h36M13 13c9 2 15 9 16 18 .4 5-5.4 6-6.4 2M13 13c2 9 9 15 18 16 5 .4 6-5.4 2-6.4" />
      <path
        className="is-full"
        d="M4 46c8-1 12-6 11-13-6 1-10 5-11 13zM4 58c-4-3-5-7-3-12 4 3 5 7 3 12zM46 4c-1 8-6 12-13 11 1-6 5-10 13-11zM58 4c-3-4-7-5-12-3 3 4 7 5 12 3z"
      />
      <path
        className="is-full"
        d="M12 6.500q2.6 2.4 0 5-2.6-2.6 0-5zM12 12.500q2.6 2.4 0 5-2.6-2.6 0-5zM6.5 12q2.4-2.6 5 0-2.6 2.6-5 0zM12.5 12q2.4-2.6 5 0-2.6 2.6-5 0z"
      />
    </>
  ),
  frost: (
    <>
      <path d="M3 3l38 38M11 11h13M11 11v13M19 19h14M19 19v14M28 28h10M28 28v10M17 11l4-4M11 17l-4 4M26 19l4-4M19 26l-4 4M3 50V12M12 3h38" />
      <circle className="is-full" cx="45" cy="45" r="1.3" />
      <circle className="is-full" cx="54" cy="3" r="1.2" />
      <circle className="is-full" cx="3" cy="54" r="1.2" />
    </>
  ),
};

/**
 * The line around a story: the plain one with a leaf, or one from the shop. All of them are thin and light,
 * with a breath of shadow, so that they are seen on a bright photo and do not weigh on it.
 */
export function StoryFrame({ frame }: { frame: Frame }) {
  const corner = CORNERS[frame];
  return (
    <span className={`st-frame ${frame ? `is-special is-${frame}` : ''}`} aria-hidden="true">
      {corner
        ? [0, 1, 2, 3].map((at) => (
            <svg key={at} viewBox="0 0 64 64">
              {corner}
            </svg>
          ))
        : null}
      {frame === 'moon' ? (
        <svg className="is-top" viewBox="0 0 72 24">
          <path className="is-full" d="M40 3a9.5 9.5 0 1 0 0 18 7.8 7.8 0 1 1 0-18z" />
          <path
            className="is-full"
            d="M13 7q.7 4.3 5 5-4.3.7-5 5-.7-4.3-5-5 4.3-.7 5-5zM59 7q.7 4.3 5 5-4.3.7-5 5-.7-4.3-5-5 4.3-.7 5-5z"
          />
        </svg>
      ) : null}
      {frame ? null : '❧'}
    </span>
  );
}
