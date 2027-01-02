import '@/features/authors/top-authors.css';

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';

export function useSpotlight() {
  return useQuery({
    queryKey: ['spotlight'],
    queryFn: () => unwrap(api.GET('/api/v1/spotlight')),
    staleTime: 5 * 60_000,
  });
}

/** Whom readers noticed most last week. An extra: while nobody is chosen it takes no place at all. */
export function SpotlightBlock({ className = '' }: { className?: string }) {
  const { data } = useSpotlight();
  const chosen = [
    { label: 'Автор тижня', about: 'найбільше вподобань і поширень', person: data?.author },
    { label: 'Новий голос', about: 'найпомітніший серед новеньких', person: data?.voice },
  ];
  if (!chosen.some(({ person }) => person)) return null;
  return (
    <section className={`ta-block ${className}`} aria-labelledby="spotlight-title">
      <header>
        <h2 id="spotlight-title">Голоси тижня</h2>
      </header>
      <ul className="ta-list">
        {chosen.map(({ label, about, person }) =>
          person ? (
            <li key={label} className="ta-row">
              <Avatar name={person.alias} size="lg" appearance={person.appearance} />
              <Link to={`/authors/${person.slug}`} className="ta-name">
                <span>
                  {person.alias}
                  <UserBadge appearance={person.appearance} />
                </span>
                <small>
                  {label} · {about}
                </small>
              </Link>
            </li>
          ) : null,
        )}
      </ul>
    </section>
  );
}
