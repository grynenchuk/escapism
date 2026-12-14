import './reader.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, BookOpen, Bookmark, UserRound } from 'lucide-react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { WorkspaceFrame } from '@/features/workspaces/WorkspaceFrame';
import { api, unwrap } from '@/shared/api/client';

const LEGACY_SITE = 'https://escapism.top/';

export function ReaderPage() {
  const person = useMe().data;
  const alias = person?.alias ?? 'читачу';
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
  });

  return (
    <WorkspaceFrame>
      <div className="reader-page">
        <section className="reader-hero" aria-labelledby="reader-title">
          <div className="reader-hero-copy">
            <p className="reader-kicker">ТВІЙ ПРОСТІР ДЛЯ ЧИТАННЯ</p>
            <p className="reader-greeting">Раді бачити тебе, {alias}.</p>
            <h1 id="reader-title">
              Знайди історію,
              <br />
              <em>яка залишиться.</em>
            </h1>
            <p className="reader-lead">
              Відкривай нові голоси, читай у своєму темпі й повертайся до текстів, які
              запам’яталися.
            </p>
            <div className="reader-actions">
              <a href="#catalogue">
                <BookOpen aria-hidden="true" size={17} /> Почати читати
              </a>
              <a className="reader-secondary-action" href="#personal-space">
                Мій простір
              </a>
            </div>
          </div>
          <aside className="reader-note" aria-label="Каталог творів">
            <span className="reader-ornament" aria-hidden="true">
              «
            </span>
            <span className="reader-kicker">НОВИЙ КАТАЛОГ</span>
            <p>Добірка опублікованих творів у новому Escapism.</p>
            <a href={LEGACY_SITE} target="_blank" rel="noreferrer">
              Чинний Escapism <ArrowUpRight aria-hidden="true" size={15} />
            </a>
          </aside>
        </section>

        <section id="catalogue" className="reader-discover" aria-labelledby="reader-discover-title">
          <div className="reader-section-heading">
            <div>
              <p className="reader-kicker">З ЧОГО ПОЧАТИ</p>
              <h2 id="reader-discover-title">Нові тексти</h2>
            </div>
            <p>Обери твір і продовжуй читати тут, у новому просторі.</p>
          </div>
          {catalogue.isPending ? <p role="status">Завантажуємо каталог…</p> : null}
          {catalogue.isError ? (
            <p role="alert">
              Не вдалося завантажити каталог. Спробуй оновити сторінку трохи пізніше.
            </p>
          ) : null}
          {catalogue.data?.items.length === 0 ? (
            <div className="reader-empty">
              <p>Нові твори з’являться тут, коли автори почнуть публікувати в новому Escapism.</p>
              <a href={LEGACY_SITE} target="_blank" rel="noreferrer">
                Читати чинний каталог <ArrowUpRight aria-hidden="true" size={15} />
              </a>
            </div>
          ) : null}
          {catalogue.data?.items.length ? (
            <div className="reader-work-grid">
              {catalogue.data.items.map((work) => (
                <article className="reader-work-card" key={work.id}>
                  <p className="reader-kicker">{work.category?.label ?? work.format}</p>
                  <h3>
                    <Link to={`/works/${work.slug}`}>{work.title}</Link>
                  </h3>
                  <p>{work.excerpt || work.summary}</p>
                  <div>
                    <Link to={`/authors/${work.author.slug}`}>{work.author.alias}</Link>
                    <span>{work.minutes} хв читання</span>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </section>

        <section id="personal-space" className="reader-shelf" aria-label="Особистий простір читача">
          <div>
            <p className="reader-kicker">ЗАКЛАДКИ</p>
            <h2>Твоя полиця</h2>
            <p>Збережені твори та синхронізація читання з’являться в наступному кроці розробки.</p>
            <span className="reader-coming-soon">Незабаром</span>
          </div>
          <div className="reader-account-card">
            <p className="reader-kicker">ТВОЯ СТОРІНКА</p>
            <h2>{alias}</h2>
            <p>Керуй псевдонімом, адресою та налаштуваннями облікового запису.</p>
            <Link to="/account">
              <UserRound aria-hidden="true" size={16} /> Налаштування профілю
            </Link>
          </div>
        </section>

        <nav className="reader-mobile-nav" aria-label="Навігація читача">
          <a href="#catalogue">
            <BookOpen aria-hidden="true" />
            <span>Читати</span>
          </a>
          <a href="#personal-space">
            <Bookmark aria-hidden="true" />
            <span>Полиця</span>
          </a>
          <Link to="/account">
            <UserRound aria-hidden="true" />
            <span>Профіль</span>
          </Link>
        </nav>
      </div>
    </WorkspaceFrame>
  );
}
