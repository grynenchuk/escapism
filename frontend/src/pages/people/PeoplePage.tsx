import '../reader/reader.css';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { useEffect, useState } from 'react';

import { ME, useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar } from '@/features/shell/AppShell';
import { useSearchReport } from '@/features/tracking/useSearchReport';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';
import { Notice } from '@/shared/components/Notice';
import { SearchField } from '@/shared/components/SearchField';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { searchTerm } from '@/shared/lib/search';

type Tab = 'find' | 'online' | 'following' | 'followers';
const TABS: [Tab, string][] = [
  ['find', 'Знайти'],
  ['online', 'Онлайн'],
  ['following', 'Мої підписки'],
  ['followers', 'Підписники'],
];

/** People to follow, the authors I follow, and the people who follow me. */
export function PeoplePage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab: Tab = TABS.find(([id]) => id === requested)?.[0] ?? 'find';
  return (
    <div className="reader-page reader-reading people-page">
      <Masthead kicker="Спільнота читачів" title="Люди" />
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
      <ClosedProfile />
      {tab === 'find' || tab === 'online' ? (
        <FindPeople key={tab} online={tab === 'online'} />
      ) : (
        <FollowList kind={tab} />
      )}
    </div>
  );
}

const PAGE = 30;

/** Somebody with a closed profile is in nobody's list, and may not know it. */
function ClosedProfile() {
  const me = useMe().data;
  const client = useQueryClient();
  const open = useMutation({
    mutationFn: () => unwrap(api.PATCH('/api/v1/me', { body: { is_public: true } })),
    onSuccess: (updated) => {
      client.setQueryData(ME, updated);
    },
  });
  if (!me || me.is_public) return null;
  return (
    <div className="people-closed">
      <Notice tone="info" title="Тебе тут поки не видно">
        Твій профіль закритий, тож знайти тебе й подружитися не можуть. Закрити його знову можна
        будь-коли в <Link to="/account">налаштуваннях</Link>.
      </Notice>
      {open.error ? <Notice tone="error" title={open.error.message} /> : null}
      <Button
        busy={open.isPending}
        onClick={() => {
          open.mutate();
        }}
      >
        Відкрити профіль
      </Button>
    </div>
  );
}

function FindPeople({ online }: { online: boolean }) {
  // The query is kept in the address: back from a profile shows the same results.
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(() => params.get('q') ?? '');
  const [q, setQ] = useState(() => searchTerm(params.get('q') ?? ''));
  // The search waits for a short pause in typing, so that each letter does not send a request.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      // The address of a person is often copied with its @.
      const next = searchTerm(text.trim().replace(/^@/, ''));
      setQ(next);
      setParams(
        (current) => {
          const updated = new URLSearchParams(current);
          if (next) updated.set('q', next);
          else updated.delete('q');
          return updated;
        },
        { replace: true, preventScrollReset: true },
      );
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [text, setParams]);
  const people = useInfiniteQuery({
    queryKey: ['people', 'pages', q, online],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/people', {
          params: { query: { q, online, limit: PAGE, offset: pageParam } },
        }),
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  });
  // Somebody who joins while one scrolls shifts the pages by one; nobody is shown twice.
  const found = people.data && [
    ...new Map(people.data.pages.flat().map((person) => [person.slug, person])).values(),
  ];
  useSearchReport('people', q, found ? found.length > 0 : undefined);
  return (
    <section aria-label="Пошук людей" className="people-list">
      <form
        className="people-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
        }}
      >
        <SearchField
          label="Пошук за іменем або адресою"
          placeholder="Пошук за іменем…"
          value={text}
          onChange={setText}
        />
      </form>
      {people.isPending ? <Skeleton variant="row" count={6} label="Шукаємо…" /> : null}
      {people.isError && !found ? (
        <ErrorState title="Не вдалося знайти людей" onRetry={() => void people.refetch()} />
      ) : null}
      {found?.length && !q && !online ? (
        <h2 className="people-order">Спершу ті, хто щойно приєднався</h2>
      ) : null}
      {found?.length === 0 ? (
        <p className="people-empty">
          {online && !q ? 'Зараз тут нікого, крім тебе.' : 'Нікого не знайшли.'}
        </p>
      ) : null}
      {found?.map((person) => (
        <PersonRow
          key={person.slug}
          alias={person.alias}
          slug={person.slug}
          appearance={person.appearance}
          following={person.following}
          online={person.online}
        />
      ))}
      {people.hasNextPage ? (
        <MoreOnScroll
          busy={people.isFetchingNextPage}
          failed={people.isFetchNextPageError}
          onMore={people.fetchNextPage}
        />
      ) : null}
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
  if (list.isPending) return <Skeleton variant="row" count={6} />;
  if (list.isError)
    return <ErrorState title="Список не відкрився" onRetry={() => void list.refetch()} />;
  const followed = new Set((mine.data?.items ?? []).map((item) => item.slug));
  const rows = list.data.items;
  if (rows.length === 0)
    return (
      <p className="people-empty">
        {kind === 'following' ? 'Ти ще ні з ким не дружиш.' : 'Поки що ніхто не дружить з тобою.'}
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
          appearance={item.appearance}
          following={kind === 'following' ? true : followed.has(item.slug)}
        />
      ))}
    </section>
  );
}

function PersonRow({
  alias,
  slug,
  appearance,
  following,
  online = false,
}: {
  alias: string;
  slug: string;
  appearance?: Record<string, string> | undefined;
  following: boolean;
  online?: boolean;
}) {
  return (
    <article className="people-row">
      <span className="people-face">
        <Avatar name={alias} appearance={appearance} />
        {online ? <i role="img" aria-label="Зараз на сайті" title="Зараз на сайті" /> : null}
      </span>
      <Link to={`/authors/${slug}`} className="people-name">
        <span>
          {alias}
          <UserBadge appearance={appearance} />
        </span>
        <small>@{slug}</small>
      </Link>
      <FollowButton slug={slug} following={following} compact />
    </article>
  );
}
