/**
 * The nine envelopes of the letters, drawn in code. One envelope is a few layers on the same
 * 200×140 sheet (inside, folds, flap, seal), so the grid stacks them in one picture and the opened
 * letter moves them apart.
 */

type Emblem = 'lamp' | 'city' | 'drop' | 'question' | 'compass' | 'leaf' | 'bow' | 'heart' | 'moon';

interface Look {
  paper: string;
  fold: string;
  lining: string;
  wax: string;
  emblem: Emblem;
  stamp?: string;
  postmark?: boolean;
}

/** In the order of the letters. */
const LOOKS: Look[] = [
  { paper: '#f4e8d0', fold: '#ebdab9', lining: '#b9825a', wax: '#9b3b34', emblem: 'lamp' },
  {
    paper: '#e9e7dd',
    fold: '#dbd8c9',
    lining: '#7d8aa6',
    wax: '#3f5578',
    emblem: 'city',
    stamp: '#7d8aa6',
    postmark: true,
  },
  { paper: '#e6ebee', fold: '#d5dee4', lining: '#8fa6bb', wax: '#4b7390', emblem: 'drop' },
  {
    paper: '#f1e3d8',
    fold: '#e6d1c2',
    lining: '#a4707a',
    wax: '#7c3f55',
    emblem: 'question',
    postmark: true,
  },
  {
    paper: '#eedfba',
    fold: '#e2ce9f',
    lining: '#9c7b4a',
    wax: '#8a5a24',
    emblem: 'compass',
    stamp: '#8d7a55',
    postmark: true,
  },
  { paper: '#e9ead6', fold: '#dbddc0', lining: '#8a9468', wax: '#55663a', emblem: 'leaf' },
  { paper: '#efe6d8', fold: '#e2d5c0', lining: '#a29c7f', wax: '#827b60', emblem: 'bow' },
  {
    paper: '#f5e0dd',
    fold: '#ebcbc8',
    lining: '#c27f86',
    wax: '#a63d52',
    emblem: 'heart',
    stamp: '#b06a70',
  },
  { paper: '#e4e1ee', fold: '#d3cfe3', lining: '#5d5a86', wax: '#38345f', emblem: 'moon' },
];

const look = (at: number): Look => LOOKS[at % LOOKS.length] as Look;

const FLAP = 'M2 6Q2 2 7 2H193Q198 2 198 6L112 91Q100 101 88 91Z';
const BODY = 'M2 8Q2 2 8 2H192Q198 2 198 8V132Q198 138 192 138H8Q2 138 2 132Z';
const EDGE = '#6b4a2b';

function Art({ className = '', children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg className={`env ${className}`} viewBox="0 0 200 140" aria-hidden="true">
      {children}
    </svg>
  );
}

/** What is seen inside an open envelope: the back wall with its patterned lining. */
function Inside({ at }: { at: number }) {
  const { lining } = look(at);
  return (
    <>
      <path d={BODY} fill={lining} />
      <path d={BODY} fill="#2b1a0c" opacity=".18" />
    </>
  );
}

/** The front pocket: two side folds and the bottom one, with the stamp and the postmark on them. */
function Pocket({ at }: { at: number }) {
  const { paper, fold, stamp, postmark } = look(at);
  return (
    <g strokeLinejoin="round">
      <path d="M2 4 100 82 198 4V132Q198 138 192 138H8Q2 138 2 132Z" fill={paper} />
      <path d="M2 4 92 76 2 136ZM198 4 108 76 198 136Z" fill={fold} />
      <path d="M5 137 87 74Q100 64 113 74L195 137Q193 138 190 138H10Z" fill={paper} />
      <path d="M5 137 87 74Q100 64 113 74L195 137" fill="none" stroke={EDGE} strokeOpacity=".32" />
      <path
        d="M2 4 100 82 198 4V132Q198 138 192 138H8Q2 138 2 132Z"
        fill="none"
        stroke={EDGE}
        strokeOpacity=".55"
        strokeWidth="1.3"
      />
      <path
        d="M16 128h18M16 128v-14M184 128h-18M184 128v-14"
        fill="none"
        stroke={EDGE}
        strokeOpacity=".3"
        strokeLinecap="round"
      />
      {stamp ? <Stamp colour={stamp} /> : null}
      {postmark ? (
        <g fill="none" stroke={EDGE} strokeOpacity=".38">
          <circle cx="39" cy="104" r="14" />
          <circle cx="39" cy="104" r="9" strokeDasharray="3 2" />
          <path d="M55 98q6-4 12 0t12 0M55 104q6-4 12 0t12 0M55 110q6-4 12 0t12 0" />
        </g>
      ) : null}
    </g>
  );
}

function Stamp({ colour }: { colour: string }) {
  return (
    <g transform="translate(160 98) rotate(5)">
      <rect width="24" height="28" fill="#fffaf0" />
      {/* The perforated edge: round bites in the paper's margin. */}
      <rect
        width="24"
        height="28"
        fill="none"
        stroke={colour}
        strokeWidth="2.4"
        strokeDasharray="0 4"
        strokeLinecap="round"
      />
      <rect x="3.5" y="3.5" width="17" height="21" fill={colour} opacity=".85" />
      <path
        d="M12 8c.5 3.6 2.4 5.5 6 6-3.6.5-5.5 2.4-6 6-.5-3.6-2.4-5.5-6-6 3.6-.5 5.5-2.4 6-6Z"
        fill="#fffaf0"
      />
    </g>
  );
}

