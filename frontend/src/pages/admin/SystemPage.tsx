import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Figure } from '@/features/admin/charts';
import { count, moment } from '@/features/admin/format';
import { Data, Panel, Table } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { BackupsPanel } from './BackupsPanel';
import { MailPanel } from './MailPanel';

type Job = components['schemas']['JobRow'];
type Failure = components['schemas']['ServerError'];

const service = (state: string) => (state === 'ok' ? 'Працює' : 'Недоступна');
const TONE = { ok: 'good', warn: 'bad', bad: 'bad' } as const;
const STATE = { ok: 'Гаразд', warn: 'Увага', bad: 'Проблема' } as const;

export function SystemPage() {
  const me = useMe();
  const mayBackUp = me.data?.permissions.includes('backups.manage');
  const system = useAdminData(['system'], () => unwrap(api.GET('/api/v1/admin/system')));
  const retry = useAdminChange((job_id: string) =>
    unwrap(api.POST('/api/v1/admin/jobs/{job_id}/retry', { params: { path: { job_id } } })),
  );
  const clear = useAdminChange(() => unwrap(api.DELETE('/api/v1/admin/system/errors')));
  return (
    <Data query={system}>
      {(data) => (
        <>
          {data.checks.every((check) => check.level === 'ok') &&
          data.database === 'ok' &&
          data.redis === 'ok' ? (
            <Notice tone="success" title="Усе працює. Нічого робити не треба." />
          ) : (
            data.checks
              .filter((check) => check.level !== 'ok')
              .map((check) => (
                <Notice
                  key={check.code}
                  tone={check.level === 'bad' ? 'error' : 'warning'}
                  title={check.title}
                >
                  {check.detail}
                </Notice>
              ))
          )}
          <div className="adm-tiles">
            {data.checks.map((check) => (
              <Figure
                key={check.code}
                label={check.title}
                value={STATE[check.level]}
                tone={TONE[check.level]}
                hint={check.detail}
              />
            ))}
          </div>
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
          <MailPanel />
          {mayBackUp ? <BackupsPanel /> : null}
          <Panel
            title="Помилки сервера"
            hint="Однакові збої зібрані разом і зберігаються 14 днів. Адреси та ключі з тексту прибрані."
          >
            {clear.error ? <Notice tone="error" title={clear.error.message} /> : null}
            <Table<Failure>
              label="Помилки сервера"
              rows={data.errors}
              rowKey={(row) => `${row.place}|${row.message}`}
              empty="Помилок не зафіксовано."
              columns={[
                {
                  head: 'Помилка',
                  cell: (row) => (
                    <>
                      {row.message}
                      <span className="adm-sub">{row.place}</span>
                    </>
                  ),
                },
                { head: 'Разів', numeric: true, cell: (row) => count(row.times) },
                { head: 'Уперше', numeric: true, cell: (row) => moment(row.first) },
                { head: 'Востаннє', numeric: true, cell: (row) => moment(row.last) },
              ]}
            />
            {data.errors.length ? (
              <Button
                look="secondary"
                busy={clear.isPending}
                onClick={() => {
                  clear.mutate(undefined);
                }}
              >
                Очистити список
              </Button>
            ) : null}
          </Panel>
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
