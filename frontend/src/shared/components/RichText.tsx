import { EyeOff } from 'lucide-react';
import './rich-text.css';

import {
  createElement,
  Fragment,
  type ReactNode,
  type SyntheticEvent,
  useMemo,
  useState,
} from 'react';
import { Link, useInRouterContext } from 'react-router';

import { OrnamentBreak } from '@/shared/components/Ornament';
import { hrefOf, type Node, parse, preview } from '@/shared/lib/rich';

const TAGS = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', mono: 'code' } as const;

function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  if (shown) return <span className="rt-spoiler is-shown">{children}</span>;
  const show = (event: SyntheticEvent) => {
    // The text around may itself be clickable.
    event.stopPropagation();
    event.preventDefault();
    setShown(true);
  };
  return (
    // Not a <button>: that is always a box of its own, and hidden words must wrap with the sentence.
    <span
      role="button"
      tabIndex={0}
      className="rt-spoiler"
      aria-label="Спойлер: показати"
      title="Прихований текст: натисни, щоб прочитати"
      onClick={show}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') show(event);
      }}
    >
      <EyeOff className="rt-spoiler-sign" aria-hidden="true" />
      <span aria-hidden="true">{children}</span>
    </span>
  );
}

// The same as the server reads: an @ and an address, not part of a word or an e-mail.
const MENTION = /(?<![\w@])@([\w-]{1,90})/g;

/** Someone named with an @ opens their page; the text around may itself be clickable. */
function Mention({ slug }: { slug: string }) {
  const routed = useInRouterContext();
  if (!routed) return <span className="rt-mention">@{slug}</span>;
  return (
    <Link
      to={`/authors/${slug.toLowerCase()}`}
      className="rt-mention"
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      @{slug}
    </Link>
  );
}

// A tag as the server reads it: letters of any alphabet, digits and underscores.
const NAMED = new RegExp(`${MENTION.source}|(?<![\\p{L}\\p{N}_#])#([\\p{L}\\p{N}_]{1,50})`, 'gu');

/** A tag leads to everything written under it. */
function Tag({ name }: { name: string }) {
  const routed = useInRouterContext();
  if (!routed) return <span className="rt-tag">#{name}</span>;
  return (
    <Link
      to={`/discussions?tag=${encodeURIComponent(name.toLowerCase())}`}
      className="rt-tag"
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      #{name}
    </Link>
  );
}

/**
 * A link with words of its own: «[Марія](@mariia)» names a person, «[Читати](/contests/osin)» a page
 * of this site. The site's pages open in place; others in a new tab.
 */
function Labelled({ href, children }: { href: string; children: ReactNode }) {
  const routed = useInRouterContext();
  const person = href.startsWith('@') ? href.slice(1) : '';
  const here = href.startsWith('/') || href.startsWith(`${window.location.origin}/`);
  const stop = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
  };
  if (person && !routed) return <span className="rt-mention">{children}</span>;
  if (person)
    return (
      <Link to={`/authors/${person.toLowerCase()}`} className="rt-mention" onClick={stop}>
        {children}
      </Link>
    );
  if (here && routed)
    return (
      <Link to={href.replace(window.location.origin, '')} className="rt-link" onClick={stop}>
        {children}
      </Link>
    );
  return (
    <a
      className="rt-link"
      href={href}
      // The words are the writer's own: the address shows where they really lead.
      title={href}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      onClick={stop}
    >
      {children}
    </a>
  );
}

function withNames(text: string, tags: boolean): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const found of text.matchAll(NAMED)) {
    const [whole, slug, tag] = found;
    if (tag !== undefined && !tags) continue;
    if (found.index > from) out.push(text.slice(from, found.index));
    out.push(
      slug !== undefined ? (
        <Mention key={found.index} slug={slug} />
      ) : (
        <Tag key={found.index} name={tag ?? ''} />
      ),
    );
    from = found.index + whole.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/** Two or more line breaks in a row, with whatever spaces the empty lines hold. */
const GAP = /\n(?:[^\S\n]*\n)+/g;

/**
 * Empty lines in a work become a small gap instead of whole lines: many poems came with one after
 * every line. The breaks stay in the page, so copying and searching the text work as before.
 */
function withGaps(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const { 0: breaks, index } of text.matchAll(GAP)) {
    if (index > from) out.push(text.slice(from, index));
    const wide = breaks.split('\n').length > 3;
    out.push(
      <span key={index} className={wide ? 'rt-gap is-wide' : 'rt-gap'}>
        {breaks}
      </span>,
    );
    from = index + breaks.length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

interface How {
  mentions: boolean;
  tags: boolean;
  compact?: boolean;
}

/** Inside the words of a link nothing else may be a link. */
const BARE: How = { mentions: false, tags: false };

function draw(nodes: Node[], how: How): ReactNode[] {
  const { mentions, tags } = how;
  return nodes.map((node, at) => {
    if (typeof node === 'string') {
      if (how.compact) return <Fragment key={at}>{withGaps(node)}</Fragment>;
      return mentions ? <Fragment key={at}>{withNames(node, tags)}</Fragment> : node;
    }
    if (node.mark === 'ornament') return <OrnamentBreak key={at} id={node.ornament} />;
    if (node.mark === 'link' && node.href !== undefined) {
      // Words the writer turned into a link are one in a work too; a bare address there stays text.
      return (
        <Labelled key={at} href={node.href}>
          {draw(node.children, BARE)}
        </Labelled>
      );
    }
    if (node.mark === 'link') {
      const [address = ''] = node.children.filter((child) => typeof child === 'string');
      // A typed address is clickable only in what people write to each other.
      if (!mentions) return <Fragment key={at}>{address}</Fragment>;
      return (
        <a
          key={at}
          className="rt-link"
          href={hrefOf(address)}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          onClick={(event) => {
            event.stopPropagation();
          }}
        >
          {address}
        </a>
      );
    }
    // Words in code are shown as they were typed.
    const children = draw(node.children, node.mark === 'mono' ? BARE : how);
    if (node.mark === 'spoiler') return <Spoiler key={at}>{children}</Spoiler>;
    if (node.mark === 'quote')
      return (
        <span key={at} className="rt-quote">
          {children}
        </span>
      );
    return createElement(TAGS[node.mark], { key: at }, ...children);
  });
}

/**
 * What someone wrote, with its marks. The parent keeps line breaks (`white-space: pre-wrap`).
 * `mentions` is for what people say to each other: names and web addresses become links.
 * `tags` is for posts, whose hashtags can be followed.
 * `compact` is for works: empty lines take less room.
 */
export function RichText({
  text,
  mentions = false,
  tags = false,
  compact = false,
}: {
  text: string;
  mentions?: boolean;
  tags?: boolean;
  compact?: boolean;
}) {
  const nodes = useMemo(() => parse(text), [text]);
  return draw(nodes, { mentions, tags, compact });
}

/** An excerpt or a description on a card: the marks are drawn, nothing in it can be pressed. */
export function RichPreview({ text, compact = false }: { text: string; compact?: boolean }) {
  const nodes = useMemo(() => preview(text), [text]);
  return draw(nodes, compact ? { ...BARE, compact } : BARE);
}