function FlapFace({ at }: { at: number }) {
  const { paper } = look(at);
  return (
    <>
      {/* The flap's shadow on the folds under it. */}
      <path d={FLAP} fill={EDGE} opacity=".22" transform="translate(0 4)" />
      <path d={FLAP} fill={paper} stroke={EDGE} strokeOpacity=".6" strokeWidth="1.3" />
      <path d={FLAP} fill="#fff" opacity=".28" />
      <path
        d="M16 8 92 83Q100 90 108 83L184 8"
        fill="none"
        stroke={EDGE}
        strokeOpacity=".22"
        strokeDasharray="1 3.5"
        strokeLinecap="round"
        strokeWidth="1.6"
      />
    </>
  );
}

const EMBLEMS: Record<Emblem, string> = {
  lamp: 'M0-9 9-1H6V8H2V2H-2V8H-6V-1H-9Z',
  city: 'M-8 7V-1h4V7ZM-3 7V-8l3-2 3 2V7ZM4 7V-4h4V7Z',
  drop: 'M0-9C4-3 6 0 6 3A6 6 0 0 1-6 3C-6 0-4-3 0-9Z',
  question:
    'M-5-4C-5-11 6-11 6-4C6 0 1.500 0 1.500 3H-1.500C-1.500-2 3-1 3-4C3-7-2-7-2-4ZM-1.800 5.500H1.800V9H-1.800Z',
  compass: 'M0-10 2.500-2.500 10 0 2.500 2.500 0 10-2.500 2.500-10 0-2.500-2.500Z',
  leaf: 'M-7 8C-9-3-1-9 8-9C9 1 2 8-5 6L3-3-7 8Z',
  bow: 'M0 0C-4-7-11-6-10 0S-4 5 0 0C4-7 11-6 10 0S4 5 0 0L-4 9M0 0 4 9',
  heart: 'M0 8C-12 0-8-9-3-7Q-1-6 0-4Q1-6 3-7C8-9 12 0 0 8Z',
  moon: 'M3-9A9.500 9.500 0 1 0 9 4A8 8 0 0 1 3-9Z',
};

/** A wax seal over the tip of the flap; the silent letter is tied with twine instead. */
function Seal({ at }: { at: number }) {
  const { wax, emblem } = look(at);
  if (emblem === 'bow') {
    return (
      <g fill="none" stroke={wax} strokeLinecap="round" strokeWidth="2.6">
        <path d="M100 2V138" />
        <path transform="translate(100 90) scale(2.1)" d={EMBLEMS.bow} strokeWidth="1.3" />
        <circle cx="100" cy="90" r="3.500" fill={wax} />
      </g>
    );
  }
  return (
    <g transform="translate(100 90)">
      <path
        d="M0-19C7-20 9-15 14-13S20-6 19 1 17 10 13 14 6 20-1 19-11 18-14 13-20 6-19-1-17-10-13-14-6-18 0-19Z"
        fill={wax}
      />
      <circle r="13" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.5" />
      <path d={EMBLEMS[emblem]} fill="#fff6e6" fillOpacity=".82" />
      <path d="M-12-8Q-7-15 2-15" fill="none" stroke="#fff" strokeLinecap="round" opacity=".35" />
    </g>
  );
}

/** A closed envelope; the flap, the letter and the seal are separate groups so CSS can move them. */
export function Envelope({ at }: { at: number }) {
  return (
    <Art>
      <Inside at={at} />
      <g className="env-note">
        <rect x="18" y="14" width="164" height="112" rx="3" fill="#fffaf0" />
        <path
          d="M46 32h108M58 44h84M52 56h96"
          stroke={EDGE}
          strokeOpacity=".28"
          strokeLinecap="round"
          strokeWidth="2"
        />
      </g>
      <Pocket at={at} />
      <g className="env-flap">
        <FlapFace at={at} />
      </g>
      <g className="env-seal">
        <Seal at={at} />
      </g>
    </Art>
  );
}

export function EnvelopeBack({ at }: { at: number }) {
  return (
    <Art className="ltr-back">
      <Inside at={at} />
    </Art>
  );
}

export function EnvelopePocket({ at }: { at: number }) {
  return (
    <Art className="ltr-pocket">
      <Pocket at={at} />
    </Art>
  );
}

/** The flap with both its sides, to be turned over in space. */
export function EnvelopeFlap({ at }: { at: number }) {
  const { lining } = look(at);
  return (
    <span className="ltr-flap" aria-hidden="true">
      <Art className="ltr-lining">
        <path d={FLAP} fill={lining} stroke={EDGE} strokeOpacity=".5" />
      </Art>
      <Art className="ltr-face">
        <FlapFace at={at} />
      </Art>
    </span>
  );
}

/** The seal in two halves, which part when the letter is opened. */
export function EnvelopeSeal({ at }: { at: number }) {
  return (
    <span className="ltr-seal" aria-hidden="true">
      <Art className="is-left">
        <Seal at={at} />
      </Art>
      <Art className="is-right">
        <Seal at={at} />
      </Art>
    </span>
  );
}
