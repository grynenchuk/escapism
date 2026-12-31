import '@/features/economy/economy.css';
import '@/features/honours/honours.css';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { AchievementCard } from '@/features/honours/AchievementCard';
import { useMyHonours } from '@/features/honours/api';
import { AwardShelf } from '@/features/honours/AwardShelf';
import { CertificateShelf } from '@/features/honours/CertificateShelf';
import {
  AWARD_KINDS,
  AWARD_MEANINGS,
  CATEGORIES,
  day,
  RARITY,
  RARITY_MEANINGS,
  rarityTabs,
} from '@/features/honours/labels';
import { climb, percentOf, type Rung } from '@/features/honours/progress';
import { ProgressBars } from '@/features/honours/ProgressBars';
import { Tabs } from '@/features/honours/Tabs';
import type { Achievement, Honours } from '@/features/honours/types';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

const SHOW = { all: 'Усі', earned: 'Отримані', ahead: 'Попереду' } as const;
type Show = keyof typeof SHOW;

const grand = (item: Achievement) => item.rarity === 'epic' || item.rarity === 'legendary';

/** One's own achievements: what is close, what is grand, and what each of them means. */
export function AchievementsPage() {
  const honours = useMyHonours();
  return (
    <div className="hn-page mx-auto grid w-full min-w-0 gap-8">
      <title>Досягнення — Escapism</title>
      <Masthead
        kicker="Літопис мого шляху"
        title="Досягнення"
        lead="Що вже здобуто, що це означає і скільки лишилось до наступного."
      />
      {honours.isPending ? (
        <Skeleton count={4} />
      ) : honours.isError ? (
        <ErrorState
          compact
          title="Досягнення не завантажились"
          onRetry={() => void honours.refetch()}
        />
      ) : (
        <Portfolio data={honours.data} />
      )}
    </div>
  );
}

