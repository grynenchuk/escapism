import { Link } from 'react-router';

import { rubricOptions } from '@/shared/lib/rubrics';
import { useAdminData } from '@/features/admin/api';
import { Bars, Columns, Figure, StatTile } from '@/features/admin/charts';
import { count, longDay, percent } from '@/features/admin/format';
import { useFilters, usePeriod, useSettled } from '@/features/admin/hooks';
import {
  AWARD_LABELS,
  FEATURE_LABELS,
  FORMAT_LABELS,
  METRIC_LABELS,
} from '@/features/admin/labels';
import { AuthorRows, WorkRows } from '@/features/admin/tables';
import { Choice, Data, Empty, Pager, Panel, PeriodPicker, Table } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { SearchField } from '@/shared/components/SearchField';
import { Tabs } from '@/shared/components/Tabs';
import { searchTerm } from '@/shared/lib/search';

import { Health } from './HealthTab';
import { Traffic } from './TrafficTab';

type Schemas = components['schemas'];
type Metric = Schemas['Metric'];
type Bucket = Schemas['PeriodOut']['bucket'];
type AuthorsQuery = NonNullable<
  operations['authors_api_v1_admin_analytics_authors_get']['parameters']['query']
>;
type WorksQuery = NonNullable<
  operations['works_api_v1_admin_analytics_works_get']['parameters']['query']
>;

const LIMIT = 20;

export function AnalyticsPage() {
  return (
    <>
      <PeriodPicker />
      <Tabs
        label="Розділи аналітики"
        tabs={[
          { id: 'audience', label: 'Аудиторія', content: <Audience /> },
          { id: 'traffic', label: 'Відвідування', content: <Traffic /> },
          { id: 'authors', label: 'Автори', content: <Authors /> },
          { id: 'works', label: 'Твори', content: <Works /> },
          { id: 'readers', label: 'Читачі', content: <Readers /> },
          { id: 'engagement', label: 'Залучення', content: <Engagement /> },
          { id: 'contests', label: 'Конкурси', content: <Contests /> },
          { id: 'health', label: 'Стан сайту', content: <Health /> },
        ]}
      />
    </>
  );
}

function Compared({ period }: { period: Schemas['PeriodOut'] }) {
  return (
    <p className="adm-note">
      {longDay(period.start)} – {longDay(period.end)}, порівняно з {longDay(period.previous_start)}{' '}
      – {longDay(period.previous_end)}.
    </p>
  );
}

function Metrics({ metrics, bucket }: { metrics: Metric[]; bucket: Bucket }) {
  return (
    <>
      <div className="adm-tiles">
        {metrics.map((metric) => (
          <StatTile key={metric.key} metric={metric} />
        ))}
      </div>
      <div className="adm-grid">
        {metrics.map((metric) => (
          <Panel key={metric.key} title={METRIC_LABELS[metric.key]}>
            <Columns label={METRIC_LABELS[metric.key]} points={metric.series} bucket={bucket} />
          </Panel>
        ))}
      </div>
    </>
  );
}

const since = (date: string | null) =>
  date
    ? `Перегляди вимірюються з ${longDay(date)}: раніших даних немає.`
    : 'Перегляди ще не зафіксовано: дані з’являться з першими читаннями.';

function Audience() {
  const { range } = usePeriod();
  const query = useAdminData(['audience', range], () =>
    unwrap(api.GET('/api/v1/admin/analytics/audience', { params: { query: range } })),
  );
  return (
    <Data query={query}>
      {(data) => (
        <>
          <Compared period={data.period} />
          <div className="adm-tiles">
            <Figure
              label="Активні за день"
              value={count(data.daily_active)}
              hint="DAU: активні користувачі останнього дня періоду."
            />
            <Figure
              label="Активні за тиждень"
              value={count(data.weekly_active)}
              hint="WAU: активні за останні 7 днів."
            />
            <Figure
              label="Активні за місяць"
              value={count(data.monthly_active)}
              hint="MAU: активні за останні 30 днів."
            />
            <Figure
              label="Повернулися"
              value={count(data.returning_users)}
              hint="Зареєстровані до початку періоду й активні в ньому."
            />
          </div>
          <Panel
            title="Утримання"
            hint="Частка зареєстрованих у періоді, які зайшли хоча б раз упродовж N днів після дня реєстрації. Рахуються лише ті, для кого N днів уже минуло."
          >
            <Table
              label="Утримання"
              rows={data.retention}
              rowKey={(row) => String(row.days)}
              empty="Замало часу, щоб порахувати утримання."
              columns={[
                { head: 'Через', cell: (row) => `${String(row.days)} днів` },
                { head: 'Могли повернутися', numeric: true, cell: (row) => count(row.eligible) },
                { head: 'Повернулися', numeric: true, cell: (row) => count(row.returned) },
                {
                  head: 'Частка',
                  numeric: true,
                  cell: (row) =>
                    percent(
                      row.eligible ? Math.round((row.returned / row.eligible) * 1000) / 10 : null,
                    ),
                },
              ]}
            />
          </Panel>
          <Metrics metrics={data.metrics} bucket={data.period.bucket} />
        </>
      )}
    </Data>
  );
}

