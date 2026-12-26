/*
 * Page backgrounds. All are drawn here, so that text on top stays as readable as on plain paper. An
 * item only names a pattern or a drawing, its colours, and whether it may move.
 *
 * A backdrop has a picture and, for some, a second layer of small things that move over it: petals,
 * raindrops, bubbles or twinkling stars. Nothing moves when the system asks for reduced motion.
 */

export interface BackgroundValue {
  kind?: string;
  colours?: string[];
  pattern?: string;
  art?: string;
  motion?: boolean;
}

/** How the picture moves: it drifts slowly, or its particles fall, rise or twinkle. */
export type Motion = 'drift' | 'fall' | 'rain' | 'rise' | 'twinkle';

export interface Backdrop {
  image: string;
  size: string;
  /** Small things over the picture, tiled. */
  overlay?: string | undefined;
  overlaySize?: string | undefined;
  motion?: Motion | undefined;
  /** How much paper lies over the picture, in percent: enough to keep text readable, no more. */
  veil: number;
  /** How far out of focus the picture is, in pixels. */
  blur?: number;
}

/*
 * One veil per kind, and never a second one. Pages stand on a sheet of plain paper of their own
 * (styles/backdrop.css), so the picture shows only around them; the veil keeps it a quiet setting.
 */
const VEIL = { texture: 0, gradient: 0, mesh: 0, art: 38, image: 45 } as const;

/** Enough to melt hard edges, such as lit windows, and still tell what is drawn. */
const SOFT = 2;

const encode = (body: string, box: string, fit: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${box}' preserveAspectRatio='${fit}'>${body}</svg>`,
  )}")`;

const svg = (body: string) => encode(body, '0 0 800 600', 'xMidYMax slice');
export const tile = (body: string, width: number, height: number) =>
  encode(body, `0 0 ${String(width)} ${String(height)}`, 'none');

/** Fixed positions, spread by the golden angle, so a sky looks the same every time. */
function scatter(count: number, width: number, height: number, seed = 0) {
  return Array.from({ length: count }, (_, at) => ({
    x: ((at + seed) * 137.508) % width,
    y: ((at + seed) * 89.77 + seed * 31) % height,
    size: at % 3,
  }));
}

const starDots = (count: number, colour: string, seed = 0, height = 600) =>
  scatter(count, 800, height, seed)
    .map(
      ({ x, y, size }) =>
        `<circle cx='${x.toFixed(0)}' cy='${y.toFixed(0)}' r='${(0.8 + size * 0.7).toFixed(1)}' fill='${colour}' opacity='${(0.35 + size * 0.2).toFixed(2)}'/>`,
    )
    .join('');

const blur = (id: string, amount: number) =>
  `<filter id='${id}' x='-50%' y='-50%' width='200%' height='200%'><feGaussianBlur stdDeviation='${String(amount)}'/></filter>`;

const waves = [380, 420, 460, 500, 540]
  .map(
    (y, at) =>
      `<path opacity='${String(0.16 + at * 0.05)}' d='M0 ${String(y)}q100-60 200 0t200 0t200 0t200 0'/>`,
  )
  .join('');

const rays = Array.from({ length: 11 }, (_, at) => {
  const angle = Math.PI * ((at + 0.5) / 11);
  const point = (r: number) =>
    `${(400 - Math.cos(angle) * r).toFixed(0)} ${(600 - Math.sin(angle) * r).toFixed(0)}`;
  return `<path d='M${point(230)}L${point(420)}'/>`;
}).join('');

const firs = (
  y: number,
  height: number,
  step: number,
  colour: string,
  opacity: number,
  shift = 0,
) =>
  `<g fill='${colour}' opacity='${String(opacity)}'>${Array.from(
    { length: Math.ceil(800 / step) + 2 },
    (_, at) => {
      const x = at * step - step + shift;
      const h = height * (0.75 + ((at * 37) % 10) / 40);
      return `<path d='M${String(x)} ${String(y)}l${String(step * 0.55)} -${h.toFixed(0)}l${String(step * 0.55)} ${h.toFixed(0)}z'/>`;
    },
  ).join('')}<rect x='0' y='${String(y)}' width='800' height='${String(600 - y)}'/></g>`;

