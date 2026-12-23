/*
 * The marks a writer can put on text, as in Telegram. They are stored in the text itself, so the server
 * and every old message stay as they are:
 *   **жирний**  __курсив__  ++підкреслений++  ~~закреслений~~  `моно`  ||спойлер||  «> » — цитата,
 *   [свій текст](адреса) — посилання: лише http(s), сторінка самого сайту («/…») або людина («@slug»).
 */

import { type OrnamentId, splitOrnaments } from './ornaments';

export type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'mono' | 'spoiler';

export const MARKS: Record<Mark, string> = {
  bold: '**',
  italic: '__',
  underline: '++',
  strike: '~~',
  mono: '`',
  spoiler: '||',
};

/** A link with words of its own keeps the address in `href`; a typed address is its own words. */
export type Node =
  | string
  | { mark: Mark | 'quote' | 'link'; href?: string; children: Node[] }
  // Its sign is its only child, so that previews read it as words.
  | { mark: 'ornament'; ornament: OrnamentId; href?: never; children: Node[] };

const OF_SIGN = Object.fromEntries(Object.entries(MARKS).map(([mark, sign]) => [sign, mark]));
// A mark must hug its words: «2 ** 3 ** 4» and «C++ та C++» stay as they were typed.
export const PAIR = /(\*\*|__|\+\+|~~|\|\||`)(?=\S)([\s\S]*?\S)\1/;

// A web address as people type it, with or without the scheme.
export const ADDRESS = /(?<![\w@/.-])(?:https?:\/\/|www\.)[^\s<>«»"`|]+/i;

// [words](address): the web, a page of this site or a person. Never `//host`, `javascript:` and the like.
// The server reads the same (app/core/text.py).
export const LABELLED =
  /\[([^[\]\n]+)\]\((@[\w-]{1,90}|(?:https?:\/\/|\/(?![/\\]))(?:[^\s()<>"\\]|\([^\s()<>"\\]*\))*)\)/i;
const EVERY_LABELLED = new RegExp(LABELLED.source, 'gi');
const EVERY_ADDRESS = new RegExp(ADDRESS.source, 'gi');

/** The address without the stop, bracket or mark that closes the sentence around it. */
export function trimmed(address: string): string {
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

/** The text with every link blotted out: no mark begins or ends inside an address. */
export function masked(text: string): string {
  return text
    .replace(EVERY_LABELLED, (link) => 'x'.repeat(link.length))
    .replace(EVERY_ADDRESS, (address) => {
      const link = trimmed(address);
      return 'x'.repeat(link.length) + address.slice(link.length);
    });
}

function inline(text: string): Node[] {
  const out: Node[] = [];
  let rest = text;
  for (;;) {
    const found = PAIR.exec(masked(rest));
    const labelled = LABELLED.exec(rest);
    const address = ADDRESS.exec(rest);
    // What comes first wins.
    const first = Math.min(
      found?.index ?? Infinity,
      labelled?.index ?? Infinity,
      address?.index ?? Infinity,
    );
    if (first === Infinity) break;
    if (first) out.push(rest.slice(0, first));
    if (labelled?.index === first) {
      const [whole, words = '', href = ''] = labelled;
      out.push({ mark: 'link', href, children: inline(words) });
      rest = rest.slice(first + whole.length);
    } else if (address?.index === first) {
      const link = trimmed(address[0]);
      out.push({ mark: 'link', children: [link] });
      rest = rest.slice(first + link.length);
    } else if (found) {
      const [whole, sign = ''] = found;
      const inner = rest.slice(first + sign.length, first + whole.length - sign.length);
      const mark = OF_SIGN[sign] as Mark;
      out.push({ mark, children: mark === 'mono' ? [inner] : inline(inner) });
      rest = rest.slice(first + whole.length);
    }
  }
  if (rest) out.push(rest);
  return out;
}

/** Splits text into its ornament lines and what stands between them. */
export function parse(text: string): Node[] {
  return splitOrnaments(text).flatMap((part): Node[] =>
    typeof part === 'string'
      ? blocks(part)
      : [{ mark: 'ornament', ornament: part.id, children: [part.sign] }],
  );
}

/** Splits text into quotes (lines that begin with «> ») and everything between them. */
function blocks(text: string): Node[] {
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

// An opening sign, or a bracket, whose other half was cut away with the end of an excerpt.
const DANGLING = /(?<![\p{L}\p{N}])(?:\*\*|__|\+\+|~~|\[)(?=\S)/gu;
const CUT_LINK = /\[([^[\]\n]+)\]\([^\s)]*…$/;

function flatten(nodes: Node[]): string {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return node;
      if (node.mark === 'spoiler') return HIDDEN;
      const inner = flatten(node.children);
      return node.mark === 'quote' || node.mark === 'ornament' ? `${inner}\n` : inner;
    })
    .join('');
}

/** The words alone, for previews and copies of a list: what was hidden stays hidden. */
export function plain(text: string): string {
  let out = flatten(parse(text));
  // An excerpt may be cut in the middle of a link or a mark: what is left of it is not words.
  if (out.endsWith('…')) out = out.replace(CUT_LINK, '$1…').replace(DANGLING, '');
  // A cut spoiler: hide what is left of it too.
  return out.replace(/\|\|(?=\S)[\s\S]*$/, HIDDEN);
}

/**
 * The marks of an excerpt or a description, to be drawn on a card. A card is often a link itself, so
 * nothing in it can be pressed: links keep their words and what was hidden stays hidden.
 */
export function preview(text: string): Node[] {
  const cut = text.endsWith('…');
  let hidden = false;
  const tidy = (nodes: Node[]): Node[] =>
    nodes.flatMap((node): Node[] => {
      // Everything after a cut spoiler belongs to it.
      if (hidden) return [];
      if (typeof node === 'string') {
        const words = cut ? node.replace(CUT_LINK, '$1…').replace(DANGLING, '') : node;
        const open = words.search(/\|\|(?=\S)/);
        if (open < 0) return [words];
        hidden = true;
        return [words.slice(0, open) + HIDDEN];
      }
      if (node.mark === 'spoiler') return [HIDDEN];
      if (node.mark === 'ornament') return [...node.children, '\n'];
      if (node.mark === 'link' || node.mark === 'quote') return tidy(node.children);
      return [{ mark: node.mark, children: tidy(node.children) }];
    });
  return tidy(parse(text));
}

/** How long a text is for its reader: the address behind a link's words does not count. */
export function readLength(text: string): number {
  return text.replace(EVERY_LABELLED, '$1').length;
}

/**
 * The address a writer gave for a link, made fit to stand in the text; null if it is neither a web
 * address nor a page of this site.
 */
export function linkAddress(typed: string): string | null {
  const value = typed.trim();
  if (!value) return null;
  const inner = value.startsWith('/');
  if (inner && /^\/[/\\]/.test(value)) return null;
  // `javascript:` and other schemes; a port after a host is not one.
  if (!inner && !/^https?:\/\//i.test(value) && /^[a-z][\w+.-]*:(?!\d)/i.test(value)) return null;
  const full = inner ? value : hrefOf(value);
  if (!inner && (!URL.canParse(full) || !new URL(full).hostname.includes('.'))) return null;
  // Spaces, brackets and quotes would end the address early.
  return full.replace(
    /[\s()<>"\\]/g,
    (sign) => `%${sign.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
}
