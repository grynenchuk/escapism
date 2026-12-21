import '@/features/honours/honours.css';

import { useState } from 'react';

import { AchievementCard } from '@/features/honours/AchievementCard';
import { useMyHonours } from '@/features/honours/api';
import { AwardShelf } from '@/features/honours/AwardShelf';
import {
  AWARD_KINDS,
  AWARD_MEANINGS,
  CATEGORIES,
  RARITY,
  RARITY_MEANINGS,
} from '@/features/honours/labels';
import { percentOf } from '@/features/honours/progress';
import { ProgressBars } from '@/features/honours/ProgressBars';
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
  const all = data.achievements;
  const earned = all.filter((item) => item.earned_at);
  const share = all.length ? Math.floor((earned.length / all.length) * 100) : 0;
  const nearest = all
    .filter((item) => !item.earned_at && percentOf(item.progress) > 0)
    .sort((a, b) => percentOf(b.progress) - percentOf(a.progress))
    .slice(0, 3);
  const wanted = (item: Achievement) =>
    show === 'all' || (show === 'earned') === (item.earned_at !== null);
  const great = all.filter((item) => grand(item) && wanted(item));
  const rest = all.filter((item) => !grand(item) && wanted(item));
  const categories = [...new Set(rest.map((item) => item.category))];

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

      {nearest.length || data.next_rank ? (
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
            {nearest.map((item) => (
              <AchievementCard key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ) : null}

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

      {great.length ? (
        <section className="hn-epic" aria-labelledby="hn-great">
          <h3 id="hn-great">Епічні та легендарні</h3>
          <p className="hn-quiet">
            Великі цілі з кількома умовами. Їх здобувають місяцями, а дехто роками.
          </p>
          <ul className="hn-grid">
            {great.map((item) => (
              <AchievementCard key={item.id} item={item} />
            ))}
          </ul>
        </section>
      ) : null}

      {categories.map((category) => (
        <section key={category} aria-label={CATEGORIES[category] ?? category}>
          <h3>{CATEGORIES[category] ?? category}</h3>
          <ul className="hn-grid">
            {rest
              .filter((item) => item.category === category)
              .map((item) => (
                <AchievementCard key={item.id} item={item} />
              ))}
          </ul>
        </section>
      ))}

      {!great.length && !rest.length ? (
        <Empty title="Тут порожньо">
          <p>Під цей вибір досягнень немає.</p>
        </Empty>
      ) : null}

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

      <section aria-labelledby="hn-legend">
        <h3 id="hn-legend">Що означають відзнаки</h3>
        <p className="hn-quiet">
          Досягнення зʼявляються самі, щойно виконано умови. Нагороди дають за результатами
          конкурсів або рішенням редакції. Титул показується біля імені.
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
