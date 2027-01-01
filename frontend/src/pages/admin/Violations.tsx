import { useState } from 'react';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { moment } from '@/features/admin/format';
import { Confirm, Data, Panel } from '@/features/admin/ui';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

const POINTS = [0, 1, 2, 3, 4, 5];

/** Warnings and points of one account. Reaching 3, 6 or 10 points silences it for a while. */
export function Violations({ userId }: { userId: string }) {
  const path = { params: { path: { user_id: userId } } };
  const standing = useAdminData(['violations', userId], () =>
    unwrap(api.GET('/api/v1/admin/users/{user_id}/violations', path)),
  );
  const [points, setPoints] = useState(0);
  const [reason, setReason] = useState('');
  const add = useAdminChange((body: { points: number; reason: string }) =>
    unwrap(api.POST('/api/v1/admin/users/{user_id}/violations', { ...path, body })),
  );
  const revoke = useAdminChange((id: string) =>
    unwrap(
      api.DELETE('/api/v1/admin/users/{user_id}/violations/{violation_id}', {
        params: { path: { user_id: userId, violation_id: id } },
      }),
    ),
  );
  const failed = add.error ?? revoke.error;

  return (
    <Panel
      title="Порушення"
      hint="Бали діють 90 днів. 3 бали: мут на добу, 6: на тиждень, 10: на місяць. Людина бачить причину."
    >
      <Data query={standing}>
        {(found) => (
          <>
            <p>
              Балів зараз: <strong>{found.points}</strong>
              {found.silent_until ? ` · не може писати до ${moment(found.silent_until)}` : ''}
            </p>
            <ul className="adm-action-list">
              {found.violations.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2"
                >
                  <span>
                    {item.points ? `Балів: ${String(item.points)}` : 'Попередження'} · {item.reason}
                    <small className="block">
                      {moment(item.created_at)}
                      {item.revoked_at ? ' · знято' : ''}
                    </small>
                  </span>
                  {item.revoked_at ? null : (
                    <Confirm
                      label="Зняти"
                      question="Бали перестануть рахуватися."
                      busy={revoke.isPending}
                      onConfirm={() => {
                        revoke.mutate(item.id);
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </Data>
      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate(
            { points, reason: reason.trim() },
            {
              onSuccess: () => {
                setReason('');
                setPoints(0);
              },
            },
          );
        }}
      >
        <label className="flex flex-col gap-1">
          Міра
          <select
            value={points}
            onChange={(event) => {
              setPoints(Number(event.target.value));
            }}
          >
            {POINTS.map((value) => (
              <option key={value} value={value}>
                {value ? `Балів: ${String(value)}` : 'Лише попередження'}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          Причина
          <textarea
            value={reason}
            maxLength={500}
            rows={3}
            onChange={(event) => {
              setReason(event.target.value);
            }}
          />
        </label>
        <Button type="submit" disabled={add.isPending || reason.trim().length < 3}>
          Записати порушення
        </Button>
      </form>
      {failed ? <Notice tone="error" title={failed.message} /> : null}
    </Panel>
  );
}
