import { Link } from 'react-router';

import { useAdminData } from '@/features/admin/api';
import { count, longDay, moment } from '@/features/admin/format';
import { useFilters, useSettled } from '@/features/admin/hooks';
import { USER_STATUS_LABELS, USER_STATUS_TONES } from '@/features/admin/labels';
import { Chips, Choice, Data, Filters, Pager, Status, Table } from '@/features/admin/ui';
import { ROLE_NAMES } from '@/features/auth/roles';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { SearchField } from '@/shared/components/SearchField';
import { TextField } from '@/shared/components/TextField';
import { plural } from '@/shared/lib/plural';
import { searchTerm } from '@/shared/lib/search';

type User = components['schemas']['UserListItem'];
type UsersQuery = NonNullable<operations['users_api_v1_admin_users_get']['parameters']['query']>;

const LIMIT = 30;
// How long after registering a person is marked as new.
const NEW_DAYS = 7;
const DAY_MS = 86_400_000;

/** Whole calendar days since the day of registration: 0 is today. */
function daysSince(created: string): number {
  const day = (value: Date) => Date.parse(value.toLocaleDateString('sv-SE'));
  return Math.round((day(new Date()) - day(new Date(created))) / DAY_MS);
}

/** The first day of those still marked as new, as the filter by registration takes it. */
function newSince(): string {
  return new Date(Date.now() - (NEW_DAYS - 1) * DAY_MS).toLocaleDateString('sv-SE');
}

function ago(days: number): string {
  if (days <= 0) return 'сьогодні';
  if (days === 1) return 'вчора';
  return `${String(days)} ${plural(days, 'день', 'дні', 'днів')} тому`;
}

export function UsersPage() {
  const { get, set, offset } = useFilters();
  const q = searchTerm(useSettled(get('q')));
  const role = get('role') as keyof typeof ROLE_NAMES | '';
  const status = get('status') as components['schemas']['UserStatus'] | '';
  const sort = (get('sort') || 'newest') as NonNullable<UsersQuery['sort']>;
  const params: UsersQuery = {
    q,
    sort,
    limit: LIMIT,
    offset,
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
    ...(get('from') ? { created_from: get('from') } : {}),
    ...(get('to') ? { created_to: get('to') } : {}),
    ...(get('active') ? { active_days: Number(get('active')) } : {}),
    ...(get('works') ? { has_works: get('works') === 'yes' } : {}),
  };
  const users = useAdminData(['users', params], () =>
    unwrap(api.GET('/api/v1/admin/users', { params: { query: params } })),
  );
  const filter = (name: string) => (value: string) => {
    set({ [name]: value });
  };

  return (
    <div className="adm-stack">
      <Filters
        search={
          <SearchField
            label="Пошук користувача"
            placeholder="Псевдонім або пошта"
            value={get('q')}
            onChange={filter('q')}
          />
        }
        main={
          <>
            <Chips
              label="Коли зареєструвались"
              value={get('from') === newSince() && !get('to') ? 'new' : ''}
              options={[
                ['', 'За весь час'],
                ['new', `Нові за ${String(NEW_DAYS)} днів`],
              ]}
              onChange={(value) => {
                set({ from: value ? newSince() : '', to: '', sort: '' });
              }}
            />
            <Chips
              label="Статус"
              value={status}
              options={[
                ['', 'Усі'],
                ['active', 'Активні'],
                ['suspended', 'Заблоковані'],
                ['deactivated', 'Деактивовані'],
              ]}
              onChange={filter('status')}
            />
          </>
        }
        chosen={[role, get('works'), get('active'), get('from'), get('to'), get('sort')]}
        onReset={() => {
          set({ role: '', works: '', active: '', from: '', to: '', sort: '' });
        }}
        more={
          <>
            <Choice
              label="Роль"
              value={role}
              options={[['', 'Усі'], ...Object.entries(ROLE_NAMES)]}
              onChange={filter('role')}
            />
            <Choice
              label="Твори"
              value={get('works')}
              options={[
                ['', 'Неважливо'],
                ['yes', 'Мають опубліковані'],
                ['no', 'Без опублікованих'],
              ]}
              onChange={filter('works')}
            />
            <Choice
              label="Активність"
              value={get('active')}
              options={[
                ['', 'Будь-яка'],
                ['1', 'За добу'],
                ['7', 'За 7 днів'],
                ['30', 'За 30 днів'],
                ['90', 'За 90 днів'],
              ]}
              onChange={filter('active')}
            />
            <TextField
              label="Реєстрація з"
              type="date"
              value={get('from')}
              onChange={(event) => {
                set({ from: event.target.value });
              }}
            />
            <TextField
              label="Реєстрація по"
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
                ['active', 'За активністю'],
                ['alias', 'За псевдонімом'],
                ['works', 'За кількістю творів'],
              ]}
              onChange={(value) => {
                set({ sort: value === 'newest' ? '' : value });
              }}
            />
          </>
        }
      />
      <Data query={users}>
        {(page) => (
          <>
            <Table<User>
              label="Користувачі"
              rows={page.items}
              rowKey={(user) => user.id}
              empty="Нікого не знайдено."
              columns={[
                {
                  head: 'Користувач',
                  cell: (user) => (
                    <div className="adm-person">
                      <Avatar name={user.alias} appearance={user.appearance} />
                      <div>
                        <Link to={`/admin/users/${user.id}`}>{user.alias}</Link>{' '}
                        {daysSince(user.created_at) < NEW_DAYS ? (
                          <Status tone="warn">Новий</Status>
                        ) : null}
                        <span className="adm-sub">{user.email}</span>
                      </div>
                    </div>
                  ),
                },
                {
                  head: 'Ролі',
                  cell: (user) => user.roles.map((one) => ROLE_NAMES[one]).join(', '),
                },
                {
                  head: 'Статус',
                  cell: (user) => (
                    <Status tone={USER_STATUS_TONES[user.status]}>
                      {USER_STATUS_LABELS[user.status]}
                    </Status>
                  ),
                },
                { head: 'Твори', numeric: true, cell: (user) => count(user.published_works) },
                {
                  head: 'Реєстрація',
                  numeric: true,
                  cell: (user) => (
                    <>
                      {longDay(user.created_at.slice(0, 10))}
                      <span className="adm-sub">{ago(daysSince(user.created_at))}</span>
                    </>
                  ),
                },
                {
                  head: 'Остання активність',
                  numeric: true,
                  cell: (user) => moment(user.last_seen_at),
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
