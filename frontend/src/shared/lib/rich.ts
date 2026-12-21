/*
 * The marks a writer can put on text, as in Telegram. They are stored in the text itself, so the server
 * and every old message stay as they are:
 *   **жирний**  __курсив__  ++підкреслений++  ~~закреслений~~  `моно`  ||спойлер||  «> » — цитата.
 */

export type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'mono' | 'spoiler';

export const MARKS: Record<Mark, string> = {
  bold: '**',
  italic: '__',
  underline: '++',
  strike: '~~',
  mono: '`',
  spoiler: '||',
};

export type Node = string | { mark: Mark | 'quote'; children: Node[] };

const OF_SIGN = Object.fromEntries(Object.entries(MARKS).map(([mark, sign]) => [sign, mark]));
// A mark must hug its words: «2 ** 3 ** 4» and «C++ та C++» stay as they were typed.
const PAIR = /(\*\*|__|\+\+|~~|\|\||`)(?=\S)([\s\S]*?\S)\1/;

function inline(text: string): Node[] {
  const out: Node[] = [];
  let rest = text;
  for (;;) {
    const found = PAIR.exec(rest);
    if (!found) break;
    const [whole, sign = '', inner = ''] = found;
    if (found.index) out.push(rest.slice(0, found.index));
    const mark = OF_SIGN[sign] as Mark;
    out.push({ mark, children: mark === 'mono' ? [inner] : inline(inner) });
    rest = rest.slice(found.index + whole.length);
  }
  if (rest) out.push(rest);
  return out;
}

/** Splits text into quotes (lines that begin with «> ») and everything between them. */
export function parse(text: string): Node[] {
  const out: Node[] = [];
  const quoted = /(?:^>(?: |$)[^\n]*(?:\n|$))+/gm;
  let at = 0;
  for (const found of text.matchAll(quoted)) {
    if (found.index > at) out.push(...inline(text.slice(at, found.index)));
    const body = found[0].replace(/^> ?/gm, '').replace(/\n$/, '');
    out.push({ mark: 'quote', children: inline(body) });
    at = found.index + found[0].length;
  }
  if (at < text.length) out.push(...inline(text.slice(at)));
  return out;
}

const HIDDEN = '▒▒▒';

function flatten(nodes: Node[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return node;
      if (node.mark === 'spoiler') return HIDDEN;
      const inner = flatten(node.children);
      return node.mark === 'quote' ? `${inner}\n` : inner;
    })
    .join('');
}

/** The words alone, for previews and copies of a list: what was hidden stays hidden. */
export function plain(text: string): string {
  // An excerpt may be cut in the middle of a spoiler: hide what is left of it too.
  return flatten(parse(text)).replace(/\|\|(?=\S)[\s\S]*$/, HIDDEN);
}
