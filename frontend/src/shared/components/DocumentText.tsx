import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';

/* The text of pages kept as JSON, which the server also writes into the page for crawlers. */

export interface DocumentSection {
  title: string;
  /** A string is a paragraph, a list of strings a bulleted list. */
  blocks: (string | string[])[];
}

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;
const LINK_CLASS = 'underline underline-offset-4';

/** Text with links written as [label](address). */
export function Linked({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, label = '', href = ''] = match;
    parts.push(text.slice(from, match.index));
    parts.push(
      href.startsWith('/') ? (
        <Link to={href} className={LINK_CLASS}>
          {label}
        </Link>
      ) : (
        <a href={href} className={LINK_CLASS}>
          {label}
        </a>
      ),
    );
    from = match.index + whole.length;
  }
  parts.push(text.slice(from));
  return parts.map((part, at) => <Fragment key={at}>{part}</Fragment>);
}

export function DocumentSections({ sections }: { sections: DocumentSection[] }) {
  return sections.map((section) => (
    <section key={section.title} className="mt-10">
      <h2 className="text-heading font-medium">{section.title}</h2>
      {section.blocks.map((block, at) =>
        typeof block === 'string' ? (
          <p key={at} className="mt-4">
            <Linked text={block} />
          </p>
        ) : (
          <ul key={at} className="mt-4 list-disc space-y-2 pl-6">
            {block.map((item) => (
              <li key={item}>
                <Linked text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </section>
  ));
}
