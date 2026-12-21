import './rich-text.css';

import { createElement, type ReactNode, useMemo, useState } from 'react';

import { type Node, parse } from '@/shared/lib/rich';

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

function draw(nodes: Node[]): ReactNode[] {
  return nodes.map((node, at) => {
    if (typeof node === 'string') return node;
    const children = draw(node.children);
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

/** What someone wrote, with its marks. The parent keeps line breaks (`white-space: pre-wrap`). */
export function RichText({ text }: { text: string }) {
  const nodes = useMemo(() => parse(text), [text]);
  return draw(nodes);
}