function Authors() {
  const me = useMe();
  const { range } = usePeriod();
  const { get, set, offset } = useFilters();
  const q = searchTerm(useSettled(get('q')));
  const sort = (get('sort') || 'publications') as NonNullable<AuthorsQuery['sort']>;
  const params: AuthorsQuery = { ...range, q, sort, limit: LIMIT, offset };
  const query = useAdminData(['authors', params], () =>
    unwrap(api.GET('/api/v1/admin/analytics/authors', { params: { query: params } })),
  );
  const userLinks = Boolean(me.data?.permissions.includes('user.view'));
  return (
    <>
      <div className="adm-filters">
        <SearchField
          label="Пошук автора"
          placeholder="Псевдонім автора"
          value={get('q')}
          onChange={(value) => {
            set({ q: value });
          }}
        />
        <Choice
          label="Сортувати за"
          value={sort}
          options={[
            ['publications', 'Кількістю творів'],
            ['new_works', 'Новими за період'],
            ['readers', 'Читачами'],
            ['views', 'Переглядами'],
            ['followers', 'Підписниками'],
            ['engagement', 'Залученням'],
          ]}
          onChange={(value) => {
            set({ sort: value });
          }}
        />
      </div>
      <Data query={query}>
        {(data) => (
          <>
            <div className="adm-tiles">
              <Figure label="Авторів усього" value={count(data.summary.authors)} />
              <Figure label="Нові за період" value={count(data.summary.new_authors)} />
              <Figure label="Публікували в періоді" value={count(data.summary.active_authors)} />
              <Figure
                label="Давно не публікували"
                value={count(data.summary.quiet_authors)}
                hint={`Немає нових творів понад ${String(data.quiet_days)} днів.`}
              />
              <Figure
                label="Мають роль автора без творів"
                value={count(data.summary.without_works)}
              />
              <Figure
                label="Творів на автора"
                value={count(
                  data.summary.authors
                    ? Math.round((data.summary.works / data.summary.authors) * 10) / 10
                    : null,
                )}
              />
            </div>
            <Panel title={METRIC_LABELS[data.growth.key]}>
              <Columns
                label={METRIC_LABELS[data.growth.key]}
                points={data.growth.series}
                bucket={data.period.bucket}
              />
            </Panel>
            <Panel
              title="Автори"
              hint={`Залучення показується від ${String(data.min_readers)} читачів. ${since(data.views_tracked_since)}`}
            >
              <AuthorRows rows={data.items} userLinks={userLinks} />
              <Pager
                total={data.total}
                offset={offset}
                limit={LIMIT}
                onMove={(next) => {
                  set({ offset: String(next) });
                }}
              />
            </Panel>
          </>
        )}
      </Data>
    </>
  );
}