const windows = (() => {
  const blocks: string[] = [];
  const towers = [
    [10, 380, 70],
    [90, 300, 60],
    [160, 420, 80],
    [250, 250, 70],
    [330, 360, 55],
    [395, 210, 85],
    [490, 330, 65],
    [565, 280, 75],
    [650, 400, 60],
    [720, 320, 80],
  ] as const;
  for (const [x, top, width] of towers) {
    blocks.push(
      `<rect x='${String(x)}' y='${String(top)}' width='${String(width)}' height='${String(600 - top)}' fill='#1d2340' opacity='.55'/>`,
    );
    for (let row = top + 14; row < 590; row += 22)
      for (let col = x + 8; col < x + width - 10; col += 16)
        if ((row * 7 + col * 3) % 5 < 2)
          blocks.push(
            `<rect x='${String(col)}' y='${String(row)}' width='7' height='9' fill='#ffd37a' opacity='.7'/>`,
          );
  }
  return blocks.join('');
})();

/** Four shelves of spines, a book leaning here and there. */
const shelves = (() => {
  const spines = ['#7a3b2e', '#2f4b6e', '#4f6b3a', '#a9762f', '#5b3a66', '#8c8377'];
  const parts: string[] = [];
  for (let shelf = 0; shelf < 4; shelf += 1) {
    const floor = 140 + shelf * 150;
    let x = 8;
    for (let at = shelf * 5; x < 790; at += 1) {
      const width = 16 + ((at * 7) % 5) * 4;
      const height = 82 + ((at * 13) % 6) * 6;
      const top = floor - height;
      const lean = at % 9 === 4;
      parts.push(
        `<g${lean ? ` transform='rotate(9 ${String(x)} ${String(floor)})'` : ''}><rect x='${String(x)}' y='${String(top)}' width='${String(width)}' height='${String(height)}' rx='1.5' fill='${spines[(at * 5 + shelf) % spines.length] ?? ''}'/><path stroke='#f2d79b' stroke-width='1.6' opacity='.7' d='M${String(x + 3)} ${String(top + 12)}h${String(width - 6)}m0 6h-${String(width - 6)}'/></g>`,
      );
      x += width + (lean ? 18 : 2);
    }
    parts.push(
      `<rect y='${String(floor)}' width='800' height='10' fill='#6b4a2f'/><rect y='${String(floor + 10)}' width='800' height='5' fill='#3d2817' opacity='.5'/>`,
    );
  }
  return parts.join('');
})();

