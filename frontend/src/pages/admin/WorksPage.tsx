import { Link } from 'react-router';

import { useAdminData } from '@/features/admin/api';
import { count, longDay } from '@/features/admin/format';
import { useFilters, useSettled } from '@/features/admin/hooks';
import { FORMAT_LABELS, STATE_LABELS } from '@/features/admin/labels';
import { Choice, Data, Pager, Panel, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { SearchField } from '@/shared/components/SearchField';
import { TextField } from '@/shared/components/TextField';

type Work = components['schemas']['AdminWork'];
type WorksQuery = NonNullable<operations['works_api_v1_admin_works_get']['parameters']['query']>;

const LIMIT = 30;

export function WorksPage() {
  const { get, set, offset } = useFilters();
  const q = useSettled(get('q'));
  const state = get('state') as Work['state'] | '';
  const format = get('format') as Work['format'] | '';
  const sort = (get('sort') || 'newest') as NonNullable<WorksQuery['sort']>;
  const params: WorksQuery = {
    q,
    sort,
    limit: LIMIT,
    offset,
    ...(state ? { state } : {}),
    ...(format ? { format } : {}),
    ...(get('category') ? { category_id: get('category') } : {}),
    ...(get('author') ? { author_id: get('author') } : {}),
    ...(get('from') ? { created_from: get('from') } : {}),
    ...(get('to') ? { created_to: get('to') } : {}),
  };
  const works = useAdminData(['works', params], () =>
    unwrap(api.GET('/api/v1/admin/works', { params: { query: params } })),
  );
  const categories = useAdminData(['category-options'], () =>
    unwrap(api.GET('/api/v1/categories')),
  );
  const filter = (name: string) => (value: string) => {
    set({ [name]: value });
  };

  return (
    <Panel title="Твори">
      <div className="adm-filters">
        <SearchField
          label="Пошук твору"
          placeholder="Назва або автор"
          value={get('q')}
          onChange={filter('q')}
        />
        <Choice
          label="Стан"
          value={state}
          options={[['', 'Усі'], ...Object.entries(STATE_LABELS)]}
          onChange={filter('state')}
        />
        <Choice
          label="Формат"
          value={format}
          options={[['', 'Усі'], ...Object.entries(FORMAT_LABELS)]}
          onChange={filter('format')}
        />
        <Choice
          label="Категорія"
          value={get('category')}
          options={[
            ['', 'Усі'],
            ...(categories.data ?? []).map((one) => [one.id, one.label] as const),
          ]}
          onChange={filter('category')}
        />
        <TextField
          label="Створено з"
          type="date"
          value={get('from')}
          onChange={(event) => {
            set({ from: event.target.value });
          }}
        />
        <TextField
          label="Створено по"
          type="date"
          value={get('to')}
          onChange={(event) => {
            set({ to: event.target.value });
          }}
        />
        <Choice
          label="Сортувати"
          value={sort}
          options={[
            ['newest', 'Спочатку нові'],
            ['oldest', 'Спочатку давні'],
            ['published', 'За датою публікації'],
            ['views', 'За переглядами'],
            ['title', 'За назвою'],
          ]}
          onChange={filter('sort')}
        />
      </div>
      {get('author') ? (
        <p className="adm-note">
          Лише твори одного автора.{' '}
          <button
            type="button"
            className="adm-link"
            onClick={() => {
              set({ author: '' });
            }}
          >
            Показати всі
          </button>
        </p>
      ) : null}
      <Data query={works}>
        {(page) => (
          <>
            <Table<Work>
              label="Твори"
              rows={page.items}
              rowKey={(work) => work.id}
              empty="Творів не знайдено."
              columns={[
                {
                  head: 'Твір',
                  cell: (work) => (
                    <>
                      <Link to={`/admin/works/${work.id}`}>{work.title || 'Без назви'}</Link>
                      <span className="adm-sub">{work.author}</span>
                    </>
                  ),
                },
                { head: 'Стан', cell: (work) => STATE_LABELS[work.state] },
                { head: 'Формат', cell: (work) => FORMAT_LABELS[work.format] ?? work.format },
                { head: 'Категорія', cell: (work) => work.category ?? '—' },
                { head: 'Слів', numeric: true, cell: (work) => count(work.word_count) },
                { head: 'Перегляди', numeric: true, cell: (work) => count(work.view_count) },
                {
                  head: 'Створено',
                  numeric: true,
                  cell: (work) => longDay(work.created_at.slice(0, 10)),
                },
              ]}
            />
            <Pager
              total={page.total}
              offset={offset}
              limit={LIMIT}
              onMove={(next) => {
                set({ offset: String(next) });
              }}
            />
          </>
        )}
      </Data>
    </Panel>
  );
}
