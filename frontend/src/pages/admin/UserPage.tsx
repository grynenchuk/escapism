import {
  ExternalLink,
  MessageSquareText,
  NotebookText,
  PenLine,
  ShieldBan,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Figure } from '@/features/admin/charts';
import { count, date, longDay, moment } from '@/features/admin/format';
import {
  AWARD_LABELS,
  STATE_LABELS,
  STATE_TONES,
  USER_STATUS_LABELS,
  USER_STATUS_TONES,
} from '@/features/admin/labels';
import { AuditRows } from '@/features/admin/tables';
import {
  ActionRow,
  CardHead,
  Confirm,
  Data,
  Empty,
  Panel,
  Status,
  Table,
} from '@/features/admin/ui';
import { ROLE_NAMES } from '@/features/auth/roles';
import { useMe } from '@/features/auth/session';
import { WithReason } from '@/features/honours/AdminParts';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button, ButtonLink } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { Violations } from './Violations';

type Summary = components['schemas']['UserSummary'];
type Activity = components['schemas']['UserActivity'];
type Role = components['schemas']['Role'];

export function UserPage() {
  const { user_id = '' } = useParams();
  const path = { params: { path: { user_id } } };
  const user = useAdminData(['user', user_id], () =>
    unwrap(api.GET('/api/v1/admin/users/{user_id}', path)),
  );
  const activity = useAdminData(['user-activity', user_id], () =>
    unwrap(api.GET('/api/v1/admin/users/{user_id}/activity', path)),
  );

  return (
    <Data query={user}>
      {(found) => (
        <>
          <CardHead
            back={{ to: '/admin/users', label: 'Усі користувачі' }}
            title={found.alias}
            avatar={<Avatar name={found.alias} appearance={found.appearance} size="lg" />}
            status={
              <Status tone={USER_STATUS_TONES[found.status]}>
                {USER_STATUS_LABELS[found.status]}
              </Status>
            }
          >
            <span>{found.roles.map((role) => ROLE_NAMES[role]).join(', ')}</span>
          </CardHead>
          <Account user={found} life={activity.data} />
          <ViolationsOf userId={found.id} />
          <Data query={activity}>{(data) => <Life user={found} data={data} />}</Data>
          <PremiumChronicle userId={found.id} />
        </>
      )}
    </Data>
  );
}

/** Every purchase of Premium this person made, with the breaks between. */
function PremiumChronicle({ userId }: { userId: string }) {
  const me = useMe();
  const allowed = Boolean(me.data?.permissions.includes('economy.manage'));
  const chronicle = useAdminData(
    ['premium-user', userId],
    () =>
      unwrap(
        api.GET('/api/v1/admin/premium/users/{user_id}', {
          params: { path: { user_id: userId } },
        }),
      ),
    allowed,
  );
  if (!allowed) return null;
  return (
    <Panel title="Літопис преміуму">
      <Data query={chronicle}>
        {(found) => (
          <>
            {found.periods.length ? (
              <p className="adm-note">
                {found.active ? `Діє до ${date(found.until)}.` : 'Зараз преміуму немає.'}
              </p>
            ) : null}
            <Table
              label="Літопис преміуму"
              rows={found.periods}
              rowKey={(period) => period.bought_at}
              empty="Преміум ще не купували."
              columns={[
                { head: 'Куплено', cell: (period) => date(period.bought_at) },
                { head: 'Тариф', numeric: true, cell: (period) => `${count(period.days)} днів` },
                { head: 'Іскорок', numeric: true, cell: (period) => count(period.price) },
                { head: 'З', numeric: true, cell: (period) => date(period.starts_at) },
                { head: 'До', numeric: true, cell: (period) => date(period.ends_at) },
                {
                  head: 'Перерва перед цим',
                  numeric: true,
                  cell: (period) => (period.gap_days ? `${count(period.gap_days)} днів` : '—'),
                },
              ]}
            />
          </>
        )}
      </Data>
    </Panel>
  );
}

function ViolationsOf({ userId }: { userId: string }) {
  const me = useMe().data;
  const may = me?.permissions.includes('comment.moderate') && me.id !== userId;
  return may ? <Violations userId={userId} /> : null;
}

