import './writing.css';

import { useState } from 'react';

import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { Ornamented } from '@/shared/components/Ornament';

import { useSimWorks, WORKS_PER_PAGE } from './api';
import { Scene } from './Scene';

function firstLine(body: string) {
  return body
    .split('\n')
    .find((line) => line.trim())
    ?.trim();
}

function Text({ body }: { body: string }) {
  return body ? (
    <p className="sim-manuscript-text">
      <Ornamented text={body} />
    </p>
  ) : (
    <p className="sim-manuscript-text is-blank">Ігровий твір без власного тексту.</p>
  );
}

/** Brings the text just written into view, already open. */
function reveal(element: HTMLDetailsElement | null) {
  element?.querySelector('summary')?.focus({ preventScroll: true });
  element?.scrollIntoView({ block: 'center' });
}

/** Everything written in the game, as a pile of manuscripts. `fresh` is the title saved a moment ago. */
export function Works({ fresh }: { fresh: string | null }) {
  const [page, setPage] = useState(0);
  const works = useSimWorks(page);
  if (works.isError) return <Notice tone="error" title={works.error.message} />;
  if (!works.data?.total) return null;
  const pages = Math.ceil(works.data.total / WORKS_PER_PAGE);
  return (
    <section className="sim-manuscripts" aria-labelledby="sim-works-title">
      <h2 id="sim-works-title">
        Твої твори в грі <span>{works.data.total}</span>
      </h2>
      <ul>
        {works.data.items.map((work, index) => {
          const isFresh = page === 0 && index === 0 && work.title === fresh;
          return (
            <li key={work.id}>
              <details
                open={isFresh || undefined}
                ref={isFresh ? reveal : null}
                className={isFresh ? 'is-fresh' : undefined}
              >
                <summary>
                  <span className="sim-folio">
                    <b>{work.week}</b> тиждень
                  </span>
                  <span className="sim-manuscript-name">
                    <strong>{work.title}</strong>
                    {firstLine(work.body) ? <em>{firstLine(work.body)}</em> : null}
                  </span>
                  <span className="sim-manuscript-mark">
                    {work.sheet ? (
                      <i className="sim-swatch" data-mood={work.sheet} aria-hidden="true" />
                    ) : null}
                    {work.quality === null ? null : (
                      <small>оцінка {String(work.quality)}/100</small>
                    )}
                  </span>
                </summary>
                {work.sheet ? (
                  <div className="sim-desk sim-reading" data-mood={work.sheet}>
                    <Scene mood={work.sheet} week={work.week} />
                    <div className="sim-sheet">
                      <Text body={work.body} />
                    </div>
                  </div>
                ) : (
                  <Text body={work.body} />
                )}
              </details>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <div className="sim-row">
          <Button
            look="secondary"
            disabled={page === 0}
            onClick={() => {
              setPage(page - 1);
            }}
          >
            Новіші
          </Button>
          <Button
            look="secondary"
            disabled={page >= pages - 1}
            onClick={() => {
              setPage(page + 1);
            }}
          >
            Старіші
          </Button>
        </div>
      ) : null}
    </section>
  );
}
