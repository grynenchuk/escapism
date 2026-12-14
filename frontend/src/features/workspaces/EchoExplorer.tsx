import { useState } from 'react';
import { Link } from 'react-router';

import type { components } from '@/shared/api/schema';

type Work = components['schemas']['WorkCard'];

const NODES = [
  { x: 50, y: 7 },
  { x: 82, y: 25 },
  { x: 82, y: 75 },
  { x: 50, y: 93 },
  { x: 18, y: 75 },
  { x: 18, y: 25 },
];

function reason(work: Work, focus: Work): string {
  if (work.category?.id && work.category.id === focus.category?.id) return 'спільна рубрика';
  if (work.author.slug === focus.author.slug) return 'той самий автор';
  const sharedTag = work.tags.find((tag) => focus.tags.includes(tag));
  return sharedTag ? `тег «${sharedTag}»` : 'поруч у стрічці';
}

export function EchoExplorer({ works }: { works: Work[] }) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const focus = works.find((work) => work.id === focusId) ?? works[0];
  if (!focus) return null;

  const related = works
    .filter((work) => work.id !== focus.id)
    .map((work) => ({
      work,
      score:
        Number(Boolean(work.category?.id && work.category.id === focus.category?.id)) * 3 +
        Number(work.author.slug === focus.author.slug) * 2 +
        work.tags.filter((tag) => focus.tags.includes(tag)).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.work.published_at.localeCompare(a.work.published_at))
    .slice(0, NODES.length);

  return (
    <section className="echo-section" aria-labelledby="echo-title">
      <header className="echo-heading">
        <div>
          <p className="reader-kicker">ДОСЛІДИ СХОЖЕ</p>
          <h2 id="echo-title">Літературні відлуння</h2>
        </div>
        <p>
          Зв’язки між текстами за автором, рубрикою та темами. Обери вузол — і проклади новий
          читацький маршрут.
        </p>
      </header>
      {related.length ? (
        <div className="echo-network" aria-label={`Твори, пов’язані з «${focus.title}»`}>
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            {related.map(({ work }, index) => (
              <line
                key={work.id}
                x1="50"
                y1="50"
                x2={NODES[index]?.x ?? 50}
                y2={NODES[index]?.y ?? 50}
              />
            ))}
          </svg>
          <div className="echo-hub">
            <span>ЗАРАЗ ЧИТАЄМО</span>
            <Link to={`/works/${focus.slug}`}>{focus.title}</Link>
            <small>{focus.author.alias}</small>
          </div>
          {related.map(({ work }, index) => {
            const point = NODES[index] ?? { x: 50, y: 50 };
            return (
              <button
                type="button"
                key={work.id}
                className={`echo-node ${work.id === focusId ? 'is-selected' : ''}`}
                style={{ left: `${String(point.x)}%`, top: `${String(point.y)}%` }}
                aria-pressed={work.id === focusId}
                onClick={() => {
                  setFocusId(work.id);
                }}
                title={`${work.title} — ${reason(work, focus)}`}
              >
                <span>{work.title}</span>
                <small>{reason(work, focus)}</small>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="echo-empty">
          Карта побудується з опублікованих творів, які мають спільну рубрику, автора або тег.
        </p>
      )}
    </section>
  );
}
