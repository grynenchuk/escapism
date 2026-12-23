/* What stands beside the books where a shelf is not full. */

function Plant() {
  return (
    <svg viewBox="0 0 90 120" className="bc-trinket">
      <g fill="none" stroke="#4d6b42" strokeWidth="2.4" strokeLinecap="round">
        <path d="M45 80C44 56 40 36 28 18M45 80c0-28 6-46 20-60M45 80C36 62 24 54 10 50M45 80c8-18 20-26 36-28" />
      </g>
      <g fill="#6f9159">
        <path d="M28 18C16 14 12 6 13 0c11 1 17 8 15 18ZM35 38C22 40 14 34 11 27c11-3 21 2 24 11ZM10 50C2 54-1 61 1 68c9-2 13-10 9-18ZM26 58c-4 9-12 12-18 11 1-9 9-14 18-11Z" />
        <path d="M65 20C62 9 67 2 74 0c5 9 1 17-9 20ZM55 42c3-11 13-16 22-14-2 11-12 17-22 14ZM81 52c9 1 12 8 11 15-9 0-14-7-11-15ZM64 60c10-1 16 5 17 12-9 1-17-4-17-12Z" />
      </g>
      <path d="M22 80h46l-6 36a4 4 0 0 1-4 4H32a4 4 0 0 1-4-4Z" fill="#b4613c" />
      <path d="M19 76h52v10H19Z" fill="#c9764e" />
      <path d="M58 86h9l-5 30a4 4 0 0 1-4 4h-6Z" fill="#000" opacity=".16" />
    </svg>
  );
}

function Candle() {
  return (
    <svg viewBox="0 0 70 120" className="bc-trinket">
      <circle cx="35" cy="28" r="28" fill="#ffc766" className="bc-glow" />
      <path
        d="M35 10c8 10 9 15 9 19a9 9 0 0 1-18 0c0-5 5-9 9-19Z"
        fill="#ffb545"
        className="bc-flame"
      />
      <path d="M35 21c4 5 4 7 4 9a4 4 0 0 1-8 0c0-3 2-5 4-9Z" fill="#fff3c9" />
      <path d="M35 36v8" stroke="#3a2a20" strokeWidth="2" />
      <path d="M25 44c4-3 16-3 20 0v56H25Z" fill="#f1e4c8" />
      <path d="M25 46c5 4 3 18 6 18s1-12 5-14 9 0 9-4v54H25Z" fill="#fff8e6" />
      <path d="M39 44h6v56h-6Z" fill="#000" opacity=".09" />
      <path d="M12 99h46c0 9-9 12-17 13v3h9v5H20v-5h9v-3c-8-1-17-4-17-13Z" fill="#b08a45" />
      <path d="M12 99h46v3H12Z" fill="#e2c07a" />
    </svg>
  );
}

function Inkwell() {
  return (
    <svg viewBox="0 0 100 120" className="bc-trinket">
      <path d="M44 84C48 50 62 20 92 2c2 30-10 58-40 72l-6 12Z" fill="#efe6d3" />
      <path d="M92 2C78 34 64 56 45 86" stroke="#9a8a70" strokeWidth="1.6" fill="none" />
      <path d="m58 50 12-3M64 40l13-4M53 60l11-2" stroke="#cbbd9f" strokeWidth="1.4" />
      <path d="M32 78h26v9H32Z" fill="#c79d54" />
      <path
        d="M28 87h34c14 6 18 14 18 25a8 8 0 0 1-8 8H18a8 8 0 0 1-8-8c0-11 4-19 18-25Z"
        fill="#24405a"
      />
      <path d="M20 100c3-5 6-7 11-9-4 6-6 13-6 21h-6c-1-4-1-8 1-12Z" fill="#fff" opacity=".28" />
    </svg>
  );
}

function Hourglass() {
  return (
    <svg viewBox="0 0 70 120" className="bc-trinket">
      <path
        d="M17 18h36c0 24-13 30-13 43s13 19 13 43H17c0-24 13-30 13-43S17 42 17 18Z"
        fill="#dfe9ea"
        opacity=".5"
      />
      <path
        d="M23 38h24c-3 9-9 14-11 21h-2c-2-7-8-12-11-21ZM19 104c1-12 9-16 16-22 7 6 15 10 16 22Z"
        fill="#e2b365"
      />
      <path d="M35 58v26" stroke="#e2b365" strokeWidth="1.6" />
      <path d="M13 16v90M57 16v90" stroke="#7a4a28" strokeWidth="4" />
      <path d="M8 8h54v10H8ZM8 104h54v12H8Z" fill="#94592f" />
      <path d="M8 8h54v3H8ZM8 104h54v3H8Z" fill="#c98a57" />
    </svg>
  );
}

const PAIRS = [
  [Plant, Candle],
  [Inkwell, Hourglass],
  [Candle, Inkwell],
  [Hourglass, Plant],
] as const;

/** The second one shows only where the free part of the shelf is long. */
export function Trinkets({ at }: { at: number }) {
  const [First, Second] = PAIRS[at % PAIRS.length] ?? PAIRS[0];
  return (
    <li className="bc-free" aria-hidden="true">
      <First />
      <Second />
    </li>
  );
}
