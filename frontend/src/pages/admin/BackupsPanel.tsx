import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { count, moment } from '@/features/admin/format';
import { Data, Panel, Table } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

type Backup = components['schemas']['BackupRow'];

const size = (bytes: number) =>
  bytes < 1024 ** 2
    ? `${count(Math.ceil(bytes / 1024))} КБ`
    : `${(bytes / 1024 ** 2).toFixed(1)} МБ`;

/** Taken through the API client, which renews a sign-in that has run out; a plain link would not. */
async function save(name: string): Promise<void> {
  const file = await unwrap(
    api.GET('/api/v1/admin/backups/{name}', { params: { path: { name } }, parseAs: 'blob' }),
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Copies of the database: made, taken and removed here. */
export function BackupsPanel() {
  const backups = useAdminData(['backups'], () => unwrap(api.GET('/api/v1/admin/backups')));
  const create = useAdminChange(() => unwrap(api.POST('/api/v1/admin/backups')));
  const remove = useAdminChange((name: string) =>
    unwrap(api.DELETE('/api/v1/admin/backups/{name}', { params: { path: { name } } })),
  );
  const download = useMutation({ mutationFn: save });
  // Removing cannot be undone, so it takes a second press.
  const [doomed, setDoomed] = useState<string | null>(null);
  const failed = create.error ?? remove.error ?? download.error;
  return (
    <Panel
      title="Резервні копії бази"
      hint="У копії є все: листування, адреси та паролі в зашифрованому вигляді. Зберігай її в надійному місці. Завантажені картинки в копію не входять."
      wide
    >
      {failed ? <Notice tone="error" title={failed.message} /> : null}
      <Button
        busy={create.isPending}
        onClick={() => {
          create.mutate(undefined);
        }}
      >
        Створити копію
      </Button>
      <Data query={backups}>
        {(rows) => (
          <Table<Backup>
            label="Резервні копії бази"
            rows={rows}
            rowKey={(row) => row.name}
            empty="Копій ще немає."
            columns={[
              { head: 'Файл', cell: (row) => row.name },
              { head: 'Створено', numeric: true, cell: (row) => moment(row.created_at) },
              { head: 'Розмір', numeric: true, cell: (row) => size(row.size) },
              {
                head: 'Дії',
                cell: (row) => (
                  <>
                    <Button
                      look="secondary"
                      aria-label={`Завантажити: ${row.name}`}
                      busy={download.isPending && download.variables === row.name}
                      onClick={() => {
                        download.mutate(row.name);
                      }}
                    >
                      Завантажити
                    </Button>{' '}
                    <Button
                      look="secondary"
                      aria-label={`${doomed === row.name ? 'Так, видалити' : 'Видалити'}: ${row.name}`}
                      busy={remove.isPending && remove.variables === row.name}
                      onClick={() => {
                        if (doomed === row.name) remove.mutate(row.name);
                        setDoomed(doomed === row.name ? null : row.name);
                      }}
                    >
                      {doomed === row.name ? 'Так, видалити' : 'Видалити'}
                    </Button>
                  </>
                ),
              },
            ]}
          />
        )}
      </Data>
    </Panel>
  );
}
