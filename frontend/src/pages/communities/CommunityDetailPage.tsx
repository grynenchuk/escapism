import { ArrowLeft, MessagesSquare, ScrollText } from 'lucide-react';
import './community-detail.css';

import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import {
  useChangeMember,
  useCommunity,
  useCommunityImage,
  useInvite,
  useDeleteCommunity,
  useMembers,
  useUpdateCommunity,
} from '@/features/communities/api';
import { Emblem, JoinButton, membersLabel } from '@/features/communities/CommunityCard';
import { CommunityForm } from '@/features/communities/CommunityForm';
import type { Community, Member, MemberStatus, MemberUpdate } from '@/features/communities/types';
import { useEvents } from '@/features/events/api';
import { useEventInvitations, useTeamAction } from '@/features/events/team';
import type { EventItem } from '@/features/events/types';
import { EVENT_GRID, EventCard } from '@/features/events/EventCard';
import { PersonPicker } from '@/features/people/PersonPicker';
import { SpaceFeed } from '@/features/social/SpaceFeed';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { useMe } from '@/features/auth/session';
import { awaited, useStories } from '@/features/stories/api';
import { StoryStrip } from '@/features/stories/StoryStrip';
import { ApiError } from '@/shared/api/errors';
import { Button, ButtonLink } from '@/shared/components/Button';
import { Cover } from '@/shared/components/Cover';
import { ErrorState } from '@/shared/components/ErrorState';
import { ImageSlot } from '@/shared/components/ImageSlot';
import { Empty, Listing } from '@/shared/components/Listing';
import { Loader, Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { type Tab, Tabs } from '@/shared/components/Tabs';
import { Refusal } from '@/shared/components/Refusal';

export function CommunityDetailPage() {
  const { slug = '' } = useParams();
  const community = useCommunity(slug);
  // Asked for together with the community, not after it.
  const stories = useStories({ community: slug }, Boolean(useMe().data));
  if (community.isPending || (community.isSuccess && awaited(stories)))
    return <Loader full label="Відкриваємо спільноту…" />;
  if (community.isError) {
    const gone = community.error instanceof ApiError && community.error.status === 404;
    return gone ? (
      <Empty title="Такої спільноти немає">
        <p>Можливо, її видалили або вона прихована.</p>
        <ButtonLink to="/community" look="secondary">
          До спільнот
        </ButtonLink>
      </Empty>
    ) : (
      <ErrorState
        title="Спільнота не завантажилась"
        text={community.error.message}
        onRetry={() => void community.refetch()}
        back={{ to: '/community', label: 'До спільнот' }}
      />
    );
  }
  return <View key={slug} community={community.data} />;
}

function View({ community }: { community: Community }) {
  const active = community.my_status === 'active';
  const role = active ? community.my_role : null;
  const manages = role === 'owner' || role === 'admin';
  const moderates = manages || role === 'moderator';
  const owner = community.my_role === 'owner';
  const hidden = community.privacy !== 'public' && !active;
  const { category } = community;
  // The rubric over the name already says the category; the summary often opens the description.
  const tags = community.tags.filter((tag) => tag.toLowerCase() !== category.toLowerCase());
  const tabs: Tab[] = [];
  if (!hidden)
    tabs.push({
      id: 'posts',
      label: 'Дописи',
      content: (
        <SpaceFeed
          space={{ kind: 'community', slug: community.slug }}
          canWrite={active}
          canAnnounce={moderates}
          closedNote="Писати тут можуть учасники спільноти."
        />
      ),
    });
  tabs.push({
    id: 'events',
    label: 'Події',
    content: <Events community={community} hidden={hidden} manages={manages} />,
  });
  if (!hidden)
    tabs.push({
      id: 'members',
      label: 'Учасники',
      content: (
        <>
          <Members community={community} status="active" />
          {moderates ? <Members community={community} status="blocked" /> : null}
        </>
      ),
    });
  if (manages)
    tabs.push({
      id: 'manage',
      label: 'Керування',
      content: (
        <>
          <Invitations community={community} />
          <Settings community={community} owner={owner} />
        </>
      ),
    });
  return (
    <div className="mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-6 wrap-anywhere">
      <title>{`${community.name} — Escapism`}</title>
      <Link
        to="/community"
        className="inline-flex min-h-11 items-center gap-2 justify-self-start font-medium text-margin"
      >
        <ArrowLeft aria-hidden="true" size={18} /> До спільнот
      </Link>
      <header className="cd-head">
        <Cover src={community.cover_url} name={community.name} className="cd-cover" eager />
        <div className="cd-who">
          <Emblem community={community} className="cd-emblem" />
          <div className="cd-name">
            <h1>{community.name}</h1>
            <p>
              {category ? <span>{category}</span> : null}
              <span>{membersLabel(community.members_count)}</span>
              <span>{PRIVACY[community.privacy]}</span>
            </p>
          </div>
          <div className="cd-actions">
            {active ? (
              <ButtonLink to={`/messages/c/${community.slug}`} className="cd-chat-link">
                <MessagesSquare aria-hidden="true" size={16} /> Чат і гілки
              </ButtonLink>
            ) : null}
            <JoinButton community={community} />
          </div>
        </div>
      </header>

      {/* What waits for an answer comes first, whichever tab is open. */}
      {moderates ? <Members community={community} status="pending" /> : null}
      {manages ? <CoHosting community={community} /> : null}

      {hidden ? null : <StoryStrip community={community} canAdd={moderates} />}

      <div className="cd-body">
        <About community={community} tags={tags} />
        <Tabs label="Розділи спільноти" tabs={tabs} />
      </div>
    </div>
  );
}

/** What the community is and how it lives: beside the tabs on a wide screen, folded above on a phone. */
function About({ community, tags }: { community: Community; tags: string[] }) {
  const [open, setOpen] = useState(false);
  const summary = community.summary.trim();
  const description = community.description.trim();
  // Descriptions often begin with the summary itself; it is not said twice.
  const rest = description.startsWith(summary)
    ? description.slice(summary.length).trim()
    : description;
  const more = Boolean(rest || community.rules || tags.length);
  // One rule to a line; numbers the writer typed give way to the drawn ones.
  const rules = community.rules
    .split('\n')
    .map((line) => line.replace(/^\s*(\d+[.)]|[-•*])\s+/, '').trim())
    .filter(Boolean);
  return (
    <aside aria-label="Про спільноту" className="cd-about" data-open={open || undefined}>
      <p className="cd-summary">{summary || 'Опису поки немає.'}</p>
      {more ? (
        <button
          type="button"
          className="cd-about-toggle"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? 'Згорнути' : community.rules ? 'Опис і правила' : 'Докладніше'}
        </button>
      ) : null}
      {more ? (
        <div className="cd-about-more">
          {rest ? <p className="whitespace-pre-line">{rest}</p> : null}
          {rules.length ? (
            <section className="cd-rules">
              <h2>
                <ScrollText aria-hidden="true" size={16} /> Правила
              </h2>
              <ol>
                {rules.map((rule, at) => (
                  <li key={at}>{rule}</li>
                ))}
              </ol>
            </section>
          ) : null}
          {tags.length ? (
            <ul aria-label="Мітки" className="cd-tags">
              {tags.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}

function Events({
  community,
  hidden,
  manages,
}: {
  community: Community;
  hidden: boolean;
  manages: boolean;
}) {
  const events = useEvents({ community: community.slug });
  return (
    <>
      {manages ? (
        <ButtonLink
          to={`/events/new?community=${community.slug}`}
          look="secondary"
          className="justify-self-start"
        >
          Створити подію
        </ButtonLink>
      ) : null}
      <Listing
        query={events}
        className={EVENT_GRID}
        empty={
          <Empty title="Подій поки немає">
            {hidden ? <p>Події для своїх побачать лише учасники.</p> : null}
          </Empty>
        }
      >
        {(event) => <EventCard key={event.id} event={event} />}
      </Listing>
    </>
  );
}

/** Events that ask this community to run them too. */
function CoHosting({ community }: { community: Community }) {
  const invitations = useEventInvitations(community.slug);
  if (!invitations.data?.length) return null;
  return (
    <section aria-label="Запрошення на події" className="grid gap-3">
      <h2 className="text-heading">Запрошення на події</h2>
      <ul className="grid max-w-2xl divide-y divide-rule">
        {invitations.data.map((event) => (
          <CoHostingRow key={event.id} community={community.slug} event={event} />
        ))}
      </ul>
    </section>
  );
}

function CoHostingRow({ community, event }: { community: string; event: EventItem }) {
  const action = useTeamAction(event.slug);
  const answer = (add: boolean) => {
    action.mutate({ type: 'community', community, add });
  };
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <Link to={`/events/${event.slug}`} className="min-w-0 flex-1 font-medium hover:text-margin">
        {event.title}
      </Link>
      <Button
        disabled={action.isPending}
        aria-label={`Прийняти: ${event.title}`}
        onClick={() => {
          answer(true);
        }}
      >
        Прийняти
      </Button>
      <Button
        look="quiet"
        disabled={action.isPending}
        aria-label={`Відхилити: ${event.title}`}
        onClick={() => {
          answer(false);
        }}
      >
        Відхилити
      </Button>
      {action.isError ? <Notice tone="error" title={action.error.message} /> : null}
    </li>
  );
}

const PRIVACY = {
  public: 'Відкрита спільнота',
  private: 'Приватна спільнота',
  hidden: 'Прихована спільнота',
};

const ROLE_LABELS = {
  owner: 'Власник',
  admin: 'Адміністратор',
  moderator: 'Модератор',
  member: 'Учасник',
};

const LIST_TITLES = {
  active: 'Учасники',
  pending: 'Запити на вступ',
  invited: 'Запрошені',
  blocked: 'Заблоковані',
};

function Invitations({ community }: { community: Community }) {
  const invite = useInvite(community.slug);
  return (
    <section aria-label="Запрошення" className="grid gap-3">
      <h2 className="text-heading">Запрошення</h2>
      <PersonPicker label="Запросити людину" busy={invite.isPending} onPick={invite.mutate} />
      {invite.isSuccess ? <Notice tone="success" title="Запрошення надіслано" /> : null}
      {invite.isError ? <Notice tone="error" title={invite.error.message} /> : null}
      <Members community={community} status="invited" />
    </section>
  );
}

function Members({ community, status }: { community: Community; status: MemberStatus }) {
  const members = useMembers(community.slug, status);
  const change = useChangeMember(community.slug);
  const id = `members-${status}`;
  const role = community.my_status === 'active' ? community.my_role : null;
  const owner = role === 'owner';
  // Owners and administrators deal with anyone below them; moderators with ordinary members.
  const removable = (member: Member) =>
    member.role !== 'owner' &&
    (owner ||
      (role === 'admin' && member.role !== 'admin') ||
      (role === 'moderator' && member.role === 'member'));

  if (status !== 'active' && !members.isError && !members.data?.items.length) return null;
  return (
    <section aria-labelledby={id} className="grid gap-3">
      <h2 id={id} className="text-heading">
        {LIST_TITLES[status]}
      </h2>
      {members.isPending ? <Skeleton variant="row" /> : null}
      {members.isError ? (
        <Notice tone="error" title={members.error.message}>
          <button type="button" className="underline" onClick={() => void members.refetch()}>
            Спробувати ще раз
          </button>
        </Notice>
      ) : null}
      <ul className="grid max-w-2xl divide-y divide-rule">
        {members.data?.items.map((member) => {
          const { slug, alias, appearance } = member.user;
          const removeLabel =
            status === 'blocked'
              ? 'Розблокувати'
              : status === 'invited'
                ? 'Відкликати'
                : 'Прибрати';
          return (
            <li key={slug} className="flex flex-wrap items-center gap-2 py-2">
              <Avatar name={alias} size="sm" appearance={appearance} />
              <span className="min-w-0 flex-1">
                <Link to={`/authors/${slug}`} className="font-medium hover:text-margin">
                  {alias}
                  <UserBadge appearance={appearance} />
                </Link>
                {status === 'active' && !(owner && member.role !== 'owner') ? (
                  <small className="block text-quiet">{ROLE_LABELS[member.role]}</small>
                ) : null}
              </span>
              {status === 'pending' ? (
                <Button
                  aria-label={`Погодити: ${alias}`}
                  disabled={change.isPending}
                  onClick={() => {
                    change.mutate({ user: slug, status: 'active' });
                  }}
                >
                  Погодити
                </Button>
              ) : null}
              {status === 'active' && owner && member.role !== 'owner' ? (
                <select
                  aria-label={`Роль: ${alias}`}
                  className="min-h-11 rounded-sm border border-field bg-paper px-2"
                  value={member.role}
                  disabled={change.isPending}
                  onChange={(event) => {
                    change.mutate({ user: slug, role: event.target.value as MemberUpdate['role'] });
                  }}
                >
                  <option value="member">{ROLE_LABELS.member}</option>
                  <option value="moderator">{ROLE_LABELS.moderator}</option>
                  <option value="admin">{ROLE_LABELS.admin}</option>
                </select>
              ) : null}
              {removable(member) && status === 'pending' ? (
                <Refusal
                  name={alias}
                  busy={change.isPending}
                  onConfirm={(reason) => {
                    change.mutate({ user: slug, remove: true, reason });
                  }}
                />
              ) : null}
              {removable(member) && status !== 'pending' ? (
                <>
                  <Button
                    look="secondary"
                    disabled={change.isPending}
                    aria-label={`${removeLabel}: ${alias}`}
                    onClick={() => {
                      change.mutate({ user: slug, remove: true });
                    }}
                  >
                    {removeLabel}
                  </Button>
                  {status === 'active' ? (
                    <Button
                      look="quiet"
                      disabled={change.isPending}
                      aria-label={`Заблокувати: ${alias}`}
                      onClick={() => {
                        change.mutate({ user: slug, status: 'blocked' });
                      }}
                    >
                      Заблокувати
                    </Button>
                  ) : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {change.isError ? <Notice tone="error" title={change.error.message} /> : null}
    </section>
  );
}

function Settings({ community, owner }: { community: Community; owner: boolean }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const update = useUpdateCommunity(community.slug);
  const remove = useDeleteCommunity(community.slug);
  const navigate = useNavigate();
  const { name, summary, description, category, privacy, tags, rules, language } = community;
  return (
    <section aria-labelledby="community-settings" className="grid gap-3">
      <h2 id="community-settings" className="text-heading">
        Керування
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button
          look="secondary"
          aria-expanded={editing}
          onClick={() => {
            setEditing((value) => !value);
          }}
        >
          Редагувати спільноту
        </Button>
        {!owner ? null : confirming ? (
          <>
            <Button
              busy={remove.isPending}
              onClick={() => {
                remove.mutate(undefined, { onSuccess: () => void navigate('/community') });
              }}
            >
              Так, видалити назавжди
            </Button>
            <Button
              look="quiet"
              onClick={() => {
                setConfirming(false);
              }}
            >
              Залишити
            </Button>
          </>
        ) : (
          <Button
            look="quiet"
            onClick={() => {
              setConfirming(true);
            }}
          >
            Видалити спільноту
          </Button>
        )}
      </div>
      {remove.isError ? <Notice tone="error" title={remove.error.message} /> : null}
      <CommunityImages community={community} />
      {editing ? (
        <CommunityForm
          initial={{ name, summary, description, category, privacy, tags, rules, language }}
          submitLabel="Зберегти зміни"
          lockPrivacy={!owner}
          busy={update.isPending}
          error={update.error}
          onSubmit={(body) => {
            update.mutate(body, {
              onSuccess: () => {
                setEditing(false);
              },
            });
          }}
        />
      ) : null}
    </section>
  );
}

function CommunityImages({ community }: { community: Community }) {
  const { upload, remove } = useCommunityImage(community.slug);
  const slots = [
    { kind: 'avatar', title: 'Аватар', action: 'Змінити аватар', url: community.avatar_url },
    { kind: 'cover', title: 'Обкладинка', action: 'Змінити обкладинку', url: community.cover_url },
  ] as const;
  return (
    <div className="grid gap-4">
      {slots.map(({ kind, title, action, url }) => (
        <ImageSlot
          key={kind}
          title={title}
          action={action}
          alt={title}
          images={url ? [{ id: kind, url }] : []}
          onUpload={(file) => upload.mutateAsync({ file, kind })}
          onRemove={() => {
            remove.mutate(kind);
          }}
          removing={remove.isPending}
        />
      ))}
      {remove.isError ? <Notice tone="error" title={remove.error.message} /> : null}
    </div>
  );
}
