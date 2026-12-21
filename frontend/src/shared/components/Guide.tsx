import './guide.css';

import type { ReactNode } from 'react';

export interface GuideItem {
  title: string;
  text: ReactNode;
}

/** «Як це працює»: a short answer to each question a newcomer has, foldable once read. */
export function Guide({ items }: { items: GuideItem[] }) {
  return (
    <details open className="guide">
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
