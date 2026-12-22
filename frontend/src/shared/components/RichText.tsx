import './rich-text.css';

import { createElement, Fragment, type ReactNode, useMemo, useState } from 'react';
import { Link, useInRouterContext } from 'react-router';

import { hrefOf, type Node, parse } from '@/shared/lib/rich';

const TAGS = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', mono: 'code' } as const;

function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  if (shown) return <span className="rt-spoiler is-shown">{children}</span>;
  return (
    <button
      type="button"
      className="rt-spoiler"
      aria-label="Спойлер: показати"
      onClick={(event) => {
        // The text around may itself be clickable.
        event.stopPropagation();
        setShown(true);
      }}
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}

/* «[Марія](@mariia)» names a person and «[Читати](/contests/osin)» a page of this site. */
const TOKEN =
  /\[([^\]\n]{1,90})\]\((@[\w-]{1,90}|\/(?!\/)[\w/-]{1,200})\)|(?<![\w@])@([\w-]{1,90})/g;

/** A link inside the site; the text around may itself be clickable. */
function Inner({ to, className, label }: { to: string; className: string; label: string }) {
  const routed = useInRouterContext();
  if (!routed) return <span className={className}>{label}</span>;
  return (
    <Link
      to={to}
      className={className}
      onClick={(event) => {
        event.stopPropagation();
      }}
    >
      {label}
    </Link>
  );
}

const page = (slug: string) => `/authors/${slug.toLowerCase()}`;

function withMentions(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let from = 0;
  for (const found of text.matchAll(TOKEN)) {
    if (found.index > from) out.push(text.slice(from, found.index));
    const [, label, target = '', slug] = found;
    out.push(
      label === undefined ? (
        <Inner
          key={found.index}
          className="rt-mention"
          to={page(slug ?? '')}
          label={`@${slug ?? ''}`}
        />
      ) : (
        <Inner
          key={found.index}
          className={target.startsWith('@') ? 'rt-mention' : 'rt-link'}
          to={target.startsWith('@') ? page(target.slice(1)) : target}
          label={label}
        />
      ),
    );
    from = found.index + found[0].length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
function draw(nodes: Node[], mentions: boolean): ReactNode[] {
  return nodes.map((node, at) => {
    if (typeof node === 'string') {
      return mentions ? <Fragment key={at}>{withMentions(node)}</Fragment> : node;
    }
    if (node.mark === 'link') {
      const [address = ''] = node.children.filter((child) => typeof child === 'string');
      // Only what people write to each other is clickable; the text of a work stays a text.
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
    const children = draw(node.children, mentions && node.mark !== 'mono');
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
 */
export function RichText({ text, mentions = false }: { text: string; mentions?: boolean }) {
  const nodes = useMemo(() => parse(text), [text]);
  return draw(nodes, mentions);
}
