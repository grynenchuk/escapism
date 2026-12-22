import { useAdminData } from '@/features/admin/api';
import { Figure } from '@/features/admin/charts';
import { count, longDay } from '@/features/admin/format';
import { usePeriod } from '@/features/admin/hooks';
import { SEARCH_LABELS, SECTION_LABELS, SPEED_LABELS } from '@/features/admin/labels';
import { Data, Panel, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];

// Web vitals: up to the first number is good, past the second is poor.
const LIMITS: Record<string, [number, number]> = {
  lcp: [2500, 4000],
  inp: [200, 500],
  cls: [100, 250],
  ttfb: [800, 1800],
};

function measured(metric: string, value: number): string {
  if (metric === 'cls') return (value / 1000).toFixed(2);
  return value < 1000 ? `${String(value)} мс` : `${(value / 1000).toFixed(1)} с`;
}

function verdict(metric: string, value: number): string {
  const [good, poor] = LIMITS[metric] ?? [0, 0];
  return value <= good ? 'Добре' : value <= poor ? 'Варто покращити' : 'Погано';
}

function Searches({ label, rows }: { label: string; rows: Schemas['SearchRow'][] }) {
  return (
    <Table
      label={label}
      rows={rows}
      rowKey={(row) => `${row.scope}:${row.query}`}
      empty="Таких запитів не було."
      columns={[
        { head: 'Запит', cell: (row) => row.query },
        { head: 'Де', cell: (row) => SEARCH_LABELS[row.scope] ?? row.scope },
        { head: 'Разів', numeric: true, cell: (row) => count(row.times) },
        { head: 'Без результатів', numeric: true, cell: (row) => count(row.empty) },
      ]}
    />
  );
}

export function Health() {
  const { range } = usePeriod();
  const query = useAdminData(['health', range], () =>
    unwrap(api.GET('/api/v1/admin/analytics/health', { params: { query: range } })),
  );
  return (
    <Data query={query}>
      {(data) => (
        <>
          <p className="adm-note">
            Зберігається {String(data.keep_days)} днів. Без облікових записів та адрес.
          </p>
          <div className="adm-tiles">
            <Figure label="Помилок у браузерах" value={count(data.error_count)} />
            {data.speed.map((row) => (
              <Figure
                key={row.metric}
                label={SPEED_LABELS[row.metric] ?? row.metric}
                value={measured(row.metric, row.p75)}
                hint={`${verdict(row.metric, row.p75)}. У трьох чвертях із ${String(row.samples)} вимірів не гірше.`}
              />
            ))}
          </div>
          <div className="adm-grid">
            <Panel title="Помилки в браузерах" wide>
              <Table
                label="Помилки в браузерах"
                rows={data.errors}
                rowKey={(row) => `${row.message}|${row.source}|${row.section}|${row.browser}`}
                empty="Помилок не зафіксовано."
                columns={[
                  {
                    head: 'Помилка',
                    cell: (row) => (
                      <>
                        {row.message}
                        <span className="adm-sub">{row.source}</span>
                      </>
                    ),
                  },
                  {
                    head: 'Де',
                    cell: (row) => `${SECTION_LABELS[row.section] ?? row.section} · ${row.browser}`,
                  },
                  { head: 'Разів', numeric: true, cell: (row) => count(row.times) },
                  { head: 'Востаннє', numeric: true, cell: (row) => longDay(row.last_day) },
                ]}
              />
            </Panel>
            <Panel
              title="Швидкість за розділами"
              hint="Розділ, з якого почалося завантаження сайту."
              wide
            >
              <Table
                label="Швидкість за розділами"
                rows={data.speed_by_section}
                rowKey={(row) => `${row.section ?? ''}:${row.metric}`}
                empty="Вимірів ще немає."
                columns={[
                  {
                    head: 'Розділ',
                    cell: (row) => SECTION_LABELS[row.section ?? ''] ?? row.section,
                  },
                  { head: 'Показник', cell: (row) => SPEED_LABELS[row.metric] ?? row.metric },
                  { head: 'Значення', numeric: true, cell: (row) => measured(row.metric, row.p75) },
                  { head: 'Оцінка', cell: (row) => verdict(row.metric, row.p75) },
                  { head: 'Вимірів', numeric: true, cell: (row) => count(row.samples) },
                ]}
              />
            </Panel>
            <Panel
              title="Час відповіді API"
              hint={`Зверху те, на що пішло найбільше часу. Повільний запит — від ${String(data.slow_ms)} мс.`}
              wide
            >
              <Table
                label="Час відповіді API"
                rows={data.api}
                rowKey={(row) => row.route}
                empty="Запитів ще не пораховано."
                columns={[
                  { head: 'Запит', cell: (row) => row.route },
                  { head: 'Разів', numeric: true, cell: (row) => count(row.calls) },
                  { head: 'Середнє, мс', numeric: true, cell: (row) => count(row.average_ms) },
                  { head: 'Повільних', numeric: true, cell: (row) => count(row.slow) },
                  { head: 'Збоїв', numeric: true, cell: (row) => count(row.failed) },
                ]}
              />
            </Panel>
            <Panel title="Що шукають">
              <Searches label="Що шукають" rows={data.searches} />
            </Panel>
            <Panel
              title="Шукали й не знайшли"
              hint="Нічого не знайшлося у відкритому списку, наприклад серед майбутніх подій."
            >
              <Searches label="Шукали й не знайшли" rows={data.missed_searches} />
            </Panel>
          </div>
        </>
      )}
    </Data>
  );
}
