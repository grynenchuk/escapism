import { Check, Clock3, Lock, UsersRound } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { Button } from '@/shared/components/Button';
import { Cover } from '@/shared/components/Cover';
import { Notice } from '@/shared/components/Notice';
import { plural } from '@/shared/lib/plural';

import { useMembership } from './api';
import type { Community } from './types';

export const COMMUNITY_GRID =
  'grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))]';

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

export function CommunityCard({ community }: { community: Community }) {
  return (
    <li className="min-w-0">
      <div className="tile">
        <Cover src={community.cover_url} name={community.name} className="aspect-[5/2]" />
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-4 wrap-anywhere">
          <Emblem community={community} className="-mt-11 size-14" />
          {community.category ? (
            <span className="text-xs font-semibold tracking-wider text-margin uppercase">
              {community.category}
            </span>
          ) : null}
          <Link
            to={`/communities/${community.slug}`}
            className="font-display text-xl leading-tight font-semibold hover:text-margin"
          >
            {community.name}
          </Link>
          <p className="line-clamp-3 text-sm text-quiet">{community.summary}</p>
          <p className="mt-auto flex flex-wrap items-center gap-3 border-t border-rule pt-3 text-sm text-quiet">
            <span className="flex items-center gap-1">
              <UsersRound aria-hidden="true" size={14} /> {membersLabel(community.members_count)}
            </span>
            {community.privacy !== 'public' ? (
              <span className="flex items-center gap-1">
                <Lock aria-hidden="true" size={14} />{' '}
                {community.privacy === 'hidden' ? 'Прихована' : 'Приватна'}
              </span>
            ) : null}
          </p>
          <JoinButton community={community} />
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