const ART: Record<string, string> = {
  bookshelf: svg(
    `<rect width='800' height='600' fill='#8a6a4a' opacity='.22'/><g opacity='.62'>${shelves}</g>`,
  ),
  lighthouse: svg(
    `<defs><linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#14213d' stop-opacity='.62'/><stop offset='1' stop-color='#3d5a80' stop-opacity='.4'/></linearGradient><linearGradient id='l'><stop offset='0' stop-color='#ffe08a' stop-opacity='.8'/><stop offset='1' stop-color='#ffe08a' stop-opacity='0'/></linearGradient></defs><rect width='800' height='600' fill='url(#v)'/>${starDots(45, '#ffffff', 6, 330)}<path fill='url(#l)' d='M206 226L800 90V330z'/><path fill='#2b3a55' d='M0 600V500q110-60 220-46t190 146z'/><path fill='#f1ede4' d='M180 470l10-220h32l10 220z'/><path fill='#b23a48' d='M187 316h38l2 40h-42zm-4 88h46l2 40h-50z'/><path fill='#2b3a55' d='M184 240h44v10h-44zm4-34q18-22 36 0z'/><rect x='192' y='208' width='28' height='32' fill='#ffe08a'/><g fill='none' stroke='#a8c5e2' stroke-width='3' opacity='.4'><path d='M380 520q50-16 100 0t100 0 100 0 120 0M330 556q50-16 100 0t100 0 100 0 170 0'/></g>`,
  ),
  winter: svg(
    `<defs><linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#1b2a4a' stop-opacity='.62'/><stop offset='1' stop-color='#7d9cc4' stop-opacity='.4'/></linearGradient>${blur('b', 16)}</defs><rect width='800' height='600' fill='url(#v)'/>${starDots(40, '#ffffff', 5, 260)}<circle cx='150' cy='110' r='38' fill='#fdf6d8' opacity='.8'/>${firs(490, 150, 80, '#2c4562', 0.5, 10)}<path fill='#e6eff8' opacity='.9' d='M0 600V480q200-70 400-20t400-10v150z'/><path fill='#4a3226' d='M540 440h110v70H540z'/><path fill='#f4f8fc' d='M524 446l71-56 71 56z'/><path fill='#4a3226' d='M620 384h14v34h-14z'/><path fill='#ffd37a' d='M560 462h26v24h-26zm44 0h26v24h-26z'/><circle cx='595' cy='474' r='60' fill='#ffd37a' opacity='.3' filter='url(#b)'/><path fill='#ffffff' opacity='.9' d='M0 600v-70q260-50 480-10t320-20v100z'/>`,
  ),
  fireflies: svg(
    `<defs><linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#16302b' stop-opacity='.5'/><stop offset='1' stop-color='#3f6b3a' stop-opacity='.5'/></linearGradient>${blur('b', 9)}</defs><rect width='800' height='600' fill='url(#v)'/>${firs(430, 220, 90, '#1f3d33', 0.4, 30)}${firs(500, 170, 120, '#17302a', 0.5)}<g filter='url(#b)' fill='#e9f27a'>${scatter(
      16,
      760,
      260,
      8,
    )
      .map(
        ({ x, y, size }) =>
          `<circle cx='${(20 + x).toFixed(0)}' cy='${(290 + y).toFixed(0)}' r='${String(7 + size * 4)}' opacity='.6'/>`,
      )
      .join(
        '',
      )}</g><g fill='none' stroke='#2f5230' stroke-width='4' stroke-linecap='round' opacity='.7'>${Array.from(
      { length: 54 },
      (_, at) =>
        `<path d='M${String(at * 15 + 4)} 604q${String(((at * 5) % 9) - 4)}-26 ${String(((at * 7) % 19) - 9)}-${String(40 + ((at * 11) % 34))}'/>`,
    ).join('')}</g>`,
  ),
  waves: svg(`<g fill='none' stroke='#4f7fb8' stroke-width='2'>${waves}</g>`),
  dawn: svg(
    `<defs><radialGradient id='s'><stop offset='0' stop-color='#ffcf6e' stop-opacity='.55'/><stop offset='1' stop-color='#f0a23c' stop-opacity='0'/></radialGradient></defs><circle cx='400' cy='600' r='330' fill='url(#s)'/><circle cx='400' cy='600' r='170' fill='#f0a23c' opacity='.22'/><g stroke='#f0a23c' stroke-width='3' opacity='.2'>${rays}</g>`,
  ),
  peaks: svg(
    `<path fill='#5b7a99' opacity='.13' d='M0 600V430l140-150 110 110 130-190 150 210 100-90 170 160v120z'/><path fill='#5b7a99' opacity='.18' d='M0 600V500l190-120 150 120 170-140 180 130 110-50v160z'/>`,
  ),
  constellation: svg(
    `${starDots(70, '#8a7fd0')}<path fill='none' stroke='#8a7fd0' opacity='.22' d='M80 120l90 60 120-30 40 100M520 90l70 80 110-10M460 420l60 70 100-30 70 60'/>`,
  ),
  aurora: svg(
    `<defs>${blur('b', 22)}<linearGradient id='a' x1='0' x2='1'><stop offset='0' stop-color='#2ee59d'/><stop offset='.5' stop-color='#25c2e8'/><stop offset='1' stop-color='#9b5cf6'/></linearGradient><linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#0b1f3a' stop-opacity='.45'/><stop offset='1' stop-color='#0b1f3a' stop-opacity='0'/></linearGradient></defs><rect width='800' height='600' fill='url(#v)'/>${starDots(50, '#7dd3fc', 3, 380)}<g filter='url(#b)' fill='url(#a)'><path opacity='.62' d='M-50 260C120 120 260 300 420 180S700 90 850 200V260C700 160 560 300 420 260S140 220-50 330Z'/><path opacity='.48' d='M-50 360C160 250 300 380 470 300S720 240 850 320V370C700 300 560 400 430 360S160 330-50 430Z'/></g>`,
  ),
  nebula: svg(
    `<defs>${blur('b', 40)}</defs><g filter='url(#b)'><ellipse cx='260' cy='230' rx='230' ry='140' fill='#b5179e' opacity='.5'/><ellipse cx='540' cy='330' rx='260' ry='150' fill='#4361ee' opacity='.48'/><ellipse cx='430' cy='200' rx='150' ry='100' fill='#f72585' opacity='.4'/><ellipse cx='620' cy='170' rx='120' ry='90' fill='#4cc9f0' opacity='.38'/></g>${starDots(90, '#a78bfa', 7)}`,
  ),
  galaxy: svg(
    `<defs>${blur('b', 26)}${blur('c', 8)}<radialGradient id='core'><stop offset='0' stop-color='#fff3c4' stop-opacity='.9'/><stop offset='.35' stop-color='#f5c542' stop-opacity='.45'/><stop offset='1' stop-color='#7209b7' stop-opacity='0'/></radialGradient></defs><g transform='rotate(-18 400 300)'><g filter='url(#b)' opacity='.8'><ellipse cx='400' cy='300' rx='360' ry='90' fill='#7209b7'/><ellipse cx='400' cy='300' rx='250' ry='60' fill='#4361ee'/></g><g filter='url(#c)' fill='none' stroke-width='16' opacity='.6'><path stroke='#f72585' d='M400 300c120-10 200 30 230 80'/><path stroke='#4cc9f0' d='M400 300c-120 10-200-30-230-80'/></g><ellipse cx='400' cy='300' rx='120' ry='70' fill='url(#core)'/></g>${starDots(120, '#a78bfa', 11)}`,
  ),
  sakura: svg(
    `<defs>${blur('b', 30)}</defs><g filter='url(#b)'><circle cx='700' cy='80' r='160' fill='#ffb3c6' opacity='.5'/><circle cx='120' cy='560' r='140' fill='#ffc8dd' opacity='.3'/></g><path d='M820 20C720 60 650 40 560 110S420 160 360 150M640 70c-20 40-10 80 20 110M500 125c10 30 0 60-30 80' fill='none' stroke='#5c3b3b' stroke-width='6' stroke-linecap='round' opacity='.45'/>${scatter(
      28,
      380,
      190,
      5,
    )
      .map(
        ({ x, y, size }) =>
          `<circle cx='${(440 + x).toFixed(0)}' cy='${(20 + y).toFixed(0)}' r='${String(6 + size * 3)}' fill='${size === 2 ? '#ff8fab' : '#ffc2d1'}' opacity='.75'/>`,
      )
      .join('')}`,
  ),
  rain: svg(
    `<defs><linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#3a506b' stop-opacity='.32'/><stop offset='1' stop-color='#1c2541' stop-opacity='.08'/></linearGradient>${blur('b', 30)}</defs><rect width='800' height='600' fill='url(#v)'/><g filter='url(#b)' opacity='.35'><circle cx='160' cy='520' r='60' fill='#ffd37a'/><circle cx='600' cy='540' r='50' fill='#ff9e7a'/><circle cx='380' cy='560' r='40' fill='#7ad1ff'/></g>`,
  ),
  city: svg(
    `<defs><linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#3a0ca3' stop-opacity='.0'/><stop offset='1' stop-color='#3a0ca3' stop-opacity='.28'/></linearGradient>${blur('b', 18)}</defs><rect width='800' height='600' fill='url(#v)'/><circle cx='640' cy='110' r='46' fill='#fff1c1' opacity='.55'/><circle cx='640' cy='110' r='80' fill='#fff1c1' opacity='.18' filter='url(#b)'/>${starDots(30, '#ffffff', 2, 220)}${windows}`,
  ),
  forest: svg(
    `<defs><linearGradient id='m' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#d8f3dc' stop-opacity='0'/><stop offset='1' stop-color='#d8f3dc' stop-opacity='.5'/></linearGradient></defs>${firs(470, 180, 70, '#52796f', 0.18, 20)}<rect y='380' width='800' height='220' fill='url(#m)'/>${firs(520, 160, 90, '#354f52', 0.28)}${firs(585, 130, 110, '#2f3e46', 0.38, 40)}`,
  ),
  ocean: svg(
    `<defs><linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#48cae4' stop-opacity='.12'/><stop offset='1' stop-color='#03045e' stop-opacity='.42'/></linearGradient><linearGradient id='r' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#caf0f8' stop-opacity='.45'/><stop offset='1' stop-color='#caf0f8' stop-opacity='0'/></linearGradient></defs><rect width='800' height='600' fill='url(#v)'/><g fill='url(#r)'><path d='M300 0h40L250 600h-90z'/><path d='M420 0h30L470 600h-80z'/><path d='M540 0h50L700 600h-70z'/></g>`,
  ),
};

