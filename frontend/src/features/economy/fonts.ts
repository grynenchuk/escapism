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
};

export function loadFace(key: string): void {
  void FACES[key]?.load?.();
}

export function family(key: string | undefined): string | undefined {
  return key ? FACES[key]?.family : undefined;
}
