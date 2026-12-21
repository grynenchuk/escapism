import { Link } from 'react-router';

import { useAdminData } from '@/features/admin/api';
import { count, longDay, moment } from '@/features/admin/format';
import { useFilters, useSettled } from '@/features/admin/hooks';
import { USER_STATUS_LABELS } from '@/features/admin/labels';
import { Choice, Data, Pager, Panel, Table } from '@/features/admin/ui';
import { ROLE_NAMES } from '@/features/auth/roles';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { SearchField } from '@/shared/components/SearchField';
import { TextField } from '@/shared/components/TextField';

type User = components['schemas']['UserListItem'];
type UsersQuery = NonNullable<operations['users_api_v1_admin_users_get']['parameters']['query']>;

const LIMIT = 30;

export function UsersPage() {
  const { get, set, offset } = useFilters();
  const q = useSettled(get('q'));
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
    <Panel title="Користувачі">
      <div className="adm-filters">
        <SearchField
          label="Пошук користувача"
          placeholder="Псевдонім або пошта"
          value={get('q')}
          onChange={filter('q')}
        />
        <Choice
          label="Роль"
          value={role}
          options={[['', 'Усі'], ...Object.entries(ROLE_NAMES)]}
          onChange={filter('role')}
        />
        <Choice
          label="Статус"
          value={status}
          options={[['', 'Усі'], ...Object.entries(USER_STATUS_LABELS)]}
          onChange={filter('status')}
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
          onChange={filter('sort')}
        />
      </div>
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
                    <>
                      <Link to={`/admin/users/${user.id}`}>{user.alias}</Link>
                      <span className="adm-sub">{user.email}</span>
                    </>
                  ),
                },
                {
                  head: 'Ролі',
                  cell: (user) => user.roles.map((one) => ROLE_NAMES[one]).join(', '),
                },
                { head: 'Статус', cell: (user) => USER_STATUS_LABELS[user.status] },
                { head: 'Твори', numeric: true, cell: (user) => count(user.published_works) },
                {
                  head: 'Реєстрація',
                  numeric: true,
                  cell: (user) => longDay(user.created_at.slice(0, 10)),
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
    </Panel>
  );
}
