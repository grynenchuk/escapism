import '../reader/reader.css';

import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { useEffect, useState } from 'react';

import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

type Tab = 'find' | 'following' | 'followers';
const TABS: [Tab, string][] = [
  ['find', 'Знайти'],
  ['following', 'Мої підписки'],
  ['followers', 'Підписники'],
];

/** People to follow, the authors I follow, and the people who follow me. */
export function PeoplePage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: Tab = requested === 'following' || requested === 'followers' ? requested : 'find';
  return (
    <div className="reader-page reader-reading people-page">
      <header>
        <p className="reader-kicker">ЛЮДИ</p>
        <h1>Люди</h1>
      </header>
      <div className="segmented" role="tablist" aria-label="Люди">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setParams(id === 'find' ? {} : { tab: id }, {
                replace: true,
                preventScrollReset: true,
              });
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'find' ? <FindPeople /> : <FollowList kind={tab} />}
    </div>
  );
}

function FindPeople() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  // The search waits for a short pause in typing, so that each letter does not send a request.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQ(text.trim());
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [text]);
  const people = useQuery({
    queryKey: ['people', q],
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q } } })),
  });
  return (
    <section aria-label="Пошук людей" className="people-list">
      <label className="people-search">
        <span className="sr-only">Пошук за іменем або адресою</span>
        <input
          type="search"
          value={text}
          placeholder="Пошук за іменем…"
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </label>
      {people.isPending ? <Loader label="Шукаємо…" /> : null}
      {people.isError ? (
        <ErrorState title="Не вдалося знайти людей" onRetry={() => void people.refetch()} />
      ) : null}
      {people.data?.length === 0 ? <p className="people-empty">Нікого не знайшли.</p> : null}
      {people.data?.map((person) => (
        <PersonRow
          key={person.slug}
          alias={person.alias}
          slug={person.slug}
          following={person.following}
        />
      ))}
    </section>
  );
}

function FollowList({ kind }: { kind: 'following' | 'followers' }) {
  const list = useQuery({
    queryKey: [kind],
    queryFn: () =>
      unwrap(
        kind === 'following'
          ? api.GET('/api/v1/me/following', { params: { query: { limit: 100 } } })
          : api.GET('/api/v1/me/followers', { params: { query: { limit: 100 } } }),
      ),
  });
  // To show the follow state of the people who follow me, the list of what I follow is needed too.
  const mine = useQuery({
    queryKey: ['following'],
    queryFn: () => unwrap(api.GET('/api/v1/me/following', { params: { query: { limit: 100 } } })),
    enabled: kind === 'followers',
  });
  if (list.isPending) return <Loader label="Завантажуємо…" />;
  if (list.isError)
    return <ErrorState title="Список не відкрився" onRetry={() => void list.refetch()} />;
  const followed = new Set((mine.data?.items ?? []).map((item) => item.slug));
  const rows = list.data.items;
  if (rows.length === 0)
    return (
      <p className="people-empty">
        {kind === 'following' ? 'Ти ще ні за ким не стежиш.' : 'Поки що ніхто не стежить за тобою.'}
      </p>
    );
  return (
    <section
      aria-label={kind === 'following' ? 'Мої підписки' : 'Підписники'}
      className="people-list"
    >
      {rows.map((item) => (
        <PersonRow
          key={item.slug}
          alias={item.alias}
          slug={item.slug}
          following={kind === 'following' ? true : followed.has(item.slug)}
        />
      ))}
    </section>
  );
}

function PersonRow({
  alias,
  slug,
  following,
}: {
  alias: string;
  slug: string;
  following: boolean;
}) {
  return (
    <article className="people-row">
      <Avatar name={alias} />
      <Link to={`/authors/${slug}`} className="people-name">
        <span>{alias}</span>
        <small>@{slug}</small>
      </Link>
      <FollowButton slug={slug} following={following} compact />
    </article>
  );
}
