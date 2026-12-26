import './honours.css';

import { useState } from 'react';
import { Link } from 'react-router';

import { useAwards } from '@/features/contests/api';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';

import { AchievementCard } from './AchievementCard';
import { useHonours, useHonoursSettings } from './api';
import { AwardShelf } from './AwardShelf';
import { climb } from './progress';
import { StatsSection } from './StatsSection';
import { TitlesSection } from './TitlesSection';

// Enough to see what comes next; the rest opens on request.
const AHEAD = 6;

/** The literary portfolio on an author's page: awards, titles, achievements, then the numbers. */
export function HonoursSections({ slug }: { slug: string }) {
  const honours = useHonours(slug);
  const awards = useAwards(slug);
  const settings = useHonoursSettings();
  const [all, setAll] = useState(false);

  if (honours.isPending || awards.isPending) return <Skeleton count={3} />;
  if (honours.isError || awards.isError)
    return (
      <ErrorState
        compact
        title="Відзнаки не завантажились"
        onRetry={() => {
          void honours.refetch();
          void awards.refetch();
        }}
      />
    );

  const data = honours.data;
  const earned = data.achievements.filter((item) => item.earned_at);
  // Of every ladder only the next step: the later ones say nothing new yet.
  const ahead = climb(data.achievements).filter(({ item }) => !item.earned_at);

  return (
    <div className="hn">
      <section aria-labelledby="hn-awards">
        <h3 id="hn-awards">Нагороди</h3>
        {awards.data.length ? (
          <AwardShelf awards={awards.data} />
        ) : (
          <Empty title="Нагород ще немає">
            <p>Вони зʼявляються після підтверджених результатів конкурсів і від редакції.</p>
          </Empty>
        )}
      </section>

      <TitlesSection
        titles={data.titles}
        mine={data.mine}
        busy={settings.isPending}
        onChoose={(id) => {
          settings.mutate({ primary_title_id: id });
        }}
      />

      <section aria-labelledby="hn-achievements">
        <h3 id="hn-achievements">Досягнення</h3>
        {data.mine ? (
          <Link to="/achievements" className="hn-link">
            Усі досягнення, прогрес і пояснення
          </Link>
        ) : null}
        {data.mine ? (
          <label className="hn-check">
            <input
              type="checkbox"
              checked={data.hide_locked}
              disabled={settings.isPending}
              onChange={(event) => {
                settings.mutate({ hide_locked: event.target.checked });
              }}
            />
            Не показувати іншим ще не отримані
          </label>
        ) : null}
        {settings.isError ? <p role="alert">{settings.error.message}</p> : null}
        {earned.length ? (
          <ul className="hn-grid" aria-label="Отримані досягнення">
            {earned.map((item) => (
              <AchievementCard key={item.id} item={item} />
            ))}
          </ul>
        ) : (
          <Empty title="Досягнень ще немає">
            <p>Перше зʼявиться з першим опублікованим твором.</p>
          </Empty>
        )}
        {ahead.length ? (
          <>
            <h4 className="hn-subheading">Попереду</h4>
            <ul className="hn-grid" aria-label="Ще не отримані досягнення">
              {(all ? ahead : ahead.slice(0, AHEAD)).map(({ item, ladder }) => (
                <AchievementCard key={item.id} item={item} ladder={ladder} />
              ))}
            </ul>
            {ahead.length > AHEAD ? (
              <button
                type="button"
                className="hn-more"
                aria-expanded={all}
                onClick={() => {
                  setAll(!all);
                }}
              >
                {all ? 'Згорнути' : `Показати всі (${String(ahead.length)})`}
              </button>
            ) : null}
          </>
        ) : null}
      </section>

      <StatsSection stats={data.stats} />
    </div>
  );
}
