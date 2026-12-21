import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { useFilters } from '@/features/admin/hooks';
import { Choice, Data, Pager, Panel, Table } from '@/features/admin/ui';
import { LEVEL_LABELS, QUALIFICATION_STATES, qualificationName } from '@/features/contests/labels';
import type { Qualification } from '@/features/contests/types';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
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
      <Grant />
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
              <Table<Qualification>
                label="Повноваження"
                rows={page.items}
                rowKey={(row) => row.id}
                columns={[
                  {
                    head: 'Хто',
                    cell: (row) => <Link to={`/authors/${row.user.slug}`}>{row.user.alias}</Link>,
                  },
                  {
                    head: 'Що',
                    cell: (row) => (
                      <>
                        {row.kind === 'organizer' && !row.level
                          ? 'Організатор'
                          : qualificationName(row)}
                        {row.message ? <span className="adm-sub">{row.message}</span> : null}
                        {row.note ? <span className="adm-sub">Примітка: {row.note}</span> : null}
                      </>
                    ),
                  },
                  { head: 'Дії', cell: (row) => <Actions row={row} /> },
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
    </>
  );
}

function Actions({ row }: { row: Qualification }) {
  const [level, setLevel] = useState('basic');
  const [note, setNote] = useState('');
  const path = { params: { path: { qualification_id: row.id } } };
  const decide = useAdminChange((approve: boolean) =>
    unwrap(
      api.PUT('/api/v1/admin/contest-qualifications/{qualification_id}', {
        ...path,
        body: { approve, level: level as 'basic' | 'senior', note },
      }),
    ),
  );
  const revoke = useAdminChange(async () => {
    await unwrap(
      api.DELETE('/api/v1/admin/contest-qualifications/{qualification_id}', {
        ...path,
        body: { note },
      }),
    );
  });
  const failed = decide.error ?? revoke.error;
  if (row.status !== 'pending' && row.status !== 'active') return null;
  return (
    <div className="adm-actions">
      {row.status === 'pending' && row.kind === 'organizer' ? (
        <Choice label="Рівень" value={level} options={LEVELS} onChange={setLevel} />
      ) : null}
      <TextField
        label={row.status === 'active' ? 'Причина відкликання' : 'Примітка'}
        maxLength={500}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      {row.status === 'pending' ? (
        <>
          <Button
            busy={decide.isPending}
            onClick={() => {
              decide.mutate(true);
            }}
          >
            Підтвердити
          </Button>
          <Button
            look="secondary"
            disabled={decide.isPending}
            onClick={() => {
              decide.mutate(false);
            }}
          >
            Відхилити
          </Button>
        </>
      ) : (
        <Button
          look="secondary"
          busy={revoke.isPending}
          disabled={note.trim().length < 3}
          onClick={() => {
            revoke.mutate();
          }}
        >
          Відкликати
        </Button>
      )}
      {failed ? <Notice tone="error" title={failed.message} /> : null}
    </div>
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
