import { Link } from 'react-router';

import { rubricOptions } from '@/shared/lib/rubrics';
import { useAdminData } from '@/features/admin/api';
import { count, longDay } from '@/features/admin/format';
import { useFilters, useSettled } from '@/features/admin/hooks';
import { FORMAT_LABELS, STATE_LABELS, STATE_TONES } from '@/features/admin/labels';
import { Chips, Choice, Data, Filters, Pager, Status, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { SearchField } from '@/shared/components/SearchField';
import { TextField } from '@/shared/components/TextField';
import { searchTerm } from '@/shared/lib/search';

type Work = components['schemas']['AdminWork'];
type WorksQuery = NonNullable<operations['works_api_v1_admin_works_get']['parameters']['query']>;

const LIMIT = 30;

export function WorksPage() {
  const { get, set, offset } = useFilters();
  const q = searchTerm(useSettled(get('q')));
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
    <div className="adm-stack">
      <Filters
        search={
          <SearchField
            label="Пошук твору"
            placeholder="Назва або автор"
            value={get('q')}
            onChange={filter('q')}
          />
        }
        main={
          <Chips
            label="Стан"
            value={state}
            options={[
              ['', 'Усі'],
              ['published', 'Опубліковані'],
              ['draft', 'Чернетки'],
              ['hidden', 'Приховані'],
            ]}
            onChange={filter('state')}
          />
        }
        chosen={[format, get('category'), get('from'), get('to'), get('sort')]}
        onReset={() => {
          set({ format: '', category: '', from: '', to: '', sort: '' });
        }}
        more={
          <>
            <Choice
              label="Формат"
              value={format}
              options={[['', 'Усі'], ...Object.entries(FORMAT_LABELS)]}
              onChange={filter('format')}
            />
            <Choice
              label="Категорія"
              value={get('category')}
              options={[['', 'Усі'], ...rubricOptions(categories.data ?? [])]}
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
              onChange={(value) => {
                set({ sort: value === 'newest' ? '' : value });
              }}
            />
          </>
        }
      />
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
                {
                  head: 'Стан',
                  cell: (work) => (
                    <Status tone={STATE_TONES[work.state]}>{STATE_LABELS[work.state]}</Status>
                  ),
                },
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
    </div>
  );
}
