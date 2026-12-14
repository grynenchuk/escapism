import '@/features/social/social.css';
import '@/pages/reader/reader.css';
import './author.css';

import { useQuery } from '@tanstack/react-query';
import { Feather, Link2, MessageCircle, Settings } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar } from '@/features/shell/AppShell';
import { useAuthorPosts, useOpenConversation } from '@/features/social/social';
import { FeedList } from '@/pages/social/FeedPage';
import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

import { AuthorWorks } from './AuthorWorks';

type Tab = 'posts' | 'replies' | 'works';

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function Posts({ slug, replies, mine }: { slug: string; replies: boolean; mine: boolean }) {
  const query = useAuthorPosts(slug, replies);
  return (
    <FeedList
      query={query}
      empty={
        <div className="sp-empty">
          <Feather aria-hidden="true" size={36} />
          <p>
            {replies
              ? 'Відповідей поки немає.'
              : mine
                ? 'Ти ще нічого не публікував(-ла). Перший допис — найважчий, далі легше.'
                : 'Дописів поки немає.'}
          </p>
          {mine && !replies ? (
            <Link to="/reader?compose=1" className="sp-button is-quiet">
              Написати допис
            </Link>
          ) : null}
        </div>
      }
    />
  );
}

/**
 * A person's page: who they are and what they do here. The header carries the name, handle and the
 * numbers that matter; under it the posts, replies and works, one tab at a time.
 */
export function AuthorPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const me = useMe().data;
  const navigate = useNavigate();
  const openChat = useOpenConversation();
  const [copied, setCopied] = useState(false);
  const tabParam = params.get('tab');
  const tab: Tab = tabParam === 'replies' || tabParam === 'works' ? tabParam : 'posts';
  const query = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  const isOwnPage = me?.slug === slug;

  if (query.isPending)
    return (
      <div className="sp-column">
        <Loader full label="Завантажуємо профіль…" />
      </div>
    );

  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="sp-column">
        {missing && isOwnPage ? (
          <ErrorState
            title="Твій профіль закритий"
            text="Інші люди не бачать твоїх дописів і творів, доки профіль закритий. Відкрити його можна в налаштуваннях."
            back={{ to: '/account', label: 'До налаштувань' }}
          />
        ) : missing ? (
          <ErrorState
            title="Такої людини немає"
            text="Можливо, посилання застаріло або профіль закритий."
            back={{ to: '/people', label: 'Знайти людей' }}
          />
        ) : (
          <ErrorState
            title="Профіль не відкрився"
            onRetry={() => void query.refetch()}
            back={{ to: '/reader', label: 'До стрічки' }}
          />
        )}
      </div>
    );
  }

  const author = query.data;
  const setTab = (next: Tab) => {
    const copy = new URLSearchParams(params);
    if (next === 'posts') copy.delete('tab');
    else copy.set('tab', next);
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  const share = async () => {
    const url = window.location.origin + `/authors/${slug}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches)
        await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => {
          setCopied(false);
        }, 1600);
      }
    } catch {
      /* Closing the share sheet is not an error. */
    }
  };

  const stats: [number, string][] = [
    [author.post_count, plural(author.post_count, 'допис', 'дописи', 'дописів')],
    [author.followers, plural(author.followers, 'підписник', 'підписники', 'підписників')],
    [author.following_count, 'стежить'],
    [author.works.total, plural(author.works.total, 'твір', 'твори', 'творів')],
  ];

  return (
    <div className="sp-column profile">
      <title>{`${author.alias} (@${author.slug}) · Escapism`}</title>
      <header className="profile-head">
        <div className="profile-id">
          <h1>{author.alias}</h1>
          <p>@{author.slug}</p>
        </div>
        <Avatar name={author.alias} size="lg" />
      </header>

      <ul className="profile-stats">
        {stats.map(([value, label]) => (
          <li key={label}>
            <strong>{value}</strong> {label}
          </li>
        ))}
      </ul>

      <div className="profile-actions">
        {isOwnPage ? (
          <Link to="/account" className="sp-button is-quiet">
            <Settings aria-hidden="true" size={16} /> Редагувати профіль
          </Link>
        ) : me ? (
          <>
            <FollowButton slug={slug} following={author.following} />
            <button
              type="button"
              className="sp-button is-quiet"
              disabled={openChat.isPending}
              onClick={() => {
                openChat.mutate(slug, {
                  onSuccess: (chat) => void navigate(`/messages/${chat.id}`),
                });
              }}
            >
              <MessageCircle aria-hidden="true" size={16} /> Написати
            </button>
          </>
        ) : (
          <Link className="sp-button" to="/sign-in">
            Увійди, щоб стежити
          </Link>
        )}
        <button
          type="button"
          className="sp-button is-quiet profile-share"
          aria-label="Поділитися профілем"
          onClick={() => void share()}
        >
          <Link2 aria-hidden="true" size={16} />
          {copied ? 'Скопійовано' : null}
        </button>
      </div>

      <div className="sp-tabs" role="tablist" aria-label="Що показувати">
        {(
          [
            ['posts', 'Дописи'],
            ['replies', 'Відповіді'],
            ['works', 'Твори'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'works' ? (
        <div className="profile-works">
          <AuthorWorks slug={slug} categories={author.categories} initial={author.works} />
        </div>
      ) : me ? (
        <Posts key={tab} slug={slug} replies={tab === 'replies'} mine={isOwnPage} />
      ) : (
        <div className="sp-empty">
          <p>Дописи видно тим, хто увійшов.</p>
          <Link to="/sign-in" className="sp-button is-quiet">
            Увійти
          </Link>
        </div>
      )}
    </div>
  );
}
