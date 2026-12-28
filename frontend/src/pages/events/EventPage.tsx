import { CalendarDays, MapPin, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import {
  imageUrl,
  useEvent,
  useChangeParticipant,
  useEventAction,
  useFavourite,
  useParticipants,
  useParticipation,
} from '@/features/events/api';
import { EventGone } from '@/features/events/EventGone';
import { EventWorks } from '@/features/events/EventWorks';
import { HighlightPanel } from '@/features/events/HighlightPanel';
import { HowToJoin } from '@/features/events/HowToJoin';
import {
  FORMAT_LABELS,
  formatPrice,
  PHASE_LABELS,
  place,
  PRIVACY_LABELS,
  TYPE_LABELS,
} from '@/features/events/labels';
import { Team, TeamInvitationBanner } from '@/features/events/TeamPanel';
import { may } from '@/features/events/team';
import { formatWhen } from '@/features/events/time';
import type { EventItem, Participation } from '@/features/events/types';
import { PersonPicker } from '@/features/people/PersonPicker';
import { SpaceFeed } from '@/features/social/SpaceFeed';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { Button, ButtonLink } from '@/shared/components/Button';
import { Cover } from '@/shared/components/Cover';
import { Loader, Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { type Tab, Tabs } from '@/shared/components/Tabs';
import { Refusal } from '@/shared/components/Refusal';

export function EventPage() {
  const { slug = '' } = useParams();
  const event = useEvent(slug);
  if (event.isPending) return <Loader full label="Відкриваємо подію…" />;
  if (event.isError) return <EventGone error={event.error} onRetry={() => void event.refetch()} />;
  return <View key={slug} event={event.data} />;
}

const COMPETITIVE: EventItem['type'][] = ['competition', 'tournament', 'hackathon'];
const LEARNING: EventItem['type'][] = ['workshop', 'educational', 'conference'];

/** Which sections an event has depends on its type, its content and on who is looking. */
function tabsFor(event: EventItem, signedIn: boolean): Tab[] {
  const gallery = event.images
    .filter((image) => image.kind === 'gallery')
    .sort((a, b) => a.position - b.position);
  const exhibition = event.type === 'exhibition';
  const about: Tab = { id: 'about', label: 'Про подію', content: <About event={event} /> };
  const tabs: Tab[] = [about];
  const [tag] = event.tags;
  if (tag && event.status !== 'draft')
    tabs.push({ id: 'works', label: 'Твори', content: <EventWorks tag={tag} /> });
  if (event.terms)
    tabs.push({
      id: 'terms',
      label: COMPETITIVE.includes(event.type)
        ? 'Регламент'
        : LEARNING.includes(event.type)
          ? 'Програма й умови'
          : 'Умови участі',
      content: <p className="max-w-prose whitespace-pre-line">{event.terms}</p>,
    });
  if (gallery.length) {
    const pictures: Tab = {
      id: 'gallery',
      label: exhibition ? 'Експозиція' : 'Галерея',
      content: <Gallery event={event} images={gallery} />,
    };
    // An exhibition is first of all its pictures.
    if (exhibition) tabs.unshift(pictures);
    else tabs.push(pictures);
  }
  if (signedIn && event.status !== 'draft')
    tabs.push({
      id: 'participants',
      label: event.type === 'conference' || exhibition ? 'Гості' : 'Учасники',
      content: <Participants event={event} />,
    });
  const staff =
    event.my_roles.some((role) => role.status === 'accepted') || event.my_permissions.length > 0;
  if (event.features.includes('discussion') && event.status !== 'draft')
    tabs.push({
      id: 'discussion',
      label: 'Обговорення',
      content: <Discussion event={event} signedIn={signedIn} staff={staff} />,
    });
  if (signedIn && (staff || event.co_communities.length > 0))
    tabs.push({ id: 'team', label: 'Команда', content: <Team event={event} /> });
  return tabs;
}

/** Participants (with a place or in the queue) and the team write; an archived event is closed. */
function Discussion({
  event,
  signedIn,
  staff,
}: {
  event: EventItem;
  signedIn: boolean;
  staff: boolean;
}) {
  const open = event.status !== 'archived';
  const takesPart = event.my_status === 'going' || event.my_status === 'waitlist' || staff;
  return (
    <SpaceFeed
      space={{ kind: 'event', slug: event.slug }}
      canWrite={signedIn && open && takesPart}
      canAnnounce={open && may(event, 'announce')}
      closedNote={
        open
          ? 'Писати тут можуть учасники події та її команда.'
          : 'Подія в архіві: нових дописів тут немає.'
      }
    />
  );
}

function View({ event }: { event: EventItem }) {
  const me = useMe().data;
  const signedIn = Boolean(me);
  const highlights =
    me?.permissions.includes('event.manage_any') &&
    event.status === 'published' &&
    event.privacy === 'public';
  return (
    <article className="mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-6 wrap-anywhere">
      <title>{`${event.title} — Escapism`}</title>
      <Cover src={event.cover_url} name={event.title} className="hero" eager>
        <p className="hero-kicker">
          {TYPE_LABELS[event.type]}
          {event.status === 'published' ? ` · ${PHASE_LABELS[event.phase]}` : ''}
        </p>
        <h1>{event.title}</h1>
        <p className="hero-facts">
          <span>
            <CalendarDays aria-hidden="true" size={16} />
            {formatWhen(event.starts_at, event.ends_at, event.timezone)}
          </span>
          <span>
            <MapPin aria-hidden="true" size={16} />
            {place(event)}
          </span>
        </p>
      </Cover>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-rule pb-6">
        <p className="max-w-prose font-reading text-quiet">{event.summary}</p>
        <Participation event={event} />
      </div>
      <TeamInvitationBanner event={event} />
      {event.tags[0] && event.status === 'published' && event.phase !== 'completed' ? (
        <HowToJoin event={event} tag={event.tags[0]} />
      ) : null}
      {(['event.edit', 'event.publish', 'event.cancel', 'event.delete'] as const).some((name) =>
        may(event, name),
      ) ? (
        <Manage event={event} />
      ) : null}
      {highlights ? <HighlightPanel slug={event.slug} /> : null}
      {event.status === 'archived' ? <Notice title="Подія в архіві" /> : null}
      {event.status === 'cancelled' ? <Notice tone="warning" title="Подію скасовано" /> : null}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Tabs label="Розділи події" tabs={tabsFor(event, signedIn)} />
        <Facts event={event} />
      </div>
    </article>
  );
}

function About({ event }: { event: EventItem }) {
  return (
    <>
      {event.description ? (
        <p className="max-w-prose whitespace-pre-line">{event.description}</p>
      ) : (
        <p className="text-quiet">Опису поки немає.</p>
      )}
      {event.tags.length ? (
        <ul aria-label="Мітки" className="flex flex-wrap gap-2 text-sm text-quiet">
          {event.tags.map((tag) => (
            <li key={tag} className="rounded-full bg-raised px-3 py-1">
              {tag}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Gallery({ event, images }: { event: EventItem; images: EventItem['images'] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
      {images.map((image, at) => (
        <li key={image.id}>
          <a href={imageUrl(event.slug, image.id)} target="_blank" rel="noreferrer">
            <img
              src={imageUrl(event.slug, image.id)}
              alt={`Фото ${String(at + 1)}`}
              loading="lazy"
              className="aspect-[4/3] w-full rounded-sm object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}

function Facts({ event }: { event: EventItem }) {
  const facts: [string, string][] = [
    ['Коли', formatWhen(event.starts_at, event.ends_at, event.timezone)],
    ['Формат', FORMAT_LABELS[event.format]],
    ...(event.format === 'online' ? [] : [['Де', place(event)] as [string, string]]),
    ['Вартість', formatPrice(event.price_minor, event.currency)],
    [
      'Місця',
      event.capacity
        ? `${String(event.participants_count)} з ${String(event.capacity)}`
        : `${String(event.participants_count)}, без обмежень`,
    ],
    ...(event.waitlist_count
      ? [['У черзі', String(event.waitlist_count)] as [string, string]]
      : []),
    ['Доступ', PRIVACY_LABELS[event.privacy]],
    ['Часовий пояс', event.timezone],
  ];
  return (
    <aside className="grid content-start gap-4 rounded-sm border border-rule p-5">
      <dl className="grid gap-3">
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt className="text-sm text-quiet">{term}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
        {/* The API sends the link only to those who may have it; only web addresses become links. */}
        {event.online_url && /^https?:\/\//i.test(event.online_url) ? (
          <div>
            <dt className="text-sm text-quiet">Посилання</dt>
            <dd>
              <a
                href={event.online_url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-margin underline"
              >
                {event.online_url}
              </a>
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-sm text-quiet">Організатор</dt>
          <dd>
            <Link
              to={`/authors/${event.organizer.slug}`}
              className="flex min-h-11 items-center gap-2 font-medium hover:text-margin"
            >
              <Avatar
                name={event.organizer.alias}
                size="sm"
                appearance={event.organizer.appearance}
              />
              {event.organizer.alias}
              <UserBadge appearance={event.organizer.appearance} />
            </Link>
          </dd>
        </div>
        {event.community ? (
          <div>
            <dt className="text-sm text-quiet">Спільнота</dt>
            <dd>
              <Link
                to={`/communities/${event.community.slug}`}
                className="font-medium hover:text-margin"
              >
                {event.community.name}
              </Link>
            </dd>
          </div>
        ) : null}
      </dl>
    </aside>
  );
}

function registrationNote(event: EventItem): string | null {
  if (event.registration_mode === 'invite') return 'Участь лише за запрошенням.';
  if (event.registration_open) return null;
  const opens = event.registration_opens_at;
  return opens && Date.parse(opens) > Date.now()
    ? `Запис відкриється: ${formatWhen(opens, null, event.timezone)}`
    : 'Запис закрито.';
}

const MY_STATUS: Record<Participation, string> = {
  going: 'Ви берете участь',
  waitlist: 'Ви в черзі. Місце перейде до вас, щойно звільниться.',
  pending: 'Ваша заявка чекає на відповідь.',
  invited: 'Вас запрошено на цю подію.',
};

const LEAVE: Record<Participation, string> = {
  going: 'Скасувати участь',
  waitlist: 'Вийти з черги',
  pending: 'Відкликати заявку',
  invited: 'Відхилити',
};

function Participation({ event }: { event: EventItem }) {
  const me = useMe().data;
  const participation = useParticipation(event.slug);
  const favourite = useFavourite(event.slug);
  const navigate = useNavigate();
  const location = useLocation();

  if (event.status === 'draft') return null;
  const signIn = () => {
    const next = `${location.pathname}${location.search}`;
    void navigate(`/sign-in?${new URLSearchParams({ next }).toString()}`);
  };
  const open = event.status === 'published' && event.phase !== 'completed';
  const status = event.my_status;
  const full = event.capacity !== null && event.participants_count >= event.capacity;
  // An invitation is accepted however registration is set up.
  const note = status === null ? registrationNote(event) : null;
  const join =
    status === 'invited'
      ? 'Прийняти запрошення'
      : status === null && !note
        ? event.registration_mode === 'approval'
          ? 'Подати заявку'
          : full
            ? 'Стати в чергу'
            : 'Взяти участь'
        : null;
  return (
    <div className="grid justify-items-start gap-2">
      {event.phase === 'completed' ? <p className="text-quiet">Подія завершилась.</p> : null}
      {open && status ? (
        <p role="status" className="font-medium text-margin">
          {MY_STATUS[status]}
        </p>
      ) : null}
      {open && note ? <p className="text-quiet">{note}</p> : null}
      {open && full && status === null && !note ? (
        <p className="text-sm text-quiet">Вільних місць немає.</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {open && join ? (
          <Button
            busy={participation.isPending}
            onClick={() => {
              if (me) participation.mutate(true);
              else signIn();
            }}
          >
            {join}
          </Button>
        ) : null}
        {open && status ? (
          <Button
            look="secondary"
            disabled={participation.isPending}
            onClick={() => {
              participation.mutate(false);
            }}
          >
            {LEAVE[status]}
          </Button>
        ) : null}
        <Button
          look="quiet"
          aria-pressed={event.is_favourite}
          disabled={favourite.isPending}
          onClick={() => {
            if (me) favourite.mutate(!event.is_favourite);
            else signIn();
          }}
        >
          <Star
            aria-hidden="true"
            size={16}
            className={event.is_favourite ? 'fill-current text-margin' : ''}
          />
          {event.is_favourite ? 'В обраному' : 'В обране'}
        </Button>
      </div>
      {participation.isError ? <Notice tone="error" title={participation.error.message} /> : null}
      {favourite.isError ? <Notice tone="error" title={favourite.error.message} /> : null}
    </div>
  );
}

const CONFIRM = {
  delete: 'Так, видалити назавжди',
  cancel: 'Так, скасувати подію',
  archive: 'Так, в архів',
};

function Manage({ event }: { event: EventItem }) {
  const action = useEventAction(event.slug);
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState<'cancel' | 'archive' | 'delete' | null>(null);
  const draft = event.status === 'draft';
  return (
    <section aria-label="Керування подією" className="grid gap-3 rounded-md bg-raised p-4">
      {draft ? (
        <p>
          <strong>Це чернетка.</strong> Її бачите лише ви: так вона виглядатиме після публікації.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {draft && may(event, 'event.publish') ? (
          <Button
            busy={action.isPending && action.variables === 'publish'}
            onClick={() => {
              action.mutate('publish');
            }}
          >
            Опублікувати
          </Button>
        ) : null}
        {may(event, 'event.edit') && event.status !== 'cancelled' && event.status !== 'archived' ? (
          <ButtonLink to={`/events/${event.slug}/edit`} look="secondary">
            Редагувати
          </ButtonLink>
        ) : null}
        {confirming ? (
          <>
            <Button
              busy={action.isPending}
              onClick={() => {
                action.mutate(confirming, {
                  onSuccess: () => {
                    setConfirming(null);
                    if (confirming === 'delete') void navigate('/events');
                  },
                });
              }}
            >
              {CONFIRM[confirming]}
            </Button>
            <Button
              look="quiet"
              onClick={() => {
                setConfirming(null);
              }}
            >
              Залишити
            </Button>
          </>
        ) : (
          <>
            {may(event, 'event.cancel') &&
            event.status === 'published' &&
            event.phase !== 'completed' ? (
              <Button
                look="quiet"
                onClick={() => {
                  setConfirming('cancel');
                }}
              >
                Скасувати подію
              </Button>
            ) : null}
            {may(event, 'event.cancel') &&
            (event.status === 'cancelled' ||
              (event.status === 'published' && event.phase === 'completed')) ? (
              <Button
                look="quiet"
                onClick={() => {
                  setConfirming('archive');
                }}
              >
                В архів
              </Button>
            ) : null}
            {may(event, 'event.delete') ? (
              <Button
                look="quiet"
                onClick={() => {
                  setConfirming('delete');
                }}
              >
                Видалити
              </Button>
            ) : null}
          </>
        )}
      </div>
      {action.isError ? <Notice tone="error" title={action.error.message} /> : null}
    </section>
  );
}

const PARTICIPANT_NOTE: Record<Participation, string> = {
  going: '',
  waitlist: 'у черзі',
  pending: 'подав заявку',
  invited: 'запрошено',
};

function Participants({ event }: { event: EventItem }) {
  const list = useParticipants(event.slug, true);
  const change = useChangeParticipant(event.slug);
  const manages = may(event, 'participants.manage') && event.status === 'published';
  return (
    <div className="grid gap-3">
      {manages ? (
        <PersonPicker
          label="Запросити людину"
          busy={change.isPending}
          onPick={(user) => {
            change.mutate({ user, invite: true });
          }}
        />
      ) : null}
      {list.isPending ? <Skeleton variant="row" /> : null}
      {list.isError ? (
        <Notice tone="error" title={list.error.message}>
          <button type="button" className="underline" onClick={() => void list.refetch()}>
            Спробувати ще раз
          </button>
        </Notice>
      ) : null}
      {list.data && !list.data.items.length ? <p className="text-quiet">Поки нікого.</p> : null}
      <ul className="grid max-w-2xl divide-y divide-rule">
        {list.data?.items.map(({ user, status }) => (
          <li key={user.slug} className="flex flex-wrap items-center gap-2 py-2">
            <Avatar name={user.alias} size="sm" appearance={user.appearance} />
            <span className="min-w-0 flex-1">
              <Link to={`/authors/${user.slug}`} className="font-medium hover:text-margin">
                {user.alias}
                <UserBadge appearance={user.appearance} />
              </Link>
              {PARTICIPANT_NOTE[status] ? (
                <small className="block text-quiet">{PARTICIPANT_NOTE[status]}</small>
              ) : null}
            </span>
            {manages && status === 'pending' ? (
              <Button
                aria-label={`Погодити: ${user.alias}`}
                disabled={change.isPending}
                onClick={() => {
                  change.mutate({ user: user.slug, approve: true });
                }}
              >
                Погодити
              </Button>
            ) : null}
            {manages && status === 'pending' ? (
              <Refusal
                name={user.alias}
                busy={change.isPending}
                onConfirm={(reason) => {
                  change.mutate({ user: user.slug, remove: true, reason });
                }}
              />
            ) : null}
            {manages && status !== 'pending' ? (
              <Button
                look="quiet"
                aria-label={`Прибрати: ${user.alias}`}
                disabled={change.isPending}
                onClick={() => {
                  change.mutate({ user: user.slug, remove: true });
                }}
              >
                Прибрати
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {change.isError ? <Notice tone="error" title={change.error.message} /> : null}
    </div>
  );
}