/** Small things over a picture, as a tile that the page moves. */
const PARTICLES: Record<string, { image: string; size: string; motion: Motion }> = {
  snow: {
    // The same tile as the petals: the page moves both by whole tiles, so neither jumps.
    image: tile(
      scatter(16, 230, 250, 6)
        .map(
          ({ x, y, size }) =>
            `<circle cx='${(5 + x).toFixed(0)}' cy='${(5 + y).toFixed(0)}' r='${(1.4 + size * 0.9).toFixed(1)}' fill='#ffffff' stroke='#9db8d6' stroke-width='.5' opacity='.85'/>`,
        )
        .join(''),
      240,
      260,
    ),
    size: '240px 260px',
    motion: 'fall',
  },
  fireflies: {
    image: tile(
      scatter(9, 270, 250, 17)
        .map(
          ({ x, y, size }) =>
            `<g transform='translate(${(15 + x).toFixed(0)} ${(15 + y).toFixed(0)})' fill='#eaff6b'><circle r='${String(7 + size * 2)}' opacity='.25'/><circle r='${String(2 + size * 0.5)}'/></g>`,
        )
        .join(''),
      300,
      280,
    ),
    size: '300px 280px',
    motion: 'twinkle',
  },
  petals: {
    image: tile(
      [
        [30, 20, 20, '#ff8fab'],
        [150, 90, -30, '#ffc2d1'],
        [80, 170, 50, '#ffb3c6'],
        [190, 210, 10, '#ff8fab'],
      ]
        .map(
          ([x, y, turn, colour]) =>
            `<ellipse cx='${String(x)}' cy='${String(y)}' rx='7' ry='4.5' fill='${String(colour)}' opacity='.7' transform='rotate(${String(turn)} ${String(x)} ${String(y)})'/>`,
        )
        .join(''),
      240,
      260,
    ),
    size: '240px 260px',
    motion: 'fall',
  },
  rain: {
    image: tile(
      scatter(14, 160, 220, 4)
        .map(
          ({ x, y, size }) =>
            `<path d='M${x.toFixed(0)} ${y.toFixed(0)}l-4 ${String(14 + size * 6)}' stroke='#9ad1ff' stroke-width='1.4' stroke-linecap='round' opacity='${(0.35 + size * 0.12).toFixed(2)}'/>`,
        )
        .join(''),
      160,
      220,
    ),
    size: '160px 220px',
    motion: 'rain',
  },
  bubbles: {
    image: tile(
      scatter(7, 220, 300, 9)
        .map(
          ({ x, y, size }) =>
            `<circle cx='${x.toFixed(0)}' cy='${y.toFixed(0)}' r='${String(2 + size * 2)}' fill='none' stroke='#caf0f8' stroke-width='1.2' opacity='.55'/>`,
        )
        .join(''),
      220,
      300,
    ),
    size: '220px 300px',
    motion: 'rise',
  },
  stars: {
    image: tile(
      scatter(10, 260, 260, 13)
        .map(
          ({ x, y, size }) =>
            `<path d='M${x.toFixed(0)} ${(y - 4 - size).toFixed(0)}l1.2 ${String(2.8 + size)} ${String(2.8 + size)} 1.2-${String(2.8 + size)} 1.2-1.2 ${String(2.8 + size)}-1.2-${String(2.8 + size)}-${String(2.8 + size)}-1.2 ${String(2.8 + size)}-1.2z' fill='#fff6d5' opacity='.8'/>`,
        )
        .join(''),
      260,
      260,
    ),
    size: '260px 260px',
    motion: 'twinkle',
  },
};