function Works() {
  const { range } = usePeriod();
  const { get, set, offset } = useFilters();
  const sort = (get('sort') || 'views') as NonNullable<WorksQuery['sort']>;
  const format = get('format') as NonNullable<WorksQuery['format']> | '';
  const category = get('category');
  const params: WorksQuery = {
    ...range,
    sort,
    ...(format ? { format } : {}),
    ...(category ? { category_id: category } : {}),
    limit: LIMIT,
    offset,
  };
  const query = useAdminData(['analytics-works', params], () =>
    unwrap(api.GET('/api/v1/admin/analytics/works', { params: { query: params } })),
  );
  const categories = useCategories();
  return (
    <>
      <div className="adm-filters">
        <Choice
          label="Сортувати за"
          value={sort}
          options={[
            ['views', 'Переглядами'],
            ['readers', 'Читачами'],
            ['comments', 'Коментарями'],
            ['reactions', 'Реакціями'],
            ['engagement', 'Залученням'],
            ['newest', 'Датою публікації'],
          ]}
          onChange={(value) => {
            set({ sort: value });
          }}
        />
        <Choice
          label="Формат"
          value={format}
          options={[['', 'Усі'], ...Object.entries(FORMAT_LABELS)]}
          onChange={(value) => {
            set({ format: value });
          }}
        />
        <Choice
          label="Категорія"
          value={category}
          options={[['', 'Усі'], ...rubricOptions(categories)]}
          onChange={(value) => {
            set({ category: value });
          }}
        />
      </div>
      <Data query={query}>
        {(data) => (
          <>
            <Compared period={data.period} />
            <div className="adm-tiles">
              <StatTile metric={data.publications} />
              <Figure label="Опубліковано всього" value={count(data.totals.works_published)} />
              <Figure label="Чернетки" value={count(data.totals.works_draft)} />
              <Figure label="Приховані" value={count(data.totals.works_hidden)} />
            </div>
            <div className="adm-grid">
              <Panel title={METRIC_LABELS[data.publications.key]} wide>
                <Columns
                  label={METRIC_LABELS[data.publications.key]}
                  points={data.publications.series}
                  bucket={data.period.bucket}
                />
              </Panel>
              <Panel title="Жанри">
                <Bars label="Жанри" items={data.genres} />
              </Panel>
              <Panel title="Формати">
                <Bars
                  label="Формати"
                  items={data.formats.map((slice) => ({
                    label: FORMAT_LABELS[slice.label] ?? slice.label,
                    value: slice.value,
                  }))}
                />
              </Panel>
              <Panel
                title="Твори"
                wide
                hint={`Показники за період. Залучення показується від ${String(data.min_readers)} читачів. ${since(data.views_tracked_since)}`}
              >
                <WorkRows rows={data.items} />
                <Pager
                  total={data.total}
                  offset={offset}
                  limit={LIMIT}
                  onMove={(next) => {
                    set({ offset: String(next) });
                  }}
                />
              </Panel>
            </div>
          </>
        )}
      </Data>
    </>
  );
}

/** The public list of categories, for a filter. */
function useCategories(): Schemas['CategoryOut'][] {
  const query = useAdminData(['category-options'], () => unwrap(api.GET('/api/v1/categories')));
  return query.data ?? [];
}

function Readers() {
  const { range } = usePeriod();
  const query = useAdminData(['readers', range], () =>
    unwrap(api.GET('/api/v1/admin/analytics/readers', { params: { query: range } })),
  );
  return (
    <Data query={query}>
      {(data) => (
        <>
          <Compared period={data.period} />
          <p className="adm-note">{since(data.views_tracked_since)}</p>
          <div className="adm-tiles">
            <Figure label="Читачі з обліковим записом" value={count(data.summary.members)} />
            <Figure label="З них нові" value={count(data.summary.new_members)} />
            <Figure
              label="Повернулися читати"
              value={count(data.summary.returning)}
              hint="Читали щонайменше у два різні дні періоду."
            />
          </div>
          <Metrics metrics={data.metrics} bucket={data.period.bucket} />
          <div className="adm-grid">
            <Panel title="Хто читає">
              <Bars
                label="Перегляди за типом читача"
                items={[
                  { label: 'Перегляди користувачів', value: data.summary.member_views },
                  { label: 'Перегляди гостей', value: data.summary.guest_views },
                ]}
              />
            </Panel>
            <Panel title="Скільки творів читають">
              <Bars
                label="Читачі за кількістю прочитаних творів"
                items={[
                  { label: 'Один твір', value: data.summary.one_work },
                  { label: 'Від 2 до 4', value: data.summary.few_works },
                  { label: '5 і більше', value: data.summary.many_works },
                ]}
              />
            </Panel>
            <Panel title="Жанри за переглядами">
              <Bars label="Жанри за переглядами" items={data.genres} />
            </Panel>
            <Panel title="Найчитаніше" wide>
              <WorkRows rows={data.top_works} short />
            </Panel>
          </div>
        </>
      )}
    </Data>
  );
}

