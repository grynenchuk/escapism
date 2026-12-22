import { useAdminData } from '@/features/admin/api';
import { Bars, Columns, Figure, StatTile } from '@/features/admin/charts';
import { count, longDay, percent } from '@/features/admin/format';
import { usePeriod } from '@/features/admin/hooks';
import { DEVICE_LABELS, METRIC_LABELS, SECTION_LABELS } from '@/features/admin/labels';
import { Data, Panel } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Slice = components['schemas']['Slice'];

const named = (slices: Slice[], names: Record<string, string>) =>
  slices.map((slice) => ({ label: names[slice.label] ?? slice.label, value: slice.value }));

const share = (part: number, whole: number) =>
  percent(whole ? Math.round((part / whole) * 1000) / 10 : null);

export function Traffic() {
  const { range } = usePeriod();
  const query = useAdminData(['traffic', range], () =>
    unwrap(api.GET('/api/v1/admin/analytics/traffic', { params: { query: range } })),
  );
  return (
    <Data query={query}>
      {(data) => (
        <>
          <p className="adm-note">
            {data.visits_tracked_since
              ? `Відвідування вимірюються з ${longDay(data.visits_tracked_since)}: раніших даних немає.`
              : 'Відвідувань ще не зафіксовано.'}{' '}
            Візит — це одна людина за один день. Модератори, боти та браузери з проханням не
            відстежувати не враховуються.
          </p>
          <div className="adm-tiles">
            {data.metrics.map((metric) => (
              <StatTile key={metric.key} metric={metric} />
            ))}
            <Figure label="Відкритих розділів" value={count(data.page_views)} />
            <Figure label="Візити гостей" value={count(data.guest_visits)} />
            <Figure label="Візити з обліковим записом" value={count(data.member_visits)} />
          </div>
          <div className="adm-grid">
            {data.metrics.map((metric) => (
              <Panel key={metric.key} title={METRIC_LABELS[metric.key]} wide>
                <Columns
                  label={METRIC_LABELS[metric.key]}
                  points={metric.series}
                  bucket={data.period.bucket}
                />
              </Panel>
            ))}
            <Panel title="Розділи сайту">
              <Bars label="Розділи сайту" items={named(data.sections, SECTION_LABELS)} />
            </Panel>
            <Panel title="Звідки приходять">
              <Bars label="Джерела" items={named(data.sources, { '': 'Прямий захід' })} />
            </Panel>
            <Panel title="Пристрої">
              <Bars label="Пристрої" items={named(data.devices, DEVICE_LABELS)} />
            </Panel>
            <Panel title="Браузери">
              <Bars label="Браузери" items={named(data.browsers, { other: 'Інші' })} />
            </Panel>
            <Panel title="Години візитів" hint="За київським часом.">
              <Bars
                label="Години візитів"
                items={data.hours.map((value, hour) => ({
                  label: `${String(hour).padStart(2, '0')}:00`,
                  value,
                }))}
              />
            </Panel>
            <Panel
              title="Від гостя до учасника"
              hint="Перші два кроки — візити гостей, решта — облікові записи, створені в періоді. Гостя не пов’язано з обліковим записом, тому це не шлях тих самих людей."
            >
              <Bars
                label="Воронка"
                items={[
                  { label: 'Візити гостей', value: data.funnel.guest_visits },
                  { label: 'Відкрили реєстрацію', value: data.funnel.sign_up_visits },
                  { label: 'Зареєструвалися', value: data.funnel.registered },
                  { label: 'Прочитали твір', value: data.funnel.registered_read },
                  { label: 'Відгукнулися чи підписалися', value: data.funnel.registered_acted },
                ]}
              />
            </Panel>
            <Panel
              title="Дочитування"
              hint="Переглянутий до кінця (90% і більше) текст, який був на екрані щонайменше 10 секунд. Для книги достатньо одного розділу."
            >
              <div className="adm-tiles">
                <Figure label="Виміряні перегляди" value={count(data.reading.measured)} />
                <Figure
                  label="Дочитано"
                  value={share(data.reading.finished, data.reading.measured)}
                />
                <Figure label="Секунд на тексті" value={count(data.reading.average_seconds)} />
              </div>
            </Panel>
          </div>
        </>
      )}
    </Data>
  );
}
