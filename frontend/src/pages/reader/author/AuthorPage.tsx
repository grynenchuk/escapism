import '@/features/social/social.css';
import '@/pages/reader/reader.css';
import './profile.css';

import { useQuery } from '@tanstack/react-query';
import {
  Award as Medal,
  BookOpen,
  Check,
  ExternalLink,
  Link2,
  type LucideIcon,
  Megaphone,
  MessageCircle,
  PenLine,
  Repeat2,
  Reply,
  Swords,
  Trophy,
  UserRoundPen,
} from 'lucide-react';
import { type CSSProperties, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { AwardsBadges } from '@/features/contests/AwardsBadges';
import { QualificationLine, useQualifications } from '@/features/contests/QualificationLine';
import { useAwards } from '@/features/contests/api';
import { useMe } from '@/features/auth/session';
import { ReportButton } from '@/features/feedback/ReportButton';
import { FollowButton } from '@/features/follows/FollowButton';
import { HonoursSections } from '@/features/honours/HonoursSections';
import { PromoteWorks } from '@/features/premium/PromoteWorks';
import { useHonours } from '@/features/honours/api';
import { ProfileSummary } from '@/features/honours/ProfileSummary';
import { useDesigns } from '@/features/economy/api';
import { Bookplate, coverStyle, dress, UserBadge } from '@/features/economy/Cosmetics';
import { Emblem } from '@/features/economy/Emblem';
import { hue, initials, Photo } from '@/features/shell/AppShell';
import { awaited, useStories } from '@/features/stories/api';
import { byOwner, opening } from '@/features/stories/group';
import { StoryViewer } from '@/features/stories/StoryViewer';
import { FeedList } from '@/features/social/FeedList';
import { useAuthorPosts, useOpenConversation } from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/components/ErrorState';
import { useLate } from '@/shared/components/Late';
import { Loader } from '@/shared/components/Loader';
import { plural } from '@/shared/lib/plural';
import { shareLink } from '@/shared/lib/shareLink';

import { AuthorReposts } from './AuthorReposts';
import { AuthorWorks } from './AuthorWorks';
import { AboutFields, EditActions, NameFields, OwnPortrait, useProfileEdit } from './ProfileEdit';

type Tab = 'works' | 'reposts' | 'honours' | 'discussions' | 'replies';

const TABS: [Tab, string, LucideIcon][] = [
  ['works', 'Твори', BookOpen],
  ['reposts', 'Поширене', Repeat2],
  ['honours', 'Відзнаки', Medal],
  ['discussions', 'Обговорення', MessageCircle],
  ['replies', 'Відповіді', Reply],
];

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
 * An author's page, laid out like a social profile: a cover in their colour, the portrait with its
 * story ring, the numbers, a few lines like an epigraph, then their work as a grid of leaves.
 */
export function AuthorPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const me = useMe().data;
  const designs = useDesigns();
  const navigate = useNavigate();
  const openChat = useOpenConversation();
  const [copied, setCopied] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  // Their own stories; those they made for communities are shown by the community.
  const stories = useStories({ author: slug }, Boolean(me));
  const tabParam = params.get('tab');
  const tab: Tab = TABS.find(([id]) => id === tabParam)?.[0] ?? 'works';
  const query = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });
  // What stands beside the name besides the essential: asked for together with it, never waited for.
  const beside = [useQualifications(slug), useHonours(slug), useAwards(slug)];
  const isOwnPage = me?.slug === slug;
  const [changing, setChanging] = useState(false);
  const edit = useProfileEdit(() => {
    setChanging(false);
  });
  const editing = isOwnPage && changing;

  const waiting = query.isPending || (query.isSuccess && awaited(stories));
  const hero = useRef<HTMLElement>(null);
  const extras = useLate(
    beside.every((one) => !one.isPending),
    hero,
    !waiting,
  );

  // `isPending` is a part of `waiting`; it is named again to tell the types that the data is there.
  if (waiting || query.isPending)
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
        ) : missing && query.error instanceof ApiError && query.error.code === 'profile_closed' ? (
          <ErrorState
            title="Профіль закритий"
            text="Ця людина ще не відкрила свою сторінку для інших."
            back={{ to: '/read', label: 'До каталогу' }}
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
  // Nobody needs a door to an empty room, except the one who may fill it.
  const tabs = TABS.filter(
    ([id]) => id !== 'reposts' || isOwnPage || tab === id || author.repost_count > 0,
  );
  const setTab = (next: Tab) => {
    const copy = new URLSearchParams(params);
    if (next === 'works') copy.delete('tab');
    else copy.set('tab', next);
    copy.delete('award');
    // A tab is a place: Back returns to the previous one.
    setParams(copy, { preventScrollReset: true });
  };
  // In the address, so other pages can lead straight to the choice.
  const setPromoting = (open: boolean) => {
    const copy = new URLSearchParams(params);
    if (open) copy.set('promote', '1');
    else copy.delete('promote');
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  const share = async () => {
    const url = `${window.location.origin}/authors/${slug}`;
    if (!(await shareLink(url))) return;
    setCopied(true);
    window.setTimeout(() => {
      setCopied(false);
    }, 1600);
  };

  const dressed = dress(designs, author.appearance);
  const worn = author.appearance['cover'];
  const cover = coverStyle(worn ? designs?.get(worn) : undefined);
  const plate = designs?.get(author.appearance['bookplate'] ?? '');

  const own = stories.data ?? [];
  // The server gives the newest first; they are watched in the order they were posted.
  const first = opening(byOwner(own)[0] ?? [])?.id;
  const portrait = (preview: string | null = null) => (
    <span className={`ap-avatar ${dressed.className}`} style={dressed.style} aria-hidden="true">
      {preview ? (
        <img className="feed-avatar-photo" src={preview} alt="" />
      ) : author.appearance['photo'] ? (
        <Photo id={author.appearance['photo']} letters={initials(author.alias)} first />
      ) : dressed.emblem ? (
        <Emblem {...dressed.emblem} />
      ) : dressed.Icon ? (
        <dressed.Icon size="55%" />
      ) : (
        initials(author.alias)
      )}
    </span>
  );

  const stats: [number, string][] = [
    [author.works.total, plural(author.works.total, 'твір', 'твори', 'творів')],
    [author.followers, plural(author.followers, 'підписник', 'підписники', 'підписників')],
    [author.following_count, plural(author.following_count, 'підписка', 'підписки', 'підписок')],
    [author.post_count, plural(author.post_count, 'обговорення', 'обговорення', 'обговорень')],
  ];

  return (
    <div className="ap" style={{ '--h': hue(author.alias) } as CSSProperties}>
      <title>{`${author.alias} — Escapism`}</title>
      <meta
        name="description"
        content={author.bio || `Твори та обговорення автора ${author.alias} на Escapism.`}
      />

      <header ref={hero} className="ap-hero">
        <div className="ap-cover" aria-hidden="true" style={cover}>
          {cover ? null : <span>{initials(author.alias)}</span>}
        </div>
        <button
          type="button"
          className="ap-share"
          aria-label={copied ? 'Посилання скопійовано' : 'Поділитися сторінкою автора'}
          onClick={() => void share()}
        >
          {copied ? <Check aria-hidden="true" size={18} /> : <Link2 aria-hidden="true" size={18} />}
        </button>
        <div className="ap-person">
          {/* With a story up, the ring lights up and the portrait opens it. */}
          {isOwnPage ? (
            <OwnPortrait
              me={me}
              editing={editing}
              portrait={portrait}
              onStories={
                first
                  ? () => {
                      setViewing(first);
                    }
                  : undefined
              }
            />
          ) : own.length ? (
            <button
              type="button"
              className="ap-ring has-story"
              aria-label={`Історії автора ${author.alias}`}
              onClick={() => {
                setViewing(first ?? null);
              }}
            >
              {portrait()}
            </button>
          ) : (
            <span className="ap-ring">{portrait()}</span>
          )}
          {author.online ? (
            <span
              className="ap-online"
              role="img"
              aria-label="Зараз на сайті"
              title="Зараз на сайті"
            />
          ) : null}
          {editing ? edit.form : null}
          <div className="ap-name">
            {editing ? <NameFields me={me} save={edit.save} /> : null}
            <h1 className={editing ? 'sr-only' : undefined}>
              {author.alias}
              <UserBadge appearance={author.appearance} size={32} />
            </h1>
            {editing ? null : (
              <>
                <p className="ap-handle">@{author.slug}</p>
                {extras ? <QualificationLine slug={slug} /> : null}
              </>
            )}
          </div>
          {editing ? (
            <EditActions
              save={edit.save}
              onCancel={() => {
                edit.save.reset();
                setChanging(false);
              }}
            />
          ) : (
            <div className={`ap-actions ${isOwnPage ? 'is-own' : ''}`}>
              {isOwnPage ? (
                <>
                  {me.permissions.includes('work.create') ? (
                    <Link to="/author" className="sp-button">
                      <PenLine aria-hidden="true" size={18} /> <span>Написати</span>
                    </Link>
                  ) : null}
                  {author.works.total ? (
                    <button
                      type="button"
                      className="sp-button is-quiet"
                      onClick={() => {
                        setPromoting(true);
                      }}
                    >
                      <Megaphone aria-hidden="true" size={18} /> <span>Просунути</span>
                    </button>
                  ) : null}
                  <Link to="/contests/new" className="sp-button is-quiet">
                    <Trophy aria-hidden="true" size={18} /> <span>Конкурс</span>
                  </Link>
                  <button
                    type="button"
                    className="sp-button is-quiet"
                    aria-label="Редагувати профіль"
                    onClick={() => {
                      setChanging(true);
                    }}
                  >
                    <UserRoundPen aria-hidden="true" size={18} /> <span>Редагувати</span>
                  </button>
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
                  <Link to={`/duels?opponent=${slug}`} className="sp-button is-quiet">
                    <Swords aria-hidden="true" size={16} /> Дуель
                  </Link>
                  <ReportButton
                    targetType="profile"
                    target={slug}
                    label="Поскаржитись на профіль"
                    className="sp-button is-quiet"
                  />
                </>
              ) : (
                <Link className="sp-button" to="/sign-in">
                  Увійди, щоб дружити
                </Link>
              )}
            </div>
          )}
          <dl className="ap-stats">
            {stats.map(([value, label]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="ap-about">
            {editing ? (
              <AboutFields me={me} save={edit.save} />
            ) : (
              <>
                {author.bio ? (
                  <p className="ap-bio">{author.bio}</p>
                ) : isOwnPage ? (
                  <button
                    type="button"
                    className="ap-bio-add"
                    onClick={() => {
                      setChanging(true);
                    }}
                  >
                    <PenLine aria-hidden="true" size={16} /> Додай епіграф: кілька рядків про себе
                  </button>
                ) : null}
                {author.social_url ? (
                  <a
                    className="ap-social"
                    href={author.social_url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                  >
                    <ExternalLink aria-hidden="true" size={16} />
                    <span>{author.social_url.replace(/^https?:\/\/(www\.)?|\/$/g, '')}</span>
                  </a>
                ) : null}
                {extras ? <ProfileSummary slug={slug} /> : null}
              </>
            )}
          </div>
          {extras ? <AwardsBadges slug={slug} /> : null}
        </div>
      </header>
      {isOwnPage && params.has('promote') ? (
        <PromoteWorks
          slug={slug}
          onClose={() => {
            setPromoting(false);
          }}
        />
      ) : null}
      {viewing ? (
        <StoryViewer
          stories={own}
          start={viewing}
          onClose={() => {
            setViewing(null);
          }}
        />
      ) : null}

      {plate ? (
        <p className="ap-divider">
          <Bookplate design={plate} name={author.alias} />
        </p>
      ) : (
        <p className="ap-divider" aria-hidden="true">
          ⁂
        </p>
      )}

      <section className="ap-main" aria-label="Творчість">
        <nav className="sp-tabs ap-tabs" aria-label="Розділи сторінки автора">
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => {
                setTab(id);
              }}
            >
              <span>
                <Icon aria-hidden="true" size={17} /> {label}
              </span>
            </button>
          ))}
        </nav>

        {tab === 'works' ? (
          <AuthorWorks slug={slug} categories={author.categories} initial={author.works} />
        ) : tab === 'reposts' ? (
          <AuthorReposts slug={slug} mine={isOwnPage} />
        ) : tab === 'honours' ? (
          <HonoursSections slug={slug} />
        ) : (
          <div className="ap-feed">
            <Conversations key={tab} slug={slug} replies={tab === 'replies'} />
          </div>
        )}
      </section>
    </div>
  );
}