function Engagement() {
  const { range } = usePeriod();
  const query = useAdminData(['engagement', range], () =>
    unwrap(api.GET('/api/v1/admin/analytics/engagement', { params: { query: range } })),
  );
  return (
    <Data query={query}>
      {(data) => (
        <>
          <Compared period={data.period} />
          <p className="adm-note">
            Залучення твору = (коментарі + реакції + поширення від інших людей) ÷ унікальні читачі ×
            100. Активні за період: {count(data.active_users)}. {since(data.views_tracked_since)}
          </p>
          <Metrics metrics={data.metrics} bucket={data.period.bucket} />
          <div className="adm-grid">
            <Panel title="Участь" hint="Кількість різних людей за період.">
              <Bars
                label="Участь"
                items={[
                  { label: 'Читали', value: data.participation.readers },
                  { label: 'Читали й відгукувалися', value: data.participation.readers_interacted },
                  {
                    label: 'Читачі, які самі є авторами',
                    value: data.participation.readers_authors,
                  },
                  { label: 'Коментували', value: data.participation.commenters },
                  { label: 'Ставили реакції', value: data.participation.reactors },
                  { label: 'Публікували', value: data.participation.publishers },
                ]}
              />
            </Panel>
            <Panel title="Бали" hint="Рух за період. Залишок на рахунках показано станом на зараз.">
              <Bars
                label="Бали"
                items={[
                  { label: 'Нараховано за активність', value: data.economy.rewarded },
                  { label: 'Витрачено в магазині', value: data.economy.spent },
                  { label: 'Видано адміністрацією', value: data.economy.granted },
                  { label: 'Списано адміністрацією', value: data.economy.deducted },
                  { label: 'Залишок на рахунках', value: data.economy.balance },
                ]}
              />
            </Panel>
            <Panel
              title="Використання функцій"
              hint="Перегляди та вподобання історій і реакції на повідомлення датуються самою історією чи повідомленням."
            >
              <Table
                label="Використання функцій"
                rows={data.features}
                rowKey={(row) => row.key}
                columns={[
                  { head: 'Функція', cell: (row) => FEATURE_LABELS[row.key] ?? row.key },
                  { head: 'Дій', numeric: true, cell: (row) => count(row.actions) },
                  { head: 'Людей', numeric: true, cell: (row) => count(row.people) },
                ]}
              />
            </Panel>
            <Panel title="Найобговорюваніші твори" wide>
              <WorkRows rows={data.discussed_works} short />
            </Panel>
          </div>
        </>
      )}
    </Data>
  );
}

function Contests() {
  const query = useAdminData(['contests'], () =>
    unwrap(api.GET('/api/v1/admin/analytics/contests')),
  );
  return (
    <Data query={query}>
      {(data) => (
        <>
          <p className="adm-note">
            За весь час, незалежно від обраного періоду. Керування конкурсами —{' '}
            <Link className="adm-link" to="/contests">
              на сторінці конкурсів
            </Link>
            .
          </p>
          <div className="adm-tiles">
            <Figure label="Конкурсів" value={count(data.total)} />
            <Figure label="Тривають" value={count(data.active)} />
            <Figure label="Завершені" value={count(data.finished)} />
            <Figure label="З підтвердженими підсумками" value={count(data.confirmed)} />
            <Figure label="Чернетки" value={count(data.drafts)} />
            <Figure label="Скасовані" value={count(data.cancelled)} />
            <Figure label="Заявок" value={count(data.entries)} />
            <Figure label="Учасників" value={count(data.participants)} />
            <Figure label="Бюлетенів" value={count(data.ballots)} />
            <Figure label="Учасників на конкурс" value={count(data.average_participants)} />
          </div>
          <div className="adm-grid">
            <Panel title="Найчисельніші конкурси" wide>
              <Table
                label="Конкурси"
                rows={data.top}
                rowKey={(row) => row.slug}
                empty="Конкурсів із заявками ще немає."
                columns={[
                  {
                    head: 'Конкурс',
                    cell: (row) => <Link to={`/contests/${row.slug}`}>{row.title}</Link>,
                  },
                  { head: 'Учасники', numeric: true, cell: (row) => count(row.participants) },
                  { head: 'Заявки', numeric: true, cell: (row) => count(row.entries) },
                  { head: 'Бюлетені', numeric: true, cell: (row) => count(row.ballots) },
                ]}
              />
            </Panel>
            <Panel title="Вручені нагороди">
              {data.awards.length ? (
                <Bars
                  label="Нагороди за видами"
                  items={data.awards.map((slice) => ({
                    label: AWARD_LABELS[slice.label] ?? slice.label,
                    value: slice.value,
                  }))}
                />
              ) : (
                <Empty text="Нагород ще не вручали." />
              )}
            </Panel>
          </div>
        </>
      )}
    </Data>
  );
}