/** Everything that can be done with this account, each with what will happen. */
function Account({ user, life }: { user: Summary; life: Activity | undefined }) {
  const me = useMe();
  const can = (permission: string) =>
    Boolean(me.data?.permissions.some((own) => own === permission));
  const self = me.data?.id === user.id;
  const path = { params: { path: { user_id: user.id } } };
  const suspend = useAdminChange((reason: string) =>
    unwrap(api.PUT('/api/v1/admin/users/{user_id}/suspension', { ...path, body: { reason } })),
  );
  const restore = useAdminChange(() =>
    unwrap(api.DELETE('/api/v1/admin/users/{user_id}/suspension', path)),
  );
  const restrict = useAdminChange((reason: string) =>
    unwrap(
      api.PUT('/api/v1/admin/users/{user_id}/publishing-restriction', {
        ...path,
        body: { reason },
      }),
    ),
  );
  const allow = useAdminChange(() =>
    unwrap(api.DELETE('/api/v1/admin/users/{user_id}/publishing-restriction', path)),
  );
  const failed = restore.error ?? allow.error;
  const manages = can('user.suspend') && !self;

  return (
    <>
      {self ? <Notice title="Це твій обліковий запис: змінювати його тут не можна." /> : null}
      <Panel title="Що можна зробити">
        <ul className="adm-action-list">
          {user.status !== 'deactivated' && (manages || user.status === 'suspended') ? (
            <ActionRow
              icon={ShieldBan}
              title="Доступ до сайту"
              text={
                user.status === 'suspended'
                  ? `Заблоковано${user.status_reason ? `: ${user.status_reason}` : ''}.`
                  : 'Людина входить і користується сайтом. Блокування закриє їй вхід.'
              }
            >
              {!manages ? null : user.status === 'suspended' ? (
                <Confirm
                  label="Розблокувати"
                  question="Людина знову зможе користуватися сайтом."
                  busy={restore.isPending}
                  onConfirm={() => {
                    restore.mutate();
                  }}
                />
              ) : (
                <WithReason
                  label="Заблокувати"
                  look="secondary"
                  className="adm-danger"
                  name={user.alias}
                  busy={suspend.isPending}
                  error={suspend.error}
                  onConfirm={(reason) => {
                    suspend.mutate(reason);
                  }}
                />
              )}
            </ActionRow>
          ) : null}
          {life ? (
            <ActionRow
              icon={PenLine}
              title="Право публікувати"
              text={
                life.publishing_restricted
                  ? `Обмежене: ${life.publishing_restriction_reason ?? 'без пояснення'}`
                  : 'Публікує без обмежень.'
              }
            >
              {!manages ? null : life.publishing_restricted ? (
                <Confirm
                  label="Повернути право"
                  question="Автор знову зможе публікувати."
                  busy={allow.isPending}
                  onConfirm={() => {
                    allow.mutate();
                  }}
                />
              ) : (
                <WithReason
                  label="Обмежити публікацію"
                  look="secondary"
                  className="adm-danger"
                  name={user.alias}
                  busy={restrict.isPending}
                  error={restrict.error}
                  onConfirm={(reason) => {
                    restrict.mutate(reason);
                  }}
                />
              )}
            </ActionRow>
          ) : null}
          {can('comment.moderate') ? (
            <ActionRow
              icon={MessageSquareText}
              title="Дописи й коментарі"
              text="Прочитати все, що людина писала публічно, і приховати зайве."
            >
              <ButtonLink look="secondary" to={`/admin/comments?user=${user.id}`}>
                Переглянути дописи
              </ButtonLink>
            </ActionRow>
          ) : null}
          {can('work.edit_any') ? (
            <ActionRow
              icon={NotebookText}
              title="Твори"
              text="Усі твори автора разом із чернетками та прихованими."
            >
              <ButtonLink look="secondary" to={`/admin/works?author=${user.id}`}>
                Переглянути твори
              </ButtonLink>
            </ActionRow>
          ) : null}
          {can('economy.manage') ? (
            <ActionRow
              icon={Wallet}
              title="Іскорки й подарунки"
              text="Нарахувати, списати чи подарувати предмет: вкладка «Користувачі» в «Економіці»."
            >
              <ButtonLink look="secondary" to="/economy">
                До економіки
              </ButtonLink>
            </ActionRow>
          ) : null}
          <ActionRow icon={ExternalLink} title="Сторінка на сайті" text={`/authors/${user.slug}`}>
            <ButtonLink look="secondary" to={`/authors/${user.slug}`}>
              Відкрити сторінку
            </ButtonLink>
          </ActionRow>
        </ul>
        {failed ? <Notice tone="error" title={failed.message} /> : null}
      </Panel>
      {!self && can('role.assign') ? (
        <Panel
          title="Ролі"
          hint="Познач потрібні й натисни «Зберегти ролі». Роль читача є в кожного."
        >
          <Roles user={user} admins={can('role.assign_admin')} key={user.roles.join()} />
        </Panel>
      ) : null}
      <Panel title="Обліковий запис">
        <dl className="adm-facts">
          <div>
            <dt>Пошта</dt>
            <dd>
              {user.email}
              {user.email_verified ? ' (підтверджена)' : ' (не підтверджена)'}
            </dd>
          </div>
          <div>
            <dt>Реєстрація</dt>
            <dd>{moment(user.created_at)}</dd>
          </div>
          <div>
            <dt>Остання активність</dt>
            <dd>{moment(user.last_seen_at)}</dd>
          </div>
          {user.status_reason ? (
            <div>
              <dt>Причина статусу</dt>
              <dd>{user.status_reason}</dd>
            </div>
          ) : null}
        </dl>
      </Panel>
    </>
  );
}

/** What each role adds, as the API grants it. */
const ROLE_NOTES: Record<Role, string> = {
  reader: 'Читає й обговорює',
  author: 'Пише та публікує власні твори',
  moderator: 'Приховує коментарі, бачить користувачів',
  editor: 'Керує творами й категоріями',
  administrator: 'Усе вище, а також люди, відзнаки, економіка й аналітика',
  super_administrator: 'Повний доступ, зокрема призначає адміністраторів',
};

