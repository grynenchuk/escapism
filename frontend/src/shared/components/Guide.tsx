import './guide.css';

import type { ReactNode } from 'react';

export interface GuideItem {
  title: string;
  text: ReactNode;
}

/** «Як це працює»: a short answer to each question a newcomer has, foldable once read. With `folded` it waits closed. */
export function Guide({ items, folded = false }: { items: GuideItem[]; folded?: boolean }) {
  return (
    <details open={!folded} className="guide">
      <summary>Як це працює</summary>
      <ul>
        {items.map((item) => (
          <li key={item.title}>
            <h2>{item.title}</h2>
            <p>{item.text}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
