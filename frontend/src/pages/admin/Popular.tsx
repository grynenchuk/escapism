import { Link } from 'react-router';

import { useAdminData } from '@/features/admin/api';
import { Bars } from '@/features/admin/charts';
import { count } from '@/features/admin/format';
import { FEATURE_LABELS, SECTION_LABELS } from '@/features/admin/labels';
import type { Range } from '@/features/admin/period';
import { Data, Panel } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';

const SHOWN = 8;

/** What people open and do most in the period, and what nobody touched. */
export function Popular({ range, keep }: { range: Range; keep: string }) {
  // The same keys as the analytics tabs, so going there shows the numbers at once.
  const pages = useAdminData(['traffic', range], () =>
    unwrap(api.GET('/api/v1/admin/analytics/traffic', { params: { query: range } })),
  );
  const actions = useAdminData(['engagement', range], () =>
    unwrap(api.GET('/api/v1/admin/analytics/engagement', { params: { query: range } })),
  );
  const more = (tab: string) => `/admin/analytics?tab=${tab}${keep ? `&${keep}` : ''}`;

  return (
    <section aria-labelledby="adm-popular" className="adm-block">
      <h2 id="adm-popular">Чим користуються найчастіше</h2>
      <div className="adm-grid">
        <Panel
          title="Сторінки"
          hint="Скільки разів розділ відкривали: одна людина рахується раз на день."
          actions={
            <Link className="adm-link" to={more('traffic')}>
              Усі сторінки
            </Link>
          }
        >
          <Data query={pages}>
            {(data) => (
              <Bars
                label="Найпопулярніші сторінки"
                empty="За цей період відвідувань не зафіксовано."
                items={[...data.sections]
                  .sort((a, b) => b.value - a.value)
                  .slice(0, SHOWN)
                  .map((one) => ({
                    label: SECTION_LABELS[one.label] ?? one.label,
                    value: one.value,
                  }))}
              />
            )}
          </Data>
        </Panel>
        <Panel
          title="Функції"
          hint="Скільки дій зробили й скільки людей ними користувалося."
          actions={
            <Link className="adm-link" to={more('engagement')}>
              Усі функції
            </Link>
          }
        >
          <Data query={actions}>
            {(data) => {
              const name = (key: string) => FEATURE_LABELS[key] ?? key;
              const unused = data.features.filter((one) => one.actions === 0);
              return (
                <>
                  <Bars
                    label="Найпопулярніші функції"
                    empty="За цей період дій не було."
                    items={data.features
                      .filter((one) => one.actions > 0)
                      .sort((a, b) => b.actions - a.actions)
                      .slice(0, SHOWN)
                      .map((one) => ({
                        label: name(one.key),
                        value: one.actions,
                        note: `людей: ${count(one.people)}`,
                      }))}
                  />
                  {unused.length ? (
                    <p className="adm-note">
                      Ніхто не користувався: {unused.map((one) => name(one.key)).join(', ')}.
                    </p>
                  ) : null}
                </>
              );
            }}
          </Data>
        </Panel>
      </div>
    </section>
  );
}