function Roles({ user, admins }: { user: Summary; admins: boolean }) {
  const [chosen, setChosen] = useState<Role[]>(user.roles);
  const save = useAdminChange((roles: Role[]) =>
    unwrap(
      api.PUT('/api/v1/admin/users/{user_id}/roles', {
        params: { path: { user_id: user.id } },
        body: { roles },
      }),
    ),
  );
  const changed = [...chosen].sort().join() !== [...user.roles].sort().join();
  return (
    <form
      className="adm-stack"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(chosen);
      }}
    >
      <fieldset className="adm-roles">
        <legend className="sr-only">Ролі</legend>
        {(Object.entries(ROLE_NAMES) as [Role, string][])
          .filter(([role]) => role !== 'reader')
          .map(([role, name]) => (
            <label key={role}>
              <input
                type="checkbox"
                checked={chosen.includes(role)}
                disabled={!admins && (role === 'administrator' || role === 'super_administrator')}
                onChange={(event) => {
                  setChosen(
                    event.target.checked
                      ? [...chosen, role]
                      : chosen.filter((other) => other !== role),
                  );
                }}
              />
              <span>
                {name}
                <small>{ROLE_NOTES[role]}</small>
              </span>
            </label>
          ))}
      </fieldset>
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
      {changed ? (
        <Button type="submit" className="justify-self-start" busy={save.isPending}>
          Зберегти ролі
        </Button>
      ) : null}
    </form>
  );
}

function Life({ user, data }: { user: Summary; data: Activity }) {
  const me = useMe();
  const can = (permission: string) =>
    Boolean(me.data?.permissions.some((own) => own === permission));

  return (
    <>
      <div className="adm-tiles">
        <Figure label="Опубліковано" value={count(data.works.published)} />
        <Figure label="Чернетки" value={count(data.works.drafts)} />
        <Figure label="Приховані твори" value={count(data.works.hidden)} />
        <Figure label="Дописи й коментарі" value={count(data.posts)} />
        <Figure label="Поставлені реакції" value={count(data.reactions_given)} />
        <Figure label="Підписники" value={count(data.followers)} />
        <Figure label="Підписки" value={count(data.following)} />
        <Figure label="Активних днів із 30" value={count(data.active_days_30)} />
      </div>
      <div className="adm-grid">
        <Panel title="Профіль">
          <p className="adm-note">{data.is_public ? 'Відкритий' : 'Прихований'} профіль.</p>
          {data.bio ? <p className="adm-quote">{data.bio}</p> : <Empty text="Опису немає." />}
        </Panel>
        <Panel
          title="Твори"
          wide
          actions={
            can('work.edit_any') ? (
              <Link className="adm-link" to={`/admin/works?author=${user.id}`}>
                Усі твори автора
              </Link>
            ) : null
          }
        >
          <Table
            label="Останні твори"
            rows={data.recent_works}
            rowKey={(work) => work.id}
            empty="Творів ще немає."
            columns={[
              {
                head: 'Назва',
                cell: (work) =>
                  can('work.edit_any') ? (
                    <Link to={`/admin/works/${work.id}`}>{work.title || 'Без назви'}</Link>
                  ) : (
                    work.title || 'Без назви'
                  ),
              },
              {
                head: 'Стан',
                cell: (work) => (
                  <Status tone={STATE_TONES[work.state]}>{STATE_LABELS[work.state]}</Status>
                ),
              },
              { head: 'Перегляди', numeric: true, cell: (work) => count(work.view_count) },
              {
                head: 'Створено',
                numeric: true,
                cell: (work) => longDay(work.created_at.slice(0, 10)),
              },
            ]}
          />
        </Panel>
        <Panel title="Конкурси">
          {data.contests.length ? (
            <ul className="adm-stack">
              {data.contests.map((contest) => (
                <li key={contest.slug}>
                  <Link className="adm-link" to={`/contests/${contest.slug}`}>
                    {contest.title}
                  </Link>
                  <span className="adm-sub">Заявок: {count(contest.entries)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text="Участі в конкурсах немає." />
          )}
        </Panel>
        <Panel title="Нагороди й титули">
          {data.awards.length || data.titles.length ? (
            <ul className="adm-stack">
              {data.awards.map((award) => (
                <li key={award.id}>
                  {award.title}
                  <span className="adm-sub">{AWARD_LABELS[award.kind] ?? award.kind}</span>
                </li>
              ))}
              {data.titles.map((title) => (
                <li key={title.id}>
                  {title.name}
                  <span className="adm-sub">Титул</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text="Ще нічого не отримано." />
          )}
        </Panel>
        {data.history ? (
          <Panel title="Дії адміністрації щодо облікового запису" wide>
            <AuditRows rows={data.history} />
          </Panel>
        ) : null}
        {data.actions?.length ? (
          <Panel title="Дії цієї людини в журналі" wide>
            <AuditRows rows={data.actions} />
          </Panel>
        ) : null}
      </div>
    </>
  );
}
