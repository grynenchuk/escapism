import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Figure } from '@/features/admin/charts';
import { count, moment } from '@/features/admin/format';
import { Data, Panel, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

type Job = components['schemas']['JobRow'];

const service = (state: string) => (state === 'ok' ? 'Працює' : 'Недоступна');

export function SystemPage() {
  const system = useAdminData(['system'], () => unwrap(api.GET('/api/v1/admin/system')));
  const retry = useAdminChange((job_id: string) =>
    unwrap(api.POST('/api/v1/admin/jobs/{job_id}/retry', { params: { path: { job_id } } })),
  );
  return (
    <Data query={system}>
      {(data) => (
        <>
          {data.database === 'ok' && data.redis === 'ok' && data.failed_total === 0 ? (
            <Notice tone="success" title="Усе працює. Нічого робити не треба." />
          ) : (
            <Notice tone="warning" title="Щось потребує уваги">
              {data.failed_total
                ? 'Нижче є завдання зі збоєм: натисни «Повторити» біля кожного.'
                : 'Одна зі служб недоступна: повідом того, хто відповідає за сервер.'}
            </Notice>
          )}
          <div className="adm-tiles">
            <Figure
              label="База даних"
              value={service(data.database)}
              tone={data.database === 'ok' ? 'good' : 'bad'}
            />
            <Figure
              label="Redis"
              value={service(data.redis)}
              tone={data.redis === 'ok' ? 'good' : 'bad'}
            />
            <Figure label="Завдань у черзі" value={count(data.pending_jobs)} />
            <Figure
              label="Збої"
              value={count(data.failed_total)}
              tone={data.failed_total ? 'bad' : 'good'}
            />
          </div>
          <Panel
            title="Фонові завдання зі збоєм"
            hint="Ці завдання вичерпали спроби. Повтор ставить завдання в чергу знову."
          >
            {retry.error ? <Notice tone="error" title={retry.error.message} /> : null}
            <Table<Job>
              label="Завдання зі збоєм"
              rows={data.failed}
              rowKey={(job) => job.id}
              empty="Збоїв немає."
              columns={[
                { head: 'Вид', cell: (job) => job.kind },
                { head: 'Помилка', cell: (job) => job.last_error ?? '—' },
                { head: 'Спроб', numeric: true, cell: (job) => count(job.attempts) },
                { head: 'Створено', numeric: true, cell: (job) => moment(job.created_at) },
                {
                  head: 'Дії',
                  cell: (job) => (
                    <Button
                      look="secondary"
                      aria-label={`Повторити: ${job.kind}`}
                      busy={retry.isPending && retry.variables === job.id}
                      onClick={() => {
                        retry.mutate(job.id);
                      }}
                    >
                      Повторити
                    </Button>
                  ),
                },
              ]}
            />
          </Panel>
        </>
      )}
    </Data>
  );
}
