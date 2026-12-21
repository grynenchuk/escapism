import { Check, Clock3, Lock, UsersRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { Button } from '@/shared/components/Button';
import { Cover } from '@/shared/components/Cover';
import { Notice } from '@/shared/components/Notice';
import { plural } from '@/shared/lib/plural';

import { useMembership } from './api';
import type { Community } from './types';

export function membersLabel(count: number): string {
  return `${String(count)} ${plural(count, 'учасник', 'учасники', 'учасників')}`;
}

/** Join, ask to join, withdraw the request or leave: whatever this person can do next. */
export function JoinButton({ community }: { community: Community }) {
  const me = useMe().data;
  const membership = useMembership(community.slug);
  const navigate = useNavigate();
  const location = useLocation();

  if (community.my_role === 'owner')
    return <p className="text-sm font-medium text-margin">Ваша спільнота</p>;

  const active = community.my_status === 'active';
  const pending = community.my_status === 'pending';
  const invited = community.my_status === 'invited';
  if (community.my_status === 'blocked')
    return <p className="text-sm text-quiet">Вам закрито доступ до спільноти.</p>;
  if (community.privacy === 'hidden' && !community.my_status) return null;
  const label = active
    ? 'Вийти'
    : pending
      ? 'Скасувати запит'
      : invited
        ? 'Прийняти запрошення'
        : community.privacy === 'private'
          ? 'Подати запит'
          : 'Приєднатися';
  return (
    <div className="grid gap-2">
      {active ? (
        <p className="flex items-center gap-1 text-sm font-medium text-margin">
          <Check aria-hidden="true" size={14} /> Ви учасник
        </p>
      ) : null}
      {pending ? (
        <p className="flex items-center gap-1 text-sm text-quiet">
          <Clock3 aria-hidden="true" size={14} /> Запит чекає на відповідь
        </p>
      ) : null}
      {invited ? (
        <>
          <p className="text-sm font-medium text-margin">Вас запрошено</p>
          <Button
            look="quiet"
            disabled={membership.isPending}
            aria-label={`Відхилити запрошення: ${community.name}`}
            onClick={() => {
              membership.mutate(false);
            }}
          >
            Відхилити
          </Button>
        </>
      ) : null}
      <Button
        look={active || pending ? 'secondary' : 'primary'}
        busy={membership.isPending}
        aria-label={`${label}: ${community.name}`}
        onClick={() => {
          if (!me) {
            const next = `${location.pathname}${location.search}`;
            void navigate(`/sign-in?${new URLSearchParams({ next }).toString()}`);
          } else membership.mutate(!active && !pending);
        }}
      >
        {label}
      </Button>
      {membership.isError ? <Notice tone="error" title={membership.error.message} /> : null}
    </div>
  );
}

/** A club as a book cover: its name on the picture, its summary as an epigraph under it. */
export function CommunityCard({ community }: { community: Community }) {
  const mine = community.my_status === 'active';
  return (
    <li className="min-w-0">
      <div className="club">
        <Cover src={community.cover_url} name={community.name} className="club-cover" />
        <div className="club-title">
          {community.category ? <small>{community.category}</small> : null}
          <h3 className="club-name">
            <Link to={`/communities/${community.slug}`}>{community.name}</Link>
          </h3>
        </div>
        <div className="club-text">
          <p className="club-summary line-clamp-3">{community.summary}</p>
          <div className="club-foot">
            <span>
              <UsersRound aria-hidden="true" size={14} /> {membersLabel(community.members_count)}
              {community.privacy !== 'public' ? (
                <>
                  <Lock aria-hidden="true" size={14} className="ms-1.5" />
                  {community.privacy === 'hidden' ? 'Прихована' : 'Приватна'}
                </>
              ) : null}
            </span>
            {/* Leaving is on the club's own page: a member's card only says that they belong. */}
            {mine ? (
              <span className="club-mine">
                <Check aria-hidden="true" size={15} />
                {community.my_role === 'owner' ? 'Твоя спільнота' : 'Ти учасник'}
              </span>
            ) : (
              <JoinButton community={community} />
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** The community's avatar, or its initial. Sits half over the cover. */
export function Emblem({ community, className }: { community: Community; className: string }) {
  const frame = `relative shrink-0 rounded-full border-3 border-paper ${className}`;
  return community.avatar_url ? (
    <img src={community.avatar_url} alt="" loading="lazy" className={`${frame} object-cover`} />
  ) : (
    <span
      aria-hidden="true"
      className={`${frame} grid place-content-center bg-raised font-display text-2xl text-margin italic`}
    >
      {community.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
