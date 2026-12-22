import { Link } from 'react-router';

import { useAdminData } from '@/features/admin/api';
import { Figure } from '@/features/admin/charts';
import { count, moment } from '@/features/admin/format';
import { useFilters } from '@/features/admin/hooks';
import { PREMIUM_LEVEL_LABELS } from '@/features/admin/labels';
import { Chips, Data, Pager, Status, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Member = components['schemas']['PremiumMember'];

const LIMIT = 30;

/** Who buys Premium again and again, and whose is about to end. */
export function PremiumAdminPage() {
  const { get, set, offset } = useFilters();
  const view = get('view') === 'fading' ? 'fading' : 'club';
  const club = useAdminData(['premium', view, offset], () =>
    unwrap(api.GET('/api/v1/admin/premium', { params: { query: { view, limit: LIMIT, offset } } })),
  );

  return (
    <div className="adm-stack">
      <Chips
        label="Список"
        value={view}
        options={[
          ['club', 'Клуб вірних'],
          ['fading', 'Згасаючі свічки'],
        ]}
        onChange={(next) => {
          set({ view: next === 'club' ? '' : next });
        }}
      />
      <p className="adm-note">
        {view === 'club'
          ? 'Ті, хто купував преміум щонайменше двічі. «Постійний» — 3 місяці поспіль, «Легенда» — 6.'
          : 'Купували не раз, преміум закінчується протягом 7 днів і ще не продовжений.'}
      </p>
      <Data query={club}>
        {(found) => (
          <>
            <div className="adm-tiles">
              <Figure label="Купували преміум" value={count(found.buyers)} />
              <Figure label="Мають зараз" value={count(found.active)} />
              <Figure label="Купували знову" value={count(found.returning)} />
              <Figure label="Догорає" value={count(found.fading)} />
              <Figure label="Витрачено Іскорок" value={count(found.spent)} />
            </div>
            <Table<Member>
              label={view === 'club' ? 'Клуб вірних' : 'Згасаючі свічки'}
              rows={found.items}
              rowKey={(member) => member.user_id}
              empty={
                view === 'club'
                  ? 'Ще ніхто не купував преміум двічі.'
                  : 'Нічий преміум зараз не догорає.'
              }
              columns={[
                {
                  head: 'Людина',
                  cell: (member) => (
                    <Link to={`/admin/users/${member.user_id}`}>{member.alias}</Link>
                  ),
                },
                {
                  head: 'Рівень',
                  cell: (member) =>
                    member.level ? (
                      <Status tone={member.level === 'newcomer' ? 'quiet' : 'good'}>
                        {PREMIUM_LEVEL_LABELS[member.level]}
                      </Status>
                    ) : (
                      <Status tone="warn">Згас</Status>
                    ),
                },
                { head: 'Покупок', numeric: true, cell: (member) => count(member.purchases) },
                {
                  head: 'Днів поспіль',
                  numeric: true,
                  cell: (member) => count(member.streak_days),
                },
                {
                  head: 'Останній тариф',
                  numeric: true,
                  cell: (member) => `${count(member.last_plan_days)} днів`,
                },
                {
                  head: view === 'club' ? 'Діє до' : 'Догорить',
                  numeric: true,
                  cell: (member) => moment(member.until),
                },
                {
                  head: 'На продовження',
                  numeric: true,
                  cell: (member) =>
                    member.short ? `бракує ${count(member.short)}` : 'Іскорок досить',
                },
              ]}
            />
            <Pager
              total={found.total}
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
