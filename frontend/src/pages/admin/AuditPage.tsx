import { useAdminData } from '@/features/admin/api';
import { useFilters, useSettled } from '@/features/admin/hooks';
import { ACTION_LABELS, TARGET_LABELS } from '@/features/admin/labels';
import { AuditRows } from '@/features/admin/tables';
import { Choice, Data, Filters, Pager } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { operations } from '@/shared/api/schema';
import { SearchField } from '@/shared/components/SearchField';
import { TextField } from '@/shared/components/TextField';
import { searchTerm } from '@/shared/lib/search';

type AuditQuery = NonNullable<
  operations['audit_log_api_v1_admin_audit_get']['parameters']['query']
>;

const LIMIT = 50;

export function AuditPage() {
  const { get, set, offset } = useFilters();
  const q = searchTerm(useSettled(get('q')));
  const params: AuditQuery = {
    q,
    limit: LIMIT,
    offset,
    ...(get('action') ? { action: get('action') } : {}),
    ...(get('target') ? { target_type: get('target') } : {}),
    ...(get('from') ? { date_from: get('from') } : {}),
    ...(get('to') ? { date_to: get('to') } : {}),
  };
  const entries = useAdminData(['audit', params], () =>
    unwrap(api.GET('/api/v1/admin/audit', { params: { query: params } })),
  );
  return (
    <div className="adm-stack">
      <Filters
        search={
          <SearchField
            label="Пошук у журналі"
            placeholder="Хто або над чим"
            value={get('q')}
            onChange={(value) => {
              set({ q: value });
            }}
          />
        }
        chosen={[get('action'), get('target'), get('from'), get('to')]}
        onReset={() => {
          set({ action: '', target: '', from: '', to: '' });
        }}
        more={
          <>
            <Choice
              label="Дія"
              value={get('action')}
              options={[
                ['', 'Усі'],
                ...Object.entries(ACTION_LABELS).sort((a, b) => a[1].localeCompare(b[1], 'uk')),
              ]}
              onChange={(value) => {
                set({ action: value });
              }}
            />
            <Choice
              label="Обʼєкт"
              value={get('target')}
              options={[['', 'Усі'], ...Object.entries(TARGET_LABELS)]}
              onChange={(value) => {
                set({ target: value });
              }}
            />
            <TextField
              label="Дата з"
              type="date"
              value={get('from')}
              onChange={(event) => {
                set({ from: event.target.value });
              }}
            />
            <TextField
              label="Дата по"
              type="date"
              value={get('to')}
              onChange={(event) => {
                set({ to: event.target.value });
              }}
            />
          </>
        }
      />
      <Data query={entries}>
        {(page) => (
          <>
            <AuditRows rows={page.items} />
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
