import './likers.css';

import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { ReactionIcon } from '@/features/social/Reactions';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

/** What was liked: a work or a post of one's own. */
export type Liked = { work: string } | { post: string };

/** The people who liked it, shown to its author alone. */
export function Likers({ of, onClose }: { of: Liked; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  const people = useQuery({
    queryKey: ['likers', of],
    queryFn: () =>
      unwrap(
        'work' in of
          ? api.GET('/api/v1/works/{slug}/likes', { params: { path: { slug: of.work } } })
          : api.GET('/api/v1/posts/{post_id}/likes', { params: { path: { post_id: of.post } } }),
      ),
  });
  return (
    // Esc closes it natively; the click only adds closing by the backdrop for pointer users.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="likers"
      aria-label="Хто вподобав"
      onClose={onClose}
      onClick={(event) => {
        // A dialog inside another one: the click must not reach the outer window.
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header>
        <h2>Хто вподобав</h2>
        <button type="button" aria-label="Закрити" onClick={onClose}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      {people.isPending ? <Loader label="Дивимось, хто це…" /> : null}
      {people.isError ? (
        <ErrorState title="Список не відкрився" onRetry={() => void people.refetch()} />
      ) : null}
      {people.data?.length === 0 ? <p>Поки ніхто. Усе попереду.</p> : null}
      <ul>
        {people.data?.map(({ person, kind }) => (
          <li key={person.slug}>
            <Link to={`/authors/${person.slug}`} onClick={onClose}>
              <Avatar name={person.alias} appearance={person.appearance} />
              <strong>
                {person.alias}
                <UserBadge appearance={person.appearance} />
              </strong>
              <ReactionIcon kind={'work' in of ? 'love' : kind} />
            </Link>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
