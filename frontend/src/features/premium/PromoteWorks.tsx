import './premium.css';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { SystemPanel } from '@/features/shell/SystemPanel';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { SearchField } from '@/shared/components/SearchField';
import { searchTerm } from '@/shared/lib/search';

import { type Promotions, usePromotions } from './api';
import { PromotePlans } from './PromoteButton';

const LIMIT = 50;
const SEARCH_FROM = 6;

function left(endsAt: string): string {
  const minutes = Math.max(1, Math.ceil((Date.parse(endsAt) - Date.now()) / 60_000));
  return minutes < 60 ? `${String(minutes)} хв` : `${String(Math.ceil(minutes / 60))} год`;
}

/** From one's own profile: first which work, then for how long. What already runs shows its numbers. */
export function PromoteWorks({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [term, setTerm] = useState('');
  const [chosen, setChosen] = useState<{ id: string; title: string } | null>(null);
  const q = searchTerm(term);
  const mine = usePromotions();
  const works = useQuery({
    queryKey: ['author-works', slug, 'promote', q],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/authors/{slug}', {
          params: { path: { slug }, query: { limit: LIMIT, ...(q ? { q } : {}) } },
        }),
      ).then((page) => page.works),
    placeholderData: keepPreviousData,
  });
  const running = new Map<string, Promotions['items'][number]>(
    mine.data?.items.filter((row) => row.active).map((row) => [row.target_id, row]),
  );
  const full = mine.data ? running.size >= mine.data.max_active : false;

  return (
    <SystemPanel open onClose={onClose} title="Просунути твір">
      {chosen ? (
        <div className="pr-panel">
          <button
            type="button"
            className="pr-back"
            onClick={() => {
              setChosen(null);
            }}
          >
            <ArrowLeft aria-hidden="true" size={16} /> Інший твір
          </button>
          <p className="pr-chosen">«{chosen.title}»</p>
          <PromotePlans target={{ work_id: chosen.id }} onClose={onClose} />
        </div>
      ) : (
        <div className="pr-panel">
          <p className="pr-hint">
            {full
              ? `Одночасно можна просувати не більше ${String(mine.data?.max_active)}. Зачекай, доки одне завершиться.`
              : 'Обери твір — і за Іскорки його побачить більше читачів.'}
          </p>
          {q || (works.data && works.data.total > SEARCH_FROM) ? (
            <SearchField
              label="Пошук серед своїх творів"
              placeholder="Назва твору"
              value={term}
              onChange={setTerm}
            />
          ) : null}
          {works.isPending || mine.isPending ? <Loader label="Гортаємо твої твори…" /> : null}
          {works.isError || mine.isError ? (
            <ErrorState
              compact
              title="Не завантажилось"
              onRetry={() => {
                void works.refetch();
                void mine.refetch();
              }}
            />
          ) : null}
          {works.data && mine.data ? (
            works.data.items.length ? (
              <ul className="pr-works">
                {works.data.items.map((work) => {
                  const now = running.get(work.id);
                  return (
                    <li key={work.id} className={now ? 'is-running' : ''}>
                      <button
                        type="button"
                        disabled={Boolean(now) || full}
                        onClick={() => {
                          setChosen(work);
                        }}
                      >
                        <strong>{work.title}</strong>
                        <small>
                          {now
                            ? `Просувається ще ${left(now.ends_at)} · показів: ${String(now.views)}`
                            : `${work.category?.label ?? 'Твір'} · ${String(work.minutes)} хв читання`}
                        </small>
                        {now || full ? null : <ChevronRight aria-hidden="true" size={18} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p>{q ? 'Такого твору не знайшли.' : 'Спершу опублікуй твір.'}</p>
            )
          ) : null}
        </div>
      )}
    </SystemPanel>
  );
}
