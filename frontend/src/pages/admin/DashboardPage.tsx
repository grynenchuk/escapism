import { Link } from 'react-router';

import { useAdminData } from '@/features/admin/api';
import { Bars, Columns, Figure, StatTile } from '@/features/admin/charts';
import { count, longDay, moment } from '@/features/admin/format';
import { usePeriod } from '@/features/admin/hooks';
import { FORMAT_LABELS, METRIC_LABELS } from '@/features/admin/labels';
import { AuditRows, AuthorRows, WorkRows } from '@/features/admin/tables';
import { Data, Empty, Panel, PeriodPicker } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Dashboard = components['schemas']['Dashboard'];
type Metric = components['schemas']['Metric'];

const WEEKDAYS = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', 'Пʼятниця', 'Субота', 'Неділя'];

/** The section each headline number leads to. */
const DRILL: Partial<Record<Metric['key'], string>> = {
  registrations: '/admin/analytics?tab=audience',
  active_users: '/admin/analytics?tab=audience',
  publications: '/admin/analytics?tab=works',
  views: '/admin/analytics?tab=readers',
  readers: '/admin/analytics?tab=readers',
  comments: '/admin/analytics?tab=engagement',
  reactions: '/admin/analytics?tab=engagement',
  new_authors: '/admin/analytics?tab=authors',
};

const CHARTS: Metric['key'][] = ['registrations', 'publications', 'views', 'active_users'];

export function DashboardPage() {
  const me = useMe();
  const { range, params } = usePeriod();
  const can = (permission: string) =>
    Boolean(me.data?.permissions.some((own) => own === permission));
  const dashboard = useAdminData(['dashboard', range], () =>
    unwrap(api.GET('/api/v1/admin/dashboard', { params: { query: range } })),
  );
  const recent = useAdminData(
    ['audit', 'recent'],
    () => unwrap(api.GET('/api/v1/admin/audit', { params: { query: { limit: 8 } } })),
    can('audit.view'),
  );
  // The chosen period travels with the drill-down links.
  const keep = new URLSearchParams(
    [...params].filter(([name]) => ['period', 'from', 'to'].includes(name)),
  ).toString();
  const drill = (key: Metric['key']) => {
    const to = DRILL[key];
    return to && keep ? `${to}&${keep}` : to;
  };

  return (
    <>
      <PeriodPicker />
      <Data query={dashboard}>
        {(data) => (
          <>
            <p className="adm-note">
              {longDay(data.period.start)} – {longDay(data.period.end)}, порівняно з{' '}
              {longDay(data.period.previous_start)} – {longDay(data.period.previous_end)}.
            </p>
            <div className="adm-tiles">
              {data.metrics.map((metric) => {
                const to = drill(metric.key);
                return <StatTile key={metric.key} metric={metric} {...(to ? { to } : {})} />;
              })}
            </div>
            <Totals data={data} can={can} />
            <div className="adm-grid">
              {CHARTS.map((key) => {
                const metric = data.metrics.find((entry) => entry.key === key);
                return metric ? (
                  <Panel key={key} title={METRIC_LABELS[key]}>
                    <Columns
                      label={METRIC_LABELS[key]}
                      points={metric.series}
                      bucket={data.period.bucket}
                    />
                  </Panel>
                ) : null;
              })}
              <Panel
                title="Автори та читачі"
                hint="Усього облікових записів і тих, хто публікував."
              >
                <Bars
                  label="Автори та читачі"
                  items={[
                    { label: 'Автори (мають опублікований твір)', value: data.totals.authors },
                    {
                      label: 'Читачі без публікацій',
                      value: Math.max(0, data.totals.users - data.totals.authors),
                    },
                  ]}
                />
              </Panel>
              <Panel title="Активність за днями тижня" hint="Людино-дні активності за період.">
                {data.weekdays ? (
                  <Bars
                    label="Активність за днями тижня"
                    items={data.weekdays.map((value, at) => ({
                      label: WEEKDAYS[at] ?? '',
                      value,
                    }))}
                    empty="За цей період активності не зафіксовано."
                  />
                ) : (
                  <Empty text="Активність ще не вимірювалася за цей період." />
                )}
              </Panel>
              <Panel title="Жанри опублікованих творів">
                <Bars label="Жанри" items={data.genres} />
              </Panel>
              <Panel title="Формати та стани творів">
                <Bars
                  label="Формати"
                  items={data.formats.map((slice) => ({
                    label: FORMAT_LABELS[slice.label] ?? slice.label,
                    value: slice.value,
                  }))}
                />
                <Bars
                  label="Стани"
                  items={[
                    { label: 'Опубліковано', value: data.totals.works_published },
                    { label: 'Чернетки', value: data.totals.works_draft },
                    { label: 'Приховано', value: data.totals.works_hidden },
                  ]}
                />
              </Panel>
              <Panel title="Найчитаніші твори за період" wide>
                <WorkRows rows={data.top_works} short />
              </Panel>
              <Panel title="Найактивніші автори за період" wide>
                <AuthorRows rows={data.top_authors} short userLinks={can('user.view')} />
              </Panel>
              <Panel title="Нові реєстрації">
                {data.latest_users.length ? (
                  <ul className="adm-stack">
                    {data.latest_users.map((user) => (
                      <li key={user.id}>
                        {can('user.view') ? (
                          <Link className="adm-link" to={`/admin/users/${user.id}`}>
                            {user.alias}
                          </Link>
                        ) : (
                          user.alias
                        )}
                        <span className="adm-sub">{moment(user.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty text="Реєстрацій ще немає." />
                )}
              </Panel>
              <Panel title="Нові публікації">
                {data.latest_works.length ? (
                  <ul className="adm-stack">
                    {data.latest_works.map((work) => (
                      <li key={work.id}>
                        <Link className="adm-link" to={`/admin/works/${work.id}`}>
                          {work.title}
                        </Link>
                        <span className="adm-sub">
                          {work.author} · {moment(work.published_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty text="Публікацій ще немає." />
                )}
              </Panel>
              {can('audit.view') ? (
                <Panel
                  title="Останні дії адміністрації"
                  wide
                  actions={
                    <Link className="adm-link" to="/admin/audit">
                      Увесь журнал
                    </Link>
                  }
                >
                  <Data query={recent}>{(page) => <AuditRows rows={page.items} short />}</Data>
                </Panel>
              ) : null}
            </div>
          </>
        )}
      </Data>
    </>
  );
}

/** What stands now, regardless of the period, including what may need a look. */
function Totals({ data, can }: { data: Dashboard; can: (permission: string) => boolean }) {
  const { totals } = data;
  const link = (permission: string, to: string) => (can(permission) ? { to } : {});
  return (
    <div className="adm-tiles">
      <Figure
        label="Користувачі"
        value={count(totals.users)}
        {...link('user.view', '/admin/users')}
      />
      <Figure
        label="Опубліковані твори"
        value={count(totals.works_published)}
        {...link('work.edit_any', '/admin/works?state=published')}
      />
      <Figure
        label="Приховані твори"
        value={count(totals.works_hidden)}
        {...link('work.edit_any', '/admin/works?state=hidden')}
      />
      <Figure
        label="Приховані дописи"
        value={count(totals.posts_hidden)}
        {...link('comment.moderate', '/admin/comments?hidden=true')}
      />
      <Figure label="Обмежені в публікації" value={count(totals.publishing_restricted)} />
      <Figure label="Активні конкурси" value={count(totals.active_contests)} to="/contests" />
      <Figure
        label="Збої фонових завдань"
        value={count(data.failed_jobs)}
        {...link('jobs.manage', '/admin/system')}
      />
    </div>
  );
}
