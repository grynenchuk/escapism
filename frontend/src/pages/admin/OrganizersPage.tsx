import { Check, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { useFilters } from '@/features/admin/hooks';
import { Choice, Data, Pager, Panel } from '@/features/admin/ui';
import { LEVEL_LABELS, QUALIFICATION_STATES, qualificationName } from '@/features/contests/labels';
import type { Qualification } from '@/features/contests/types';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { Refusal } from '@/shared/components/Refusal';
import { TextField } from '@/shared/components/TextField';

const LIMIT = 50;
const LEVELS = Object.entries(LEVEL_LABELS);

export function OrganizersPage() {
  const { get, set, offset } = useFilters();
  const state = (get('state') || 'pending') as Qualification['status'];
  const list = useAdminData(['qualifications', state, offset], () =>
    unwrap(
      api.GET('/api/v1/admin/contest-qualifications', {
        params: { query: { state, limit: LIMIT, offset } },
      }),
    ),
  );
  return (
    <>
      <Panel
        title="Заявки та повноваження"
        hint="Власні повноваження вирішує інший адміністратор. Кожна дія потрапляє в журнал."
        actions={
          <Choice
            label="Стан"
            value={state}
            options={Object.entries(QUALIFICATION_STATES)}
            onChange={(next) => {
              set({ state: next });
            }}
          />
        }
      >
        <Data query={list}>
          {(page) => (
            <>
              {page.items.length ? (
                <ul className="adm-queue">
                  {page.items.map((row) => (
                    <Request key={row.id} row={row} />
                  ))}
                </ul>
              ) : (
                <div className="adm-done">
                  <CheckCheck aria-hidden="true" size={36} />
                  <strong>{state === 'pending' ? 'Усі заявки розглянуто' : 'Тут порожньо'}</strong>
                  <p>
                    {state === 'pending'
                      ? 'Про нову заявку ти отримаєш сповіщення.'
                      : 'Повноважень з таким станом немає.'}
                  </p>
                </div>
              )}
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
      <Grant />
    </>
  );
}

function Request({ row }: { row: Qualification }) {
  const [level, setLevel] = useState('basic');
  const path = { params: { path: { qualification_id: row.id } } };
  const decide = useAdminChange((body: { approve: boolean; note: string }) =>
    unwrap(
      api.PUT('/api/v1/admin/contest-qualifications/{qualification_id}', {
        ...path,
        body: { ...body, level: level as 'basic' | 'senior' },
      }),
    ),
  );
  const revoke = useAdminChange(async (note: string) => {
    await unwrap(
      api.DELETE('/api/v1/admin/contest-qualifications/{qualification_id}', {
        ...path,
        body: { note },
      }),
    );
  });
  const failed = decide.error ?? revoke.error;
  const what = row.kind === 'organizer' && !row.level ? 'Організатор' : qualificationName(row);
  return (
    <li className="adm-request">
      <header>
        <Avatar name={row.user.alias} appearance={row.user.appearance} />
        <div>
          <Link to={`/authors/${row.user.slug}`} className="font-medium underline">
            {row.user.alias}
          </Link>
          <span className="adm-sub">{what}</span>
        </div>
      </header>
      {row.message ? <blockquote>{row.message}</blockquote> : null}
      {row.note ? <p className="adm-note">Примітка: {row.note}</p> : null}
      {row.status === 'pending' ? (
        <>
          {row.kind === 'organizer' ? (
            <Choice label="Рівень" value={level} options={LEVELS} onChange={setLevel} />
          ) : null}
          <div className="adm-actions">
            <Button
              busy={decide.isPending}
              aria-label={`Погодити: ${row.user.alias}`}
              onClick={() => {
                decide.mutate({ approve: true, note: '' });
              }}
            >
              <Check aria-hidden="true" size={16} /> Погодити
            </Button>
            <Refusal
              name={row.user.alias}
              required
              busy={decide.isPending}
              onConfirm={(note) => {
                decide.mutate({ approve: false, note });
              }}
            />
          </div>
        </>
      ) : row.status === 'active' ? (
        <div className="adm-actions">
          <Refusal
            label="Відкликати"
            name={row.user.alias}
            required
            busy={revoke.isPending}
            onConfirm={(note) => {
              revoke.mutate(note);
            }}
          />
        </div>
      ) : null}
      {failed ? <Notice tone="error" title={failed.message} /> : null}
    </li>
  );
}

/** Without a request: also how an organiser's level is changed. */
function Grant() {
  const [user, setUser] = useState('');
  const [what, setWhat] = useState('basic');
  const grant = useAdminChange(async () => {
    await unwrap(
      api.POST('/api/v1/admin/contest-qualifications', {
        body: {
          user: user.trim(),
          kind: what === 'judge' ? 'judge' : 'organizer',
          level: what === 'judge' ? null : (what as 'basic' | 'senior'),
          category_id: null,
          note: '',
        },
      }),
    );
    setUser('');
  });
  return (
    <Panel title="Надати повноваження">
      <form
        className="adm-actions"
        onSubmit={(event) => {
          event.preventDefault();
          grant.mutate();
        }}
      >
        <TextField
          label="Адреса профілю"
          required
          value={user}
          onChange={(event) => {
            setUser(event.target.value);
          }}
        />
        <Choice
          label="Повноваження"
          value={what}
          options={[...LEVELS, ['judge', 'Суддя · усі категорії']]}
          onChange={setWhat}
        />
        <Button type="submit" busy={grant.isPending}>
          Надати
        </Button>
      </form>
      {grant.error ? <Notice tone="error" title={grant.error.message} /> : null}
    </Panel>
  );
}
