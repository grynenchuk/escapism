import { useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import type { components } from '@/shared/api/schema';

type Work = components['schemas']['WorkCard'];

const LIMIT = 6;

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
    .slice(0, LIMIT);

  return (
    <section className="echo-section" aria-labelledby="echo-title">
      <header className="echo-heading">
        <div>
          <p className="reader-kicker">ДОСЛІДИ СХОЖЕ</p>
          <h2 id="echo-title">Літературні відлуння</h2>
        </div>
        <p>
          Зв’язки між текстами за автором, рубрикою та темами. Обери схожий текст — і проклади новий
          читацький маршрут.
        </p>
      </header>
      {related.length ? (
        <div className="echo-route">
          <div className="echo-hub">
            <span>ЗАРАЗ ЧИТАЄМО</span>
            <Link to={`/works/${focus.slug}`}>{focus.title}</Link>
            <small>
              {focus.author.alias}
              <UserBadge appearance={focus.author.appearance} size={14} />
            </small>
          </div>
          <ul className="echo-list" aria-label={`Твори, пов’язані з «${focus.title}»`}>
            {related.map(({ work }) => (
              <li key={work.id}>
                <button
                  type="button"
                  className="echo-node"
                  onClick={() => {
                    setFocusId(work.id);
                  }}
                >
                  <span>{work.title}</span>
                  <small>
                    {work.author.alias}
                    <UserBadge appearance={work.author.appearance} size={14} /> ·{' '}
                    <em>{reason(work, focus)}</em>
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="echo-empty">
          Карта побудується з опублікованих творів, які мають спільну рубрику, автора або тег.
        </p>
      )}
    </section>
  );
}