/** Which particles each moving drawing has; the others drift as a whole. */
const ART_PARTICLES: Record<string, string> = {
  sakura: 'petals',
  winter: 'snow',
  fireflies: 'fireflies',
  rain: 'rain',
  ocean: 'bubbles',
  aurora: 'stars',
  nebula: 'stars',
  galaxy: 'stars',
};

const tint = (colour: string, share: number) =>
  `color-mix(in srgb, ${colour} ${String(share)}%, transparent)`;

/** Patterns drawn in the item's own colours, as tiles. */
const COLOURED: Record<string, (colours: string[]) => Omit<Backdrop, 'veil'>> = {
  leaves: ([one = '', two = one]) => ({
    image: tile(
      [
        [34, 40, 20, 1.1],
        [112, 26, 140, 0.8],
        [176, 74, 260, 1],
        [70, 106, 75, 0.85],
        [140, 146, 320, 1.15],
        [30, 176, 200, 0.95],
        [92, 196, 40, 0.75],
      ]
        .map(([x, y, turn, scale], at) => {
          const [leaf, vein] = at % 2 ? [two, one] : [one, two];
          return `<g transform='translate(${String(x)} ${String(y)}) rotate(${String(turn)}) scale(${String(scale)})' opacity='.5'><path fill='${leaf}' d='M0-15C9-9 10 4 0 13-10 4-9-9 0-15z'/><path fill='none' stroke='${vein}' stroke-width='1.2' d='M0-11V19M0-2l5-4M0-2l-5-4M0 5l5-4M0 5l-5-4'/></g>`;
        })
        .join(''),
      210,
      220,
    ),
    size: '210px 220px',
  }),
  snowflakes: ([one = '', two = one]) => ({
    image: tile(
      [
        [34, 36, 1, one],
        [104, 78, 0.65, two],
        [46, 112, 0.5, two],
        [112, 20, 0.4, one],
      ]
        .map(
          ([x, y, scale, colour]) =>
            `<g transform='translate(${String(x)} ${String(y)}) scale(${String(scale)})' fill='none' stroke='${String(colour)}' stroke-width='2' stroke-linecap='round' opacity='.5'>${[
              0, 60, 120, 180, 240, 300,
            ]
              .map(
                (turn) =>
                  `<path transform='rotate(${String(turn)})' d='M0 0V-20M0-9l5-5M0-9l-5-5M0-15l4-4M0-15l-4-4'/>`,
              )
              .join('')}</g>`,
        )
        .join(''),
      140,
      140,
    ),
    size: '140px 140px',
  }),
  /* From new to full and back: the lit part is a half circle closed by an ellipse. */
  moons: ([one = '']) => ({
    image: tile(
      [
        'A6 12 0 0 0 0-12',
        'V-12',
        'A6 12 0 0 1 0-12',
        'A12 12 0 0 1 0-12',
        'A6 12 0 0 1 0-12',
        'V-12',
      ]
        .map((side, at) => {
          const [x, y] = [30 + (at % 3) * 60, 32 + Math.floor(at / 3) * 64];
          return `<g transform='translate(${String(x)} ${String(y)})${at > 3 ? ' scale(-1 1)' : ''}'><circle r='12' fill='none' stroke='${one}' opacity='.4'/><path fill='${one}' opacity='.42' d='M0-12A12 12 0 0 1 0 12${side}z'/></g>`;
        })
        .join(''),
      180,
      128,
    ),
    size: '180px 128px',
  }),
  quills: ([one = '', two = one]) => ({
    image: tile(
      [
        [44, 50, 28, 1, one],
        [138, 40, -40, 0.8, two],
        [90, 124, 75, 0.9, two],
        [160, 140, 10, 0.7, one],
      ]
        .map(
          ([x, y, turn, scale, colour]) =>
            `<g transform='translate(${String(x)} ${String(y)}) rotate(${String(turn)}) scale(${String(scale)})' opacity='.45'><path fill='${String(colour)}' d='M0 16C-10 4-12-12 2-32 12-14 10 4 0 16zM-7 0l5 2-4 3z'/><path fill='none' stroke='${String(colour)}' stroke-width='1.6' stroke-linecap='round' d='M0 14l-2 16'/></g>`,
        )
        .join(''),
      190,
      190,
    ),
    size: '190px 190px',
  }),
  confetti: (colours) => ({
    image: tile(
      scatter(22, 240, 240, 3)
        .map(({ x, y, size }, at) => {
          const colour = colours[at % colours.length] ?? '';
          const [left, top] = [x.toFixed(0), y.toFixed(0)];
          return size === 1
            ? `<circle cx='${left}' cy='${top}' r='3.4' fill='${colour}'/>`
            : `<rect x='${left}' y='${top}' width='9' height='4.5' rx='1' fill='${colour}' transform='rotate(${String((at * 47) % 180)} ${left} ${top})'/>`;
        })
        .join(''),
      240,
      240,
    ),
    size: '240px 240px',
  }),
  hearts: ([one = '', two = one]) => ({
    image: tile(
      [
        [22, 26, 1, one],
        [70, 72, 0.7, two],
      ]
        .map(
          ([x, y, scale, colour]) =>
            `<path transform='translate(${String(x)} ${String(y)}) scale(${String(scale)})' fill='${String(colour)}' opacity='.55' d='M0 9C-14-1-9-11-3.5-9-1.5-8.5 0-6 0-5 0-6 1.5-8.5 3.5-9 9-11 14-1 0 9z'/>`,
        )
        .join(''),
      96,
      96,
    ),
    size: '96px 96px',
  }),
  letters: ([one = '']) => ({
    image: tile(
      ['Ї', 'є', 'Ґ', 'а', 'Щ', 'і', 'ю', 'Ж', '’']
        .map((letter, at) => {
          const [x, y] = [24 + (at % 3) * 84, 52 + Math.floor(at / 3) * 84];
          return `<text x='${String(x)}' y='${String(y)}' font-family='Georgia,serif' font-size='${String(30 + ((at * 7) % 4) * 6)}' fill='${one}' opacity='.3' transform='rotate(${String(((at * 53) % 50) - 25)} ${String(x)} ${String(y)})'>${letter}</text>`;
        })
        .join(''),
      252,
      252,
    ),
    size: '252px 252px',
  }),
  /* Cross-stitch: each mark below is one stitch, mirrored into a diamond. */
  embroidery: ([one = '', two = one]) => ({
    image: tile(
      [
        'r.......',
        '.r....b.',
        '..r..b..',
        '...rb...',
        'b...r...',
        '.b.b.r..',
        '..b...r.',
        'r......r',
      ]
        .flatMap((row, y) =>
          Array.from(row, (mark, x) => {
            if (mark === '.') return '';
            const colour = mark === 'r' ? one : two;
            return [
              [x, y],
              [15 - x, y],
              [x, 15 - y],
              [15 - x, 15 - y],
            ]
              .map(
                ([a = 0, b = 0]) =>
                  `<path stroke='${colour}' stroke-width='1.6' opacity='.75' d='M${String(a * 6 + 1)} ${String(b * 6 + 1)}l4 4m0-4l-4 4'/>`,
              )
              .join('');
          }),
        )
        .join(''),
      96,
      96,
    ),
    size: '96px 96px',
  }),
  damask: ([one = '']) => {
    const flower = `<path d='M0-34C12-20 22-14 18 0 14 12 6 10 0 30-6 10-14 12-18 0-22-14-12-20 0-34zM0-16C6-8 8-4 6 2 4 8 2 8 0 14-2 8-4 8-6 2-8-4-6-8 0-16zM-26 6c-8 4-10 14-2 20 6-2 10-6 10-12M26 6c8 4 10 14 2 20-6-2-10-6-10-12' fill-rule='evenodd'/>`;
    return {
      image: tile(
        `<g fill='${one}' opacity='.3'><g transform='translate(40 40)'>${flower}</g><g transform='translate(120 120)'>${flower}</g></g>`,
        160,
        160,
      ),
      size: '160px 160px',
    };
  },
};

