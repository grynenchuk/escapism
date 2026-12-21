import '@/features/social/social.css';
import '@/pages/reader/reader.css';
import './author.css';
import './profile.css';

import { useQuery } from '@tanstack/react-query';
import { Check, Link2, MessageCircle, Settings, Trophy } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { AwardsBadges } from '@/features/contests/AwardsBadges';
import { useMe } from '@/features/auth/session';
import { FollowButton } from '@/features/follows/FollowButton';
import { useDesigns } from '@/features/economy/api';
import { coverStyle, dress, UserBadge } from '@/features/economy/Cosmetics';
import { hue, initials } from '@/features/shell/AppShell';
import { FeedList } from '@/features/social/FeedList';
import { useAuthorPosts, useOpenConversation } from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

import { AuthorWorks } from './AuthorWorks';

type Tab = 'works' | 'discussions' | 'replies';

const TABS: [Tab, string][] = [
  ['works', 'Твори'],
  ['discussions', 'Обговорення'],
  ['replies', 'Відповіді'],
];

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function Conversations({ slug, replies }: { slug: string; replies: boolean }) {
  const query = useAuthorPosts(slug, replies);
  return (
    <FeedList
      query={query}
      empty={
        <div className="sp-empty">
          <MessageCircle aria-hidden="true" size={36} />
          <p>
            {replies
              ? 'Відповідей в обговореннях поки немає.'
              : 'Коментарі до творів і відкриті теми з’являться тут.'}
          </p>
        </div>
      }
    />
  );
}

/**
 * An author's page: a cover in their colour with the person and the actions, then what is known about
 * them (a few lines, the numbers, prizes) beside their work.
 */
export function AuthorPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const me = useMe().data;
  const designs = useDesigns();
  const navigate = useNavigate();
  const openChat = useOpenConversation();
  const [copied, setCopied] = useState(false);
  const tabParam = params.get('tab');
  const tab: Tab = tabParam === 'discussions' || tabParam === 'replies' ? tabParam : 'works';
  const query = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  const isOwnPage = me?.slug === slug;

  if (query.isPending)
    return (
      <div className="ap">
        <Loader full label="Завантажуємо сторінку автора…" />
      </div>
    );

  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="ap ap-narrow">
        {missing && isOwnPage ? (
          <ErrorState
            title="Твоя сторінка закрита"
            text="Інші не бачать твоїх творів і коментарів, доки профіль закритий. Відкрити його можна в налаштуваннях."
            back={{ to: '/account', label: 'До налаштувань' }}
          />
        ) : missing ? (
          <ErrorState
            title="Такого автора немає"
            text="Можливо, посилання застаріло або профіль закритий."
            back={{ to: '/read', label: 'До каталогу' }}
          />
        ) : (
          <ErrorState
            title="Сторінка автора не відкрилась"
            onRetry={() => void query.refetch()}
            back={{ to: '/read', label: 'До каталогу' }}
          />
        )}
      </div>
    );
  }

  const author = query.data;
  const setTab = (next: Tab) => {
    const copy = new URLSearchParams(params);
    if (next === 'works') copy.delete('tab');
    else copy.set('tab', next);
    // A tab is a place: Back returns to the previous one.
    setParams(copy, { preventScrollReset: true });
  };
  const share = async () => {
    const url = `${window.location.origin}/authors/${slug}`;
    try {
      if (matchMedia('(pointer: coarse)').matches) await navigator.share({ url });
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

  const dressed = dress(designs, author.appearance);
  const worn = author.appearance['cover'];
  const cover = coverStyle(worn ? designs?.get(worn) : undefined);

  const stats: [number, string][] = [
    [author.works.total, plural(author.works.total, 'твір', 'твори', 'творів')],
    [author.followers, plural(author.followers, 'підписник', 'підписники', 'підписників')],
    [author.following_count, 'підписок'],
    [author.post_count, plural(author.post_count, 'обговорення', 'обговорення', 'обговорень')],
  ];

  return (
    <div className="ap" style={{ '--h': hue(author.alias) } as CSSProperties}>
      <title>{`${author.alias} — Escapism`}</title>
      <meta
        name="description"
        content={author.bio || `Твори та обговорення автора ${author.alias} на Escapism.`}
      />

      <header className="ap-hero">
        <div className="ap-cover" aria-hidden="true" style={cover}>
          <span>{initials(author.alias)}</span>
        </div>
        <div className="ap-person">
          <span
            className={`ap-avatar ${dressed.className}`}
            style={dressed.style}
            aria-hidden="true"
          >
            {dressed.Icon ? <dressed.Icon size="55%" /> : initials(author.alias)}
          </span>
          <div className="ap-name">
            <p className="ap-kicker">Автор</p>
            <h1>
              {author.alias}
              <UserBadge appearance={author.appearance} size={24} />
            </h1>
            <p className="ap-handle">@{author.slug}</p>
          </div>
          <div className="ap-actions">
            {isOwnPage ? (
              <>
                <Link to="/account" className="sp-button is-quiet">
                  <Settings aria-hidden="true" size={16} /> Редагувати профіль
                </Link>
                <Link to="/contests/new" className="sp-button is-quiet">
                  <Trophy aria-hidden="true" size={16} /> Створити конкурс
                </Link>
              </>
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
              className="sp-button is-quiet ap-share"
              aria-label={copied ? 'Посилання скопійовано' : 'Поділитися сторінкою автора'}
              onClick={() => void share()}
            >
              {copied ? (
                <Check aria-hidden="true" size={16} />
              ) : (
                <Link2 aria-hidden="true" size={16} />
              )}
            </button>
          </div>
        </div>
      </header>

      <div className="ap-layout">
        <aside className="ap-about" aria-label="Про автора">
          {author.bio ? (
            <p className="ap-bio">{author.bio}</p>
          ) : isOwnPage ? (
            <p className="ap-bio is-empty">
              <Link to="/account">Додай кілька рядків про себе</Link> — читачам цікаво, хто пише.
            </p>
          ) : null}

          <dl className="ap-stats">
            {stats.map(([value, label]) => (
              <div key={label}>
                <dd>{value}</dd>
                <dt>{label}</dt>
              </div>
            ))}
          </dl>

          <AwardsBadges slug={slug} />
        </aside>

        <section className="ap-main" aria-label="Творчість">
          <nav className="sp-tabs ap-tabs" aria-label="Розділи сторінки автора">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-current={tab === id ? 'page' : undefined}
                onClick={() => {
                  setTab(id);
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          {tab === 'works' ? (
            <AuthorWorks slug={slug} categories={author.categories} initial={author.works} />
          ) : (
            <div className="ap-feed">
              <Conversations key={tab} slug={slug} replies={tab === 'replies'} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
