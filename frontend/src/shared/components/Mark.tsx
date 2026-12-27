/**
 * The logo at the size of a line of text: the Esc key, without the writer and the book of the full
 * drawing (public/brand). Decorative: the name always stands next to it.
 */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="6 6 228 174" className={className} fill="none" aria-hidden="true">
      <g stroke="var(--paper)" strokeLinecap="round" strokeLinejoin="round">
        <path
          fill="currentColor"
          stroke="none"
          d="M120 10C172 10 200 18 210 44C222 70 232 98 232 128C232 164 206 178 120 178S8 164 8 128C8 98 18 70 30 44C40 18 68 10 120 10Z"
        />
        <path
          fill="currentColor"
          strokeWidth="8.5"
          d="M120 10C192 10 212 28 212 76S192 142 120 142S28 124 28 76S48 10 120 10Z"
        />
        <path strokeWidth="6" d="M52 131C46 142 42 154 41 167M188 131C194 142 198 154 199 167" />
        <path
          strokeWidth="8.5"
          transform="translate(120 77) scale(1.2) translate(-122.5 -78)"
          d="M98 106H76Q72 106 72 102V50H97M72 78H91M133 57C130 52 126 49.5 120.5 49.5C112 49.5 107 55 107 62.5C107 71 113 75 120.5 79C128.5 83 134.5 87 134.5 94C134.5 102 128.5 107 120.5 107C114 107 109 104 106 98M172 58C169 52.5 165 49.5 160 49.5C150 49.5 145 62 145 78C145 95 150 107 160 107C169 107 177 101 182 91"
        />
      </g>
    </svg>
  );
}
