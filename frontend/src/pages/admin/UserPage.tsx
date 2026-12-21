import { useState } from 'react';
import { Link, useParams } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Figure } from '@/features/admin/charts';
import { count, longDay, moment } from '@/features/admin/format';
import { AWARD_LABELS, STATE_LABELS, USER_STATUS_LABELS } from '@/features/admin/labels';
import { AuditRows } from '@/features/admin/tables';
import { Confirm, Data, Empty, Panel, Table } from '@/features/admin/ui';
import { ROLE_NAMES } from '@/features/auth/roles';
import { useMe } from '@/features/auth/session';
import { WithReason } from '@/features/honours/AdminParts';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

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
    <>
      <p>
        <Link className="adm-link" to="/admin/users">
          ← Усі користувачі
        </Link>
      </p>
      <Data query={user}>
        {(found) => (
          <>
            <Account user={found} />
            <Data query={activity}>{(data) => <Life user={found} data={data} />}</Data>
          </>
        )}
      </Data>
    </>
  );
}

function Account({ user }: { user: Summary }) {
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
  const failed = restore.error;

  return (
    <Panel title={user.alias}>
      <dl className="adm-facts">
        <div>
          <dt>Пошта</dt>
          <dd>
            {user.email}
            {user.email_verified ? ' (підтверджена)' : ' (не підтверджена)'}
          </dd>
        </div>
        <div>
          <dt>Статус</dt>
          <dd>
            {USER_STATUS_LABELS[user.status]}
            {user.status_reason ? `: ${user.status_reason}` : ''}
          </dd>
        </div>
        <div>
          <dt>Ролі</dt>
          <dd>{user.roles.map((role) => ROLE_NAMES[role]).join(', ')}</dd>
        </div>
        <div>
          <dt>Реєстрація</dt>
          <dd>{moment(user.created_at)}</dd>
        </div>
        <div>
          <dt>Остання активність</dt>
          <dd>{moment(user.last_seen_at)}</dd>
        </div>
        <div>
          <dt>Публічна сторінка</dt>
          <dd>
            <Link className="adm-link" to={`/authors/${user.slug}`}>
              /authors/{user.slug}
            </Link>
          </dd>
        </div>
      </dl>
      {self ? (
        <p className="adm-note">Це твій обліковий запис: змінювати його тут не можна.</p>
      ) : (
        <>
          {can('role.assign') ? (
            <Roles user={user} admins={can('role.assign_admin')} key={user.roles.join()} />
          ) : null}
          {can('user.suspend') && user.status !== 'deactivated' ? (
            <div className="adm-actions">
              {user.status === 'suspended' ? (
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
                  name={user.alias}
                  busy={suspend.isPending}
                  error={suspend.error}
                  onConfirm={(reason) => {
                    suspend.mutate(reason);
                  }}
                />
              )}
            </div>
          ) : null}
          {failed ? <Notice tone="error" title={failed.message} /> : null}
        </>
      )}
    </Panel>
  );
}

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
      <fieldset className="adm-actions gap-x-5">
        <legend className="mb-1.5 font-medium">Ролі (роль читача є в кожного)</legend>
        {(Object.entries(ROLE_NAMES) as [Role, string][])
          .filter(([role]) => role !== 'reader')
          .map(([role, name]) => (
            <label key={role} className="flex min-h-11 items-center gap-2">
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
              {name}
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
  const path = { params: { path: { user_id: user.id } } };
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
  const mayRestrict = can('user.suspend') && me.data?.id !== user.id;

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
        <Panel title="Право публікувати">
          <p>
            {data.publishing_restricted
              ? `Обмежене: ${data.publishing_restriction_reason ?? 'без пояснення'}`
              : 'Публікує без обмежень.'}
          </p>
          {mayRestrict ? (
            <div className="adm-actions">
              {data.publishing_restricted ? (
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
                  name={user.alias}
                  busy={restrict.isPending}
                  error={restrict.error}
                  onConfirm={(reason) => {
                    restrict.mutate(reason);
                  }}
                />
              )}
              {allow.error ? <Notice tone="error" title={allow.error.message} /> : null}
            </div>
          ) : null}
        </Panel>
        <Panel title="Профіль">
          <p className="adm-note">{data.is_public ? 'Відкритий' : 'Прихований'} профіль.</p>
          {data.bio ? <p className="adm-quote">{data.bio}</p> : <Empty text="Опису немає." />}
          {can('comment.moderate') ? (
            <Link className="adm-link" to={`/admin/comments?user=${user.id}`}>
              Дописи й коментарі цієї людини
            </Link>
          ) : null}
          {can('economy.manage') ? (
            <Link className="adm-link" to="/economy">
              Гаманець і перекази — в «Економіці»
            </Link>
          ) : null}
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
              { head: 'Стан', cell: (work) => STATE_LABELS[work.state] },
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
