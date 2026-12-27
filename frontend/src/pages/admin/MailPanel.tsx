import { useMutation } from '@tanstack/react-query';

import { useAdminData } from '@/features/admin/api';
import { Figure } from '@/features/admin/charts';
import { count, moment } from '@/features/admin/format';
import { Data, Panel, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

type Row = components['schemas']['LetterRow'];

const STATES: Record<Row['status'], string> = {
  pending: 'Чекає',
  running: 'Надсилається',
  succeeded: 'Виконано',
  dead: 'Не вдалося',
};

/** Service letters: whether mail works, and what has gone out. */
export function MailPanel() {
  const mail = useAdminData(['mail'], () => unwrap(api.GET('/api/v1/admin/mail')));
  const test = useMutation({ mutationFn: () => unwrap(api.POST('/api/v1/admin/mail/test')) });
  return (
    <Panel
      title="Службові листи"
      hint="Підтвердження адреси, скидання пароля, вітання й сповіщення про зміну пароля. Адрес тут не видно."
      wide
    >
      {test.error ? <Notice tone="error" title={test.error.message} /> : null}
      {test.data ? <Notice tone="success" title={test.data.result} /> : null}
      <Data query={mail}>
        {(data) => (
          <>
            {data.configured ? null : (
              <Notice tone="warning" title="Поштовий сервер не налаштовано">
                Заповни ESC_SMTP_HOST, ESC_SMTP_USER і ESC_SMTP_PASSWORD у файлі .env. Без цього
                листи не доходять.
              </Notice>
            )}
            <div className="adm-tiles">
              {data.sent.map((row) => (
                <Figure
                  key={row.label}
                  label={row.label}
                  value={count(row.sent)}
                  hint="за 7 днів"
                />
              ))}
              <Figure label="Чекають" value={count(data.waiting)} />
              <Figure
                label="Не надіслано"
                value={count(data.failed)}
                tone={data.failed ? 'bad' : 'good'}
              />
            </div>
            <p className="adm-sub">Відправник: {data.sender}</p>
            <Button
              busy={test.isPending}
              onClick={() => {
                test.mutate();
              }}
            >
              Надіслати пробний лист собі
            </Button>
            <Table<Row>
              label="Останні листи"
              rows={data.recent}
              rowKey={(row) => row.id}
              empty="Листів ще не було."
              columns={[
                { head: 'Лист', cell: (row) => row.label },
                { head: 'Стан', cell: (row) => STATES[row.status] },
                { head: 'Спроб', numeric: true, cell: (row) => count(row.attempts) },
                { head: 'Створено', numeric: true, cell: (row) => moment(row.created_at) },
              ]}
            />
          </>
        )}
      </Data>
    </Panel>
  );
}
