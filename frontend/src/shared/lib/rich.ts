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

export type Node = string | { mark: Mark | 'quote' | 'link'; children: Node[] };

const OF_SIGN = Object.fromEntries(Object.entries(MARKS).map(([mark, sign]) => [sign, mark]));
// A mark must hug its words: «2 ** 3 ** 4» and «C++ та C++» stay as they were typed.
const PAIR = /(\*\*|__|\+\+|~~|\|\||`)(?=\S)([\s\S]*?\S)\1/;

// A web address as people type it, with or without the scheme.
const ADDRESS = /(?<![\w@/.-])(?:https?:\/\/|www\.)[^\s<>«»"`|]+/i;

/** The address without the stop, bracket or mark that closes the sentence around it. */
function trimmed(address: string): string {
  let out = address;
  for (;;) {
    const next = out.replace(/(?:[.,;:!?…'’”\]}]|\*\*|__|~~|\+\+)$/, '');
    // A closing bracket belongs to the address only if the address opened it.
    const unpaired = next.endsWith(')') && next.split('(').length < next.split(')').length;
    const cut = unpaired ? next.slice(0, -1) : next;
    if (cut === out) return out;
    out = cut;
  }
}

/** Where a typed address leads; a bare `www.` or `site.com` is taken to be https. */
export function hrefOf(address: string): string {
  return /^https?:\/\//i.test(address) ? address : `https://${address}`;
}

function inline(text: string): Node[] {
  const out: Node[] = [];
  let rest = text;
  for (;;) {
    const found = PAIR.exec(rest);
    const address = ADDRESS.exec(rest);
    // What comes first wins: underscores inside an address are not italics.
    if (address && (!found || address.index < found.index)) {
      const link = trimmed(address[0]);
      if (address.index) out.push(rest.slice(0, address.index));
      out.push({ mark: 'link', children: [link] });
      rest = rest.slice(address.index + link.length);
      continue;
    }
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
