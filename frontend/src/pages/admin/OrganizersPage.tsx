import { Check, CheckCheck, Crown, Scale, Trophy } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { useFilters, useSettled } from '@/features/admin/hooks';
import { Chips, Choice, Data, Empty, Pager, Panel } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { LEVEL_LABELS, qualificationName } from '@/features/contests/labels';
import type { Qualification } from '@/features/contests/types';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { Refusal } from '@/shared/components/Refusal';
import { SearchField } from '@/shared/components/SearchField';
import { searchTerm } from '@/shared/lib/search';

type Person = components['schemas']['UserListItem'];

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
    <div className="adm-split">
      <Panel
        title="Заявки та повноваження"
        hint="Власні повноваження вирішує інший адміністратор. Кожна дія потрапляє в журнал."
      >
        <Chips
          label="Стан"
          value={state}
          options={[
            ['pending', 'Чекають рішення'],
            ['active', 'Чинні'],
            ['rejected', 'Відхилені'],
            ['revoked', 'Відкликані'],
          ]}
          onChange={(next) => {
            set({ state: next === 'pending' ? '' : next });
          }}
        />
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
    </div>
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

const RIGHTS = [
  {
    id: 'basic',
    icon: Trophy,
    title: LEVEL_LABELS.basic,
    text: 'Проводить конкурси для своїх підписників, до трьох одночасно.',
  },
  {
    id: 'senior',
    icon: Crown,
    title: LEVEL_LABELS.senior,
    text: 'Те саме, але без обмеження на кількість конкурсів.',
  },
  {
    id: 'judge',
    icon: Scale,
    title: 'Суддя',
    text: 'Підтверджений суддя конкурсів у всіх категоріях.',
  },
] as const;

/** Without a request: also how an organiser's level is changed. */
function Grant() {
  const me = useMe();
  const [search, setSearch] = useState('');
  const [person, setPerson] = useState<Person | null>(null);
  const [what, setWhat] = useState<(typeof RIGHTS)[number]['id']>('basic');
  const [done, setDone] = useState('');
  const q = useSettled(searchTerm(search));
  const found = useAdminData(
    ['users', 'pick', q],
    () =>
      unwrap(
        api.GET('/api/v1/admin/users', { params: { query: { q, status: 'active', limit: 6 } } }),
      ),
    q !== '' && !person,
  );
  const grant = useAdminChange(async (to: Person) => {
    await unwrap(
      api.POST('/api/v1/admin/contest-qualifications', {
        body: {
          user: to.slug,
          kind: what === 'judge' ? 'judge' : 'organizer',
          level: what === 'judge' ? null : what,
          category_id: null,
          note: '',
        },
      }),
    );
    setDone(to.alias);
    setPerson(null);
    setSearch('');
  });
  // Nobody decides about themselves: the server refuses it too.
  const people = (found.data?.items ?? []).filter((one) => one.id !== me.data?.id);

  return (
    <Panel
      title="Надати без заявки"
      hint="Так само змінюють рівень: нове повноваження замінить попереднє."
    >
      <form
        className="adm-steps"
        onSubmit={(event) => {
          event.preventDefault();
          if (person) grant.mutate(person);
        }}
      >
        <section aria-label="Кому">
          <h3>1. Обери людину</h3>
          {person ? (
            <div className="adm-person adm-picked">
              <Avatar name={person.alias} appearance={person.appearance} />
              <div>
                <strong>{person.alias}</strong>
                <span className="adm-sub">{person.email}</span>
              </div>
              <Button
                look="quiet"
                onClick={() => {
                  setPerson(null);
                  grant.reset();
                }}
              >
                Змінити
              </Button>
            </div>
          ) : (
            <>
              <SearchField
                label="Пошук людини"
                placeholder="Псевдонім або пошта"
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  setDone('');
                }}
              />
              {q ? (
                <Data query={found}>
                  {() =>
                    people.length ? (
                      <ul className="adm-pick" aria-label="Знайдені люди">
                        {people.map((one) => (
                          <li key={one.id}>
                            <button
                              type="button"
                              className="adm-person"
                              onClick={() => {
                                setPerson(one);
                              }}
                            >
                              <Avatar name={one.alias} appearance={one.appearance} />
                              <span>
                                <strong>{one.alias}</strong>
                                <span className="adm-sub">{one.email}</span>
                              </span>
                              <span className="adm-pick-go">Обрати</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <Empty text="Нікого не знайдено. Спробуй інше імʼя чи пошту." />
                    )
                  }
                </Data>
              ) : null}
            </>
          )}
        </section>
        <fieldset>
          <legend>2. Обери повноваження</legend>
          <div className="adm-rights">
            {RIGHTS.map((right) => (
              <label key={right.id}>
                <input
                  type="radio"
                  name="right"
                  className="sr-only"
                  checked={what === right.id}
                  onChange={() => {
                    setWhat(right.id);
                  }}
                />
                <right.icon aria-hidden="true" size={22} />
                <span>
                  <strong>{right.title}</strong>
                  <small>{right.text}</small>
                </span>
                <Check aria-hidden="true" size={18} className="adm-rights-on" />
              </label>
            ))}
          </div>
        </fieldset>
        {grant.error ? (
          <Notice tone="error" title={grant.error.message}>
            {grant.error instanceof ApiError && grant.error.code === 'not_found'
              ? 'Повноваження можна надати лише людині з відкритим профілем.'
              : null}
          </Notice>
        ) : null}
        {done ? <Notice tone="success" title={`Повноваження надано: ${done}`} /> : null}
        <Button type="submit" disabled={!person} busy={grant.isPending}>
          {person ? `Надати: ${person.alias}` : 'Спершу обери людину'}
        </Button>
      </form>
    </Panel>
  );
}
