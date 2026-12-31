import './honours.css';

import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { useAwards } from '@/features/contests/api';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';

import { AchievementCard } from './AchievementCard';
import { useHonours, useHonoursSettings } from './api';
import { AwardShelf } from './AwardShelf';
import { CertificateShelf } from './CertificateShelf';
import { rarityTabs } from './labels';
import { climb } from './progress';
import { StatsSection } from './StatsSection';
import { Tabs } from './Tabs';
import { TitlesSection } from './TitlesSection';

// Enough to see what comes next; the rest opens on request.
const AHEAD = 6;

/** The literary portfolio on an author's page: achievements, awards, titles and numbers, a tab each. */
export function HonoursSections({ slug }: { slug: string }) {
  const honours = useHonours(slug);
  const awards = useAwards(slug);
  const settings = useHonoursSettings();
  const [all, setAll] = useState(false);
  const [rarity, setRarity] = useState('all');
  // A link to one award (the badge at the top of the page) opens its tab.
  const [params] = useSearchParams();
  const [section, setSection] = useState(params.has('award') ? 'awards' : 'achievements');
  if (params.has('award') && section !== 'awards') setSection('awards');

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
  const tabs = [
    ['achievements', 'Досягнення'] as const,
    ['awards', 'Сертифікати й нагороди'] as const,
    ...(data.titles.length ? [['titles', 'Титули'] as const] : []),
    ['stats', 'Статистика'] as const,
  ];
  const ofRarity = data.achievements.filter((item) => rarity === 'all' || item.rarity === rarity);
  const earned = ofRarity.filter((item) => item.earned_at);
  // Of every ladder only the next step: the later ones say nothing new yet.
  const ahead = climb(data.achievements).filter(
    ({ item }) => !item.earned_at && (rarity === 'all' || item.rarity === rarity),
  );

  return (
    <div className="hn">
      <Tabs label="Відзнаки" tabs={tabs} value={section} onChange={setSection} />

      {section === 'awards' && (awards.data.length || !data.certificates.length) ? (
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
      ) : null}
      {section === 'awards' && data.certificates.length ? (
        <section aria-labelledby="hn-certificates">
          <h3 id="hn-certificates">Сертифікати</h3>
          <CertificateShelf certificates={data.certificates} />
        </section>
      ) : null}

      {section === 'titles' ? (
        <TitlesSection
          titles={data.titles}
          mine={data.mine}
          busy={settings.isPending}
          onChoose={(id) => {
            settings.mutate({ primary_title_id: id });
          }}
        />
      ) : null}

      {section === 'achievements' ? (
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
          <Tabs
            label="Вкладки досягнень"
            tabs={rarityTabs(data.achievements)}
            value={rarity}
            onChange={setRarity}
          />
          {earned.length ? (
            <ul className="hn-grid" aria-label="Отримані досягнення">
              {earned.map((item) => (
                <AchievementCard key={item.id} item={item} />
              ))}
            </ul>
          ) : (
            <Empty title={rarity === 'all' ? 'Досягнень ще немає' : 'Тут ще нічого не отримано'}>
              <p>
                {rarity === 'all'
                  ? 'Перше зʼявиться з першим опублікованим твором.'
                  : 'Що ще попереду, видно нижче.'}
              </p>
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
      ) : null}

      {section === 'stats' ? <StatsSection stats={data.stats} /> : null}
    </div>
  );
}