function Portfolio({ data }: { data: Honours }) {
  const [show, setShow] = useState<Show>('all');
  const [chapter, setChapter] = useState<string | null>(null);
  // The tab and the achievement a notification points at live in the address.
  const [params, setParams] = useSearchParams();
  const target = params.get('item');
  const all = data.achievements;
  const tabs = [...rarityTabs(all), ['awards', 'Сертифікати й нагороди'] as const];
  const tab = tabs.find(([id]) => id === params.get('tab'))?.[0] ?? 'all';
  // Whatever was chosen before must not hide what was asked for.
  const [aimed, setAimed] = useState(target);
  if (aimed !== target) {
    setAimed(target);
    if (target) {
      setShow('all');
      setChapter(null);
    }
  }
  useEffect(() => {
    if (!target) return;
    const card = document.querySelector<HTMLElement>('.hn-card[data-target]');
    card?.scrollIntoView({ block: 'center' });
    card?.focus({ preventScroll: true });
  }, [target]);
  const earned = all.filter((item) => item.earned_at);
  const share = all.length ? Math.floor((earned.length / all.length) * 100) : 0;
  const latest = earned.reduce<Achievement | null>(
    (best, item) => ((item.earned_at ?? '') > (best?.earned_at ?? '') ? item : best),
    null,
  );
  const ladders = climb(all);
  const nearest = ladders
    .filter(({ item }) => !item.earned_at && percentOf(item.progress) > 0)
    .sort((a, b) => percentOf(b.item.progress) - percentOf(a.item.progress))
    .slice(0, 3);
  // What is earned is shown one by one; what is ahead, one step of each ladder.
  // A step of a ladder that is asked for takes the ladder's place.
  const aimedAt = (rung: Rung): Rung => {
    const step = rung.ladder.find((item) => item.id === target);
    return step ? { ...rung, item: step } : rung;
  };
  const chosen: Rung[] = (
    show === 'earned'
      ? earned.map((item) => ({ item, ladder: [] }))
      : ladders.map(aimedAt).filter(({ item }) => show === 'all' || !item.earned_at)
  ).filter(({ item }) => tab === 'all' || item.rarity === tab);
  const chapters = Object.keys(CATEGORIES)
    .concat(all.map((item) => item.category))
    .filter((id, at, ids) => ids.indexOf(id) === at)
    .filter((id) => all.some((item) => item.category === id));
  const visible = chosen.filter(({ item }) => !chapter || item.category === chapter);
  const great = visible.filter(({ item }) => grand(item));
  const rest = visible.filter(({ item }) => !grand(item));
  const categories = chapters.filter((id) => rest.some(({ item }) => item.category === id));

  return (
    <div className="hn">
      <section className="hn-hero" aria-label="Загальний прогрес">
        <p className="hn-hero-verse">
          {earned.length
            ? 'Кожна відзнака — рядок, який уже не викреслити.'
            : 'Перша сторінка ще чиста: літопис чекає на перший рядок.'}
        </p>
        <p className="hn-hero-count">
          <strong>{earned.length}</strong> з {all.length} досягнень
        </p>
        <div className="hn-total">
          <progress max={100} value={share} aria-label="Частка отриманих досягнень" />
          <strong>{share}%</strong>
        </div>
        {latest?.earned_at ? (
          <p className="hn-quiet">
            Останнє: «{latest.title}», {day(latest.earned_at)}
          </p>
        ) : null}
        <ul className="hn-rarities">
          {(Object.keys(RARITY) as Achievement['rarity'][]).map((rarity) => {
            const of = all.filter((item) => item.rarity === rarity);
            return of.length ? (
              <li key={rarity} data-rarity={rarity}>
                <span>{RARITY[rarity]}</span>
                <strong>
                  {of.filter((item) => item.earned_at).length} / {of.length}
                </strong>
              </li>
            ) : null;
          })}
        </ul>
      </section>

      <Tabs
        label="Вкладки досягнень"
        tabs={tabs}
        value={tab}
        onChange={(id) => {
          setParams(id === 'all' ? {} : { tab: id }, { replace: true, preventScrollReset: true });
        }}
      />

      {tab === 'all' && (nearest.length || data.next_rank) ? (
        <section aria-labelledby="hn-near">
          <h3 id="hn-near">Найближчі цілі</h3>
          <p className="hn-epigraph">Ще кілька рядків — і вони твої.</p>
          <ul className="hn-grid">
            {data.next_rank ? (
              <li className="hn-card hn-rank">
                <div className="hn-card-text">
                  <p className="hn-kicker">Наступний ранг</p>
                  <h4>{data.next_rank.name}</h4>
                  <p className="hn-quiet">{data.next_rank.description}</p>
                  <ProgressBars name={data.next_rank.name} steps={data.next_rank.progress} />
                </div>
              </li>
            ) : null}
            {nearest.map(({ item, ladder }) => (
              <AchievementCard key={item.id} item={item} ladder={ladder} />
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'awards' ? null : (
        <>
          <div className="segmented flex" role="group" aria-label="Які досягнення показати">
            {(Object.keys(SHOW) as Show[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={show === id}
                onClick={() => {
                  setShow(id);
                }}
              >
                {SHOW[id]}
              </button>
            ))}
          </div>

          <div className="hn-chapters" role="group" aria-label="Розділ досягнень">
            {[null, ...chapters].map((id) => (
              <button
                key={id ?? 'all'}
                type="button"
                className="hn-more"
                aria-pressed={chapter === id}
                onClick={() => {
                  setChapter(id);
                }}
              >
                {id ? (CATEGORIES[id] ?? id) : 'Усі розділи'}
              </button>
            ))}
          </div>

          {great.length ? (
            <section className="hn-epic" aria-labelledby="hn-great">
              <h3 id="hn-great">Епічні та легендарні</h3>
              <p className="hn-quiet">
                Найбільші цілі, часом із кількома умовами. Їх здобувають місяцями, а дехто роками.
              </p>
              <Shelf
                key={show}
                name="Епічні та легендарні"
                rungs={great}
                full={chapter !== null}
                target={target}
              />
            </section>
          ) : null}

          {categories.map((category) => (
            <section key={category} aria-label={CATEGORIES[category] ?? category}>
              <h3>{CATEGORIES[category] ?? category}</h3>
              <Shelf
                key={show}
                name={CATEGORIES[category] ?? category}
                rungs={rest.filter(({ item }) => item.category === category)}
                full={chapter !== null}
                target={target}
              />
            </section>
          ))}

          {!great.length && !rest.length ? (
            <Empty title="Тут порожньо">
              <p>Під цей вибір досягнень немає.</p>
            </Empty>
          ) : null}
        </>
      )}

      {tab === 'all' || tab === 'awards' ? (
        <section aria-labelledby="hn-my-awards">
          <h3 id="hn-my-awards">Мої нагороди</h3>
          <p className="hn-epigraph">Печатки за слова, які почули інші.</p>
          {data.awards.length ? (
            <AwardShelf awards={data.awards} />
          ) : (
            <Empty title="Нагород ще немає">
              <p>Вони зʼявляються після підтверджених результатів конкурсів і від редакції.</p>
            </Empty>
          )}
        </section>
      ) : null}

      {(tab === 'all' || tab === 'awards') && data.certificates.length ? (
        <section aria-labelledby="hn-my-certificates">
          <h3 id="hn-my-certificates">Мої сертифікати</h3>
          <CertificateShelf certificates={data.certificates} />
        </section>
      ) : null}

      <section aria-labelledby="hn-legend">
        <h3 id="hn-legend">Що означають відзнаки</h3>
        <p className="hn-quiet">
          Досягнення зʼявляються самі, щойно виконано умови, і одразу приносять Іскорки: що
          рідкісніше, то більше. Нагороди дають за результатами конкурсів або рішенням редакції.
          Титул показується біля імені.
        </p>
        <div className="hn-legend">
          <dl>
            {(Object.keys(AWARD_KINDS) as (keyof typeof AWARD_KINDS)[]).map((kind) => (
              <div key={kind}>
                <dt>{AWARD_KINDS[kind]}</dt>
                <dd>{AWARD_MEANINGS[kind]}</dd>
              </div>
            ))}
          </dl>
          <dl>
            {(Object.keys(RARITY) as Achievement['rarity'][]).map((rarity) => (
              <div key={rarity}>
                <dt>{RARITY[rarity]}</dt>
                <dd>{RARITY_MEANINGS[rarity]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
    </div>
  );
}

const FIRST = 4;

/** One chapter: the goals within reach first, a few at once; the rest on request. */
function Shelf({
  name,
  rungs,
  full,
  target,
}: {
  name: string;
  rungs: Rung[];
  full: boolean;
  target: string | null;
}) {
  const [open, setOpen] = useState(false);
  const near = [...rungs].sort((a, b) => percentOf(b.item.progress) - percentOf(a.item.progress));
  const aimed = near.some(({ item }) => item.id === target);
  const hidden = full || open || aimed ? 0 : Math.max(0, near.length - FIRST);
  return (
    <>
      <ul className="hn-grid">
        {(hidden ? near.slice(0, FIRST) : near).map(({ item, ladder }) => (
          <AchievementCard key={item.id} item={item} ladder={ladder} target={item.id === target} />
        ))}
      </ul>
      {hidden ? (
        <button
          type="button"
          className="hn-more"
          aria-label={`Показати ще ${String(hidden)}: ${name}`}
          onClick={() => {
            setOpen(true);
          }}
        >
          Показати ще {hidden}
        </button>
      ) : null}
    </>
  );
}
