/*
 * The faces the shop offers. The site's own three are already loaded; the rest are fetched only when
 * someone wears or previews them. Keys match app/modules/shop/designs.py.
 */

const system = 'system-ui, sans-serif';

export const FACES: Record<string, { family: string; load?: () => Promise<unknown> }> = {
  commissioner: { family: `'Commissioner Variable', ${system}` },
  literata: { family: `'Literata Variable', Georgia, serif` },
  alegreya: { family: `'Alegreya Variable', Georgia, serif` },
  manrope: {
    family: `'Manrope Variable', ${system}`,
    load: () => import('@fontsource-variable/manrope/index.css'),
  },
  nunito: {
    family: `'Nunito Variable', ${system}`,
    load: () => import('@fontsource-variable/nunito/index.css'),
  },
  lora: {
    family: `'Lora Variable', Georgia, serif`,
    load: () => import('@fontsource-variable/lora/index.css'),
  },
  playfair: {
    family: `'Playfair Display Variable', Georgia, serif`,
    load: () => import('@fontsource-variable/playfair-display/index.css'),
  },
  unbounded: {
    family: `'Unbounded Variable', ${system}`,
    load: () => import('@fontsource-variable/unbounded/index.css'),
  },
  comfortaa: {
    family: `'Comfortaa Variable', ${system}`,
    load: () => import('@fontsource-variable/comfortaa/index.css'),
  },
  jetbrains: {
    family: `'JetBrains Mono Variable', ui-monospace, monospace`,
    load: () => import('@fontsource-variable/jetbrains-mono/index.css'),
  },
  cormorant: {
    family: `'Cormorant Garamond Variable', Georgia, serif`,
    load: () =>
      Promise.all([
        import('@fontsource-variable/cormorant-garamond/index.css'),
        import('@fontsource-variable/cormorant-garamond/wght-italic.css'),
      ]),
  },
  oldstandard: {
    family: `'Old Standard TT', Georgia, serif`,
    load: () =>
      Promise.all([
        import('@fontsource/old-standard-tt/400.css'),
        import('@fontsource/old-standard-tt/400-italic.css'),
        import('@fontsource/old-standard-tt/700.css'),
      ]),
  },
  yeseva: {
    family: `'Yeseva One', Georgia, serif`,
    load: () => import('@fontsource/yeseva-one/index.css'),
  },
  poiret: {
    family: `'Poiret One', ${system}`,
    load: () => import('@fontsource/poiret-one/index.css'),
  },
  marck: {
    family: `'Marck Script', cursive`,
    load: () => import('@fontsource/marck-script/index.css'),
  },
  caveat: {
    family: `'Caveat Variable', cursive`,
    load: () => import('@fontsource-variable/caveat/index.css'),
  },
  pacifico: {
    family: `'Pacifico', cursive`,
    load: () => import('@fontsource/pacifico/index.css'),
  },
  amatic: {
    family: `'Amatic SC', ${system}`,
    load: () =>
      Promise.all([
        import('@fontsource/amatic-sc/400.css'),
        import('@fontsource/amatic-sc/700.css'),
      ]),
  },
  balsamiq: {
    family: `'Balsamiq Sans', ${system}`,
    load: () =>
      Promise.all([
        import('@fontsource/balsamiq-sans/400.css'),
        import('@fontsource/balsamiq-sans/700.css'),
      ]),
  },
  oswald: {
    family: `'Oswald Variable', ${system}`,
    load: () => import('@fontsource-variable/oswald/index.css'),
  },
  russo: {
    family: `'Russo One', ${system}`,
    load: () => import('@fontsource/russo-one/index.css'),
  },
  ruslan: {
    family: `'Ruslan Display', Georgia, serif`,
    load: () => import('@fontsource/ruslan-display/index.css'),
  },
  pixel: {
    family: `'Press Start 2P', ui-monospace, monospace`,
    load: () => import('@fontsource/press-start-2p/index.css'),
  },
  ebgaramond: {
    family: `'EB Garamond Variable', Georgia, serif`,
    load: () =>
      Promise.all([
        import('@fontsource-variable/eb-garamond/index.css'),
        import('@fontsource-variable/eb-garamond/wght-italic.css'),
      ]),
  },
  philosopher: {
    family: `'Philosopher', ${system}`,
    load: () =>
      Promise.all([
        import('@fontsource/philosopher/400.css'),
        import('@fontsource/philosopher/400-italic.css'),
        import('@fontsource/philosopher/700.css'),
      ]),
  },
  kurale: {
    family: `'Kurale', Georgia, serif`,
    load: () => import('@fontsource/kurale/index.css'),
  },
  forum: {
    family: `'Forum', Georgia, serif`,
    load: () => import('@fontsource/forum/index.css'),
  },
  neucha: {
    family: `'Neucha', cursive`,
    load: () => import('@fontsource/neucha/index.css'),
  },
  badscript: {
    family: `'Bad Script', cursive`,
    load: () => import('@fontsource/bad-script/index.css'),
  },
  lobster: {
    family: `'Lobster', cursive`,
    load: () => import('@fontsource/lobster/index.css'),
  },
};

export function loadFace(key: string): void {
  void FACES[key]?.load?.();
}

export function family(key: string | undefined): string | undefined {
  return key ? FACES[key]?.family : undefined;
}
