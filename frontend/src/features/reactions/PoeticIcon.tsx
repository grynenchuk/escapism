import type { ReactNode } from 'react';

import './poetic.css';

export type PoeticKind =
  | 'dandelion'
  | 'candle'
  | 'moon'
  | 'ripple'
  | 'feather'
  | 'jester'
  | 'cup'
  | 'leaf'
  | 'lighthouse'
  | 'hourglass'
  | 'comet'
  | 'mask'
  | 'plane'
  | 'key'
  | 'sprout'
  | 'umbrella';

const ART: Record<PoeticKind, ReactNode> = {
  dandelion: (
    <>
      <g className="pi-sway">
        <path d="M22 44c0-8 1-14 1-22M23 22V10M23 22l-10-6M23 22l9-7M23 22l-11 3M23 22l8 6" />
        <path d="M23 9h.1M12 15h.1M33 14h.1M11 26h.1M32 29h.1" strokeWidth="4" />
      </g>
      <path className="pi-fly" d="M33 12l3-3M38 9h.1" />
    </>
  ),
  candle: (
    <>
      <path className="pi-flicker" d="M24 6c5 7 7 10 7 14a7 7 0 01-14 0c0-4 3-7 7-14z" />
      <path d="M18 30h12v13H18zM24 30v-3" />
    </>
  ),
  moon: (
    <>
      <path className="pi-rock" d="M28 8a17 17 0 1012 27A15 15 0 0128 8z" />
      <path className="pi-twinkle" d="M37 10v8M33 14h8" />
    </>
  ),
  ripple: (
    <>
      <ellipse className="pi-ripple" cx="24" cy="31" rx="20" ry="9" />
      <ellipse className="pi-ripple pi-late" cx="24" cy="31" rx="20" ry="9" />
      <path d="M24 12c3 4 4 7 4 9a4 4 0 01-8 0c0-2 1-5 4-9z" />
    </>
  ),
  feather: (
    <>
      <g className="pi-sway">
        <path d="M14 34C16 18 28 8 40 6c-1 14-10 26-26 28zM10 39l22-23" />
      </g>
      <path className="pi-write" d="M10 43c6-4 9 3 15 0s8-1 13-1" />
    </>
  ),
  jester: (
    <>
      <g className="pi-ring">
        <path d="M24 7v6M13 33c4-4 2-20 11-20s7 16 11 20zM24 38h.1" />
      </g>
      <path className="pi-twinkle" d="M8 16l-3-3M40 16l3-3M6 25H3M42 25h3" />
    </>
  ),
  cup: (
    <>
      <path d="M11 24h22v9a9 9 0 01-9 9h-4a9 9 0 01-9-9zM33 27h2a5 5 0 010 10h-3" />
      <path className="pi-steam" d="M18 18c-3-3 3-5 0-9" />
      <path className="pi-steam pi-late" d="M27 18c-3-3 3-5 0-9" />
    </>
  ),
  leaf: (
    <path
      className="pi-fall"
      d="M24 6c11 7 13 20 0 30-13-10-11-23 0-30zM24 14v28M24 25l6-5M24 31l-6-5"
    />
  ),
  lighthouse: (
    <>
      <path d="M19 43l2-25h6l2 25zM20 18v-6l4-4 4 4v6M14 43h20" />
      <path className="pi-twinkle" d="M14 12L6 9M14 17l-8 2M34 12l8-3M34 17l8 2" />
    </>
  ),
  hourglass: (
    <g className="pi-turn">
      <path d="M13 7h22M13 41h22M16 7c0 10 8 12 8 17s-8 7-8 17M32 7c0 10-8 12-8 17s8 7 8 17" />
      <path d="M24 28v.1M24 33v.1M20 38h8" />
    </g>
  ),
  comet: (
    <g className="pi-fall">
      <path d="M31 22l3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1zM22 24L8 10M30 17L20 7M17 31L7 22" />
    </g>
  ),
  mask: (
    <g className="pi-rock">
      <path d="M9 10c10 4 20 4 30 0 2 18-4 30-15 30S7 28 9 10z" />
      <path d="M15 20q4-4 7 0M27 20q3-4 7 0M17 29q7 8 14 0" />
    </g>
  ),
  plane: (
    <>
      <path className="pi-float" d="M6 22L42 7 32 38l-10-9zM22 29L42 7M22 29v11l5-7" />
      <path className="pi-twinkle" d="M5 34h7M8 40h9" />
    </>
  ),
  key: (
    <>
      <g className="pi-ring">
        <path d="M24 6a8 8 0 110 16 8 8 0 010-16zM24 22v21M24 35h7M24 42h6" />
      </g>
      <path className="pi-twinkle" d="M39 9v8M35 13h8" />
    </>
  ),
  sprout: (
    <>
      <g className="pi-sway">
        <path d="M24 39V22M24 27C12 28 9 20 9 13c10 0 15 5 15 14zM24 22c0-10 6-15 16-15 0 10-6 15-16 15z" />
      </g>
      <path d="M12 41h24" />
    </>
  ),
  umbrella: (
    <>
      <g className="pi-sway">
        <path d="M6 24a18 18 0 0136 0zM24 24v15a4 4 0 01-8 0M24 6V4" />
      </g>
      <path className="pi-drip" d="M9 30v4M36 29v4M42 34v4" />
    </>
  ),
};

/** An animated line drawing for a reaction. It moves only while `animate` is set. */
export function PoeticIcon({
  kind,
  size = 20,
  animate = false,
}: {
  kind: PoeticKind;
  size?: number;
  animate?: boolean;
}) {
  return (
    <svg
      className={['poetic-icon', `poetic-${kind}`, animate && 'poetic-animate']
        .filter(Boolean)
        .join(' ')}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ART[kind]}
    </svg>
  );
}
