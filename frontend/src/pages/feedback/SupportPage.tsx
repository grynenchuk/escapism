import '@/features/feedback/feedback.css';

import { Check, Copy, ExternalLink, HeartHandshake } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useSupport } from '@/features/feedback/api';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

type Method = components['schemas']['SupportMethodOut'];

export function SupportPage() {
  const support = useSupport();
  const page = support.data;
  return (
    <div className="workspace-content grid gap-6">
      <title>Підтримати · Escapism</title>
      <Masthead title={page?.title ?? 'Підтримати Escapism'} />
      {support.isError ? (
        <ErrorState compact title="Не вдалося завантажити" onRetry={() => void support.refetch()} />
      ) : !page ? (
        <Skeleton variant="block" />
      ) : (
        <>
          {page.body ? <p className="fb-text max-w-prose">{page.body}</p> : null}
          {page.methods.length ? (
            <>
              <ul className="fb-cards fb-methods" aria-label="Способи підтримки">
                {page.methods.map((method) => (
                  <Way key={method.id} method={method} />
                ))}
              </ul>
              <p className="fb-meta">
                Сайт не приймає платежів: переказ відбувається у твоєму банку чи сервісі за
                посиланням або реквізитами.
              </p>
            </>
          ) : (
            <Empty title="Способи підтримки ще готуються">
              <p>
                А поки можна допомогти інакше: читати, ділитися текстами й радити нам, що змінити.
              </p>
              <Link to="/suggest" className="underline">
                Запропонувати ідею
              </Link>
            </Empty>
          )}
        </>
      )}
    </div>
  );
}

function Way({ method }: { method: Method }) {
  const [copied, setCopied] = useState(false);
  return (
    <li className="fb-card">
      <h2 className="flex items-center gap-2">
        <HeartHandshake aria-hidden="true" size={18} />
        {method.name}
      </h2>
      {method.description ? <p className="fb-text">{method.description}</p> : null}
      {method.details ? (
        <>
          <p className="fb-details">{method.details}</p>
          <Button
            look="secondary"
            className="justify-self-start"
            onClick={() => {
              // Refused by some browsers: the text stays selectable by hand.
              void navigator.clipboard.writeText(method.details).then(
                () => {
                  setCopied(true);
                },
                () => undefined,
              );
            }}
          >
            {copied ? (
              <Check aria-hidden="true" size={16} />
            ) : (
              <Copy aria-hidden="true" size={16} />
            )}
            {copied ? 'Скопійовано' : 'Копіювати реквізити'}
          </Button>
        </>
      ) : null}
      {method.url ? (
        <a
          className="inline-flex min-h-11 items-center gap-2 justify-self-start underline"
          href={method.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink aria-hidden="true" size={16} />
          Відкрити: {new URL(method.url).hostname}
        </a>
      ) : null}
    </li>
  );
}