/** Soft lights of the item's colours, placed around the page. */
function mesh(colours: string[]): string {
  const spots = ['12% 18%', '88% 22%', '72% 88%', '18% 82%'];
  return colours
    .slice(0, 4)
    .map(
      (colour, at) =>
        `radial-gradient(60% 55% at ${spots[at] ?? '50% 50%'}, ${tint(colour, 46)}, transparent 72%)`,
    )
    .join(', ');
}

export function backdrop(value: BackgroundValue, imageUrl: string | null): Backdrop | null {
  const moving = Boolean(value.motion);
  if (value.kind === 'gradient' && value.colours?.length) {
    const [one = '', two = one, three] = value.colours;
    const layers = [
      `radial-gradient(90% 70% at 0% 0%, ${tint(one, 22)}, transparent 70%)`,
      `radial-gradient(90% 70% at 100% 100%, ${tint(two, 22)}, transparent 70%)`,
    ];
    if (three)
      layers.push(`radial-gradient(60% 50% at 100% 0%, ${tint(three, 18)}, transparent 70%)`);
    return {
      image: layers.join(', '),
      size: 'auto',
      motion: moving ? 'drift' : undefined,
      veil: VEIL.gradient,
    };
  }
  if (value.kind === 'mesh' && value.colours?.length) {
    return {
      image: mesh(value.colours),
      size: 'auto',
      motion: moving ? 'drift' : undefined,
      veil: VEIL.mesh,
    };
  }
  const coloured = value.colours?.length ? COLOURED[value.pattern ?? ''] : undefined;
  if (value.kind === 'texture' && coloured)
    return { ...coloured(value.colours ?? []), veil: VEIL.texture };
  if (value.kind === 'texture') {
    const line = tint('var(--field)', 18);
    const faint = tint('var(--field)', 11);
    const patterns: Record<string, Omit<Backdrop, 'veil'>> = {
      dots: { image: `radial-gradient(${line} 1px, transparent 1.5px)`, size: '22px 22px' },
      lines: {
        image: `linear-gradient(transparent calc(100% - 1px), ${line} 0)`,
        size: '100% 2rem',
      },
      grid: {
        image: `linear-gradient(${faint} 1px, transparent 1px), linear-gradient(90deg, ${faint} 1px, transparent 1px)`,
        size: '28px 28px',
      },
      grain: {
        image: `radial-gradient(${line} 0.6px, transparent 1px), radial-gradient(${faint} 0.6px, transparent 1px)`,
        size: '7px 7px, 11px 13px',
      },
      diagonal: {
        image: `repeating-linear-gradient(135deg, ${faint} 0 1px, transparent 1px 14px)`,
        size: 'auto',
      },
      cross: {
        image: `linear-gradient(45deg, transparent 46%, ${line} 46% 54%, transparent 54%), linear-gradient(-45deg, transparent 46%, ${line} 46% 54%, transparent 54%)`,
        size: '18px 18px',
      },
      hex: {
        image: `radial-gradient(circle at 50% 0, transparent 9px, ${faint} 9.5px 10.5px, transparent 11px), radial-gradient(circle at 0 100%, transparent 9px, ${faint} 9.5px 10.5px, transparent 11px), radial-gradient(circle at 100% 100%, transparent 9px, ${faint} 9.5px 10.5px, transparent 11px)`,
        size: '20px 34px',
      },
      checks: {
        image: `repeating-linear-gradient(0deg, ${faint} 0 6px, transparent 6px 30px), repeating-linear-gradient(90deg, ${faint} 0 6px, transparent 6px 30px)`,
        size: 'auto',
      },
    };
    const pattern = patterns[value.pattern ?? ''];
    return pattern ? { ...pattern, veil: VEIL.texture } : null;
  }
  if (value.kind === 'art') {
    const image = ART[value.art ?? ''];
    if (!image) return null;
    const particles = moving ? PARTICLES[ART_PARTICLES[value.art ?? ''] ?? ''] : undefined;
    return {
      image,
      size: 'cover',
      overlay: particles?.image,
      overlaySize: particles?.size,
      motion: moving ? (particles?.motion ?? 'drift') : undefined,
      veil: VEIL.art,
      blur: SOFT,
    };
  }
  if (value.kind === 'image' && imageUrl) {
    return { image: `url("${imageUrl}")`, size: 'cover', veil: VEIL.image, blur: SOFT };
  }
  return null;
}
