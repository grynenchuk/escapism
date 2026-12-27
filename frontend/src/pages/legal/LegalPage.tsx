import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';

import { PageHeading } from '@/shared/components/PageHeading';
import { SheetRow } from '@/shared/components/Sheet';
// A copy of backend/app/modules/seo/legal.json, which the server puts into the page for crawlers.
import legal from '@/shared/content/legal.json';

type Name = keyof typeof legal.documents;

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;
const LINK_CLASS = 'underline underline-offset-4';

/** Text with links written as [label](address). */
function Linked({ text }: { text: string }) {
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

function LegalPage({ name }: { name: Name }) {
  const page = legal.documents[name];
  return (
    <SheetRow note={`Редакція від ${legal.date}`}>
      <article className="max-w-prose wrap-break-word">
        <PageHeading title={page.title} />
        <p className="mt-6">
          <Linked text={page.intro} />
        </p>
        {page.sections.map((section) => (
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
        ))}
      </article>
    </SheetRow>
  );
}

export function PrivacyPage() {
  return <LegalPage name="privacy" />;
}

export function TermsPage() {
  return <LegalPage name="terms" />;
}

export function DeleteAccountPage() {
  return <LegalPage name="delete-account" />;
}
