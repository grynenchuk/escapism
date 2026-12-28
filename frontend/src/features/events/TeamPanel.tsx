import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { PersonPicker } from '@/features/people/PersonPicker';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';
import { Button } from '@/shared/components/Button';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { askConfirm } from '@/shared/popups/popups';

import {
  delegatable,
  type EventPermission,
  may,
  PERMISSION_LABELS,
  ROLE_LABELS,
  SCOPE_LABELS,
  SCOPED,
  standsOver,
  type TeamMember,
  type TeamRole,
  type TeamScope,
  useTeam,
  useTeamAction,
  useTeamLog,
} from './team';
import type { EventItem } from './types';

const ROLES = Object.keys(ROLE_LABELS) as TeamRole[];
const SCOPES = Object.keys(SCOPE_LABELS) as TeamScope[];
const FIELD = 'min-h-11 rounded-sm border border-field bg-paper px-2';
const CHECK = 'flex min-h-11 items-center gap-2';

/** Asks the invited person to accept or decline each role they were offered. */
export function TeamInvitationBanner({ event }: { event: EventItem }) {
  const action = useTeamAction(event.slug);
  const offered = event.my_roles.filter((role) => role.status === 'invited');
  if (!offered.length) return null;
  return (
    <section aria-label="Запрошення в команду" className="grid gap-3 rounded-md bg-raised p-4">
      {offered.map(({ role }) => (
        <div key={role} className="flex flex-wrap items-center gap-2">
          <p className="flex-1">
            Вас запрошують у команду події: <strong>{ROLE_LABELS[role]}</strong>.
          </p>
          <Button
            disabled={action.isPending}
            onClick={() => {
              action.mutate({ type: 'answer', role, accept: true });
            }}
          >
            Прийняти роль
          </Button>
          <Button
            look="quiet"
            disabled={action.isPending}
            onClick={() => {
              action.mutate({ type: 'answer', role, accept: false });
            }}
          >
            Відмовитися
          </Button>
        </div>
      ))}
      {action.isError ? <Notice tone="error" title={action.error.message} /> : null}
    </section>
  );
}

/** Who runs the event: the people, their rights, the communities alongside, and what was done. */
export function Team({ event }: { event: EventItem }) {
  const me = useMe().data;
  const team = useTeam(event.slug);
  const action = useTeamAction(event.slug);
  const invites = ROLES.filter((role) => standsOver(event, role));
  const owns = may(event, 'event.settings');
  return (
    <div className="grid gap-8">
      <section aria-label="Команда" className="grid gap-3">
        {invites.length ? <Invite event={event} roles={invites} action={action} /> : null}
        {team.isPending ? <Skeleton variant="row" /> : null}
        {team.isError ? <Notice tone="error" title={team.error.message} /> : null}
        {team.data && !team.data.length ? (
          <p className="text-quiet">У команді поки лише власник події.</p>
        ) : null}
        <ul className="grid max-w-2xl divide-y divide-rule">
          {team.data?.map((member) => (
            <Member
              key={`${member.user.slug}-${member.role}`}
              event={event}
              member={member}
              self={member.user.slug === me?.slug}
              action={action}
            />
          ))}
        </ul>
        {action.isError ? <Notice tone="error" title={action.error.message} /> : null}
      </section>
      {may(event, 'event.transfer') ? <Transfer team={team.data ?? []} action={action} /> : null}
      {owns || event.co_communities.length ? (
        <Communities event={event} owns={owns} action={action} />
      ) : null}
      {owns ? <Log slug={event.slug} /> : null}
    </div>
  );
}

type Action = ReturnType<typeof useTeamAction>;

function Rights({
  role,
  scopes,
  extra,
  offered,
  onScopes,
  onExtra,
}: {
  role: TeamRole;
  scopes: TeamScope[];
  extra: EventPermission[];
  offered: EventPermission[];
  onScopes: (scopes: TeamScope[]) => void;
  onExtra: (extra: EventPermission[]) => void;
}) {
  const toggle = <T,>(list: T[], item: T) =>
    list.includes(item) ? list.filter((other) => other !== item) : [...list, item];
  return (
    <>
      {SCOPED.includes(role) ? (
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="text-sm text-quiet">
            {role === 'coordinator' ? 'За що відповідає' : 'Обмежити частинами (необовʼязково)'}
          </legend>
          {SCOPES.map((scope) => (
            <label key={scope} className={CHECK}>
              <input
                type="checkbox"
                checked={scopes.includes(scope)}
                onChange={() => {
                  onScopes(toggle(scopes, scope));
                }}
              />
              {SCOPE_LABELS[scope]}
            </label>
          ))}
        </fieldset>
      ) : null}
      {offered.length ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2">Додаткові права</summary>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {offered.map((permission) => (
              <label key={permission} className={CHECK}>
                <input
                  type="checkbox"
                  checked={extra.includes(permission)}
                  onChange={() => {
                    onExtra(toggle(extra, permission));
                  }}
                />
                {PERMISSION_LABELS[permission]}
              </label>
            ))}
          </div>
        </details>
      ) : null}
    </>
  );
}

function Invite({ event, roles, action }: { event: EventItem; roles: TeamRole[]; action: Action }) {
  const [role, setRole] = useState<TeamRole>(roles[roles.length - 1] ?? 'jury');
  const [scopes, setScopes] = useState<TeamScope[]>([]);
  const [extra, setExtra] = useState<EventPermission[]>([]);
  return (
    <div className="grid max-w-2xl gap-2 rounded-sm border border-rule p-4">
      <label className="grid gap-1">
        <span className="text-sm text-quiet">Роль</span>
        <select
          className={FIELD}
          value={role}
          onChange={(change) => {
            setRole(change.target.value as TeamRole);
            setScopes([]);
          }}
        >
          {roles.map((option) => (
            <option key={option} value={option}>
              {ROLE_LABELS[option]}
            </option>
          ))}
        </select>
      </label>
      <Rights
        role={role}
        scopes={scopes}
        extra={extra}
        offered={delegatable(event)}
        onScopes={setScopes}
        onExtra={setExtra}
      />
      {role === 'coordinator' && !scopes.length ? (
        <p className="text-sm text-quiet">Спочатку вкажіть, за що відповідатиме координатор.</p>
      ) : null}
      <PersonPicker
        label="Запросити в команду"
        busy={action.isPending || (role === 'coordinator' && !scopes.length)}
        onPick={(user_slug) => {
          action.mutate({
            type: 'invite',
            invitation: {
              user_slug,
              role,
              scopes: SCOPED.includes(role) ? scopes : [],
              extra_permissions: extra,
            },
          });
        }}
      />
    </div>
  );
}

const STATUS_NOTE = { invited: 'ще не відповіли', accepted: '', declined: 'відмова' };

function Member({
  event,
  member,
  self,
  action,
}: {
  event: EventItem;
  member: TeamMember;
  self: boolean;
  action: Action;
}) {
  const { user, role, status } = member;
  const over = !self && standsOver(event, role);
  const [editing, setEditing] = useState(false);
  const [scopes, setScopes] = useState(member.scopes as TeamScope[]);
  const [extra, setExtra] = useState(member.extra_permissions);
  const what = `${user.alias}, ${ROLE_LABELS[role].toLowerCase()}`;
  const details = [
    ROLE_LABELS[role],
    ...(member.scopes as TeamScope[]).map((scope) => SCOPE_LABELS[scope]),
    ...member.extra_permissions.map((name) => PERMISSION_LABELS[name]),
    STATUS_NOTE[status],
  ].filter(Boolean);
  return (
    <li className="grid gap-2 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Avatar name={user.alias} size="sm" appearance={user.appearance} />
        <span className="min-w-0 flex-1">
          <Link to={`/authors/${user.slug}`} className="font-medium hover:text-margin">
            {user.alias}
            <UserBadge appearance={user.appearance} />
          </Link>
          <small className="block text-quiet">{details.join(' · ')}</small>
        </span>
        {over ? (
          <Button
            look="secondary"
            aria-expanded={editing}
            aria-label={`Права: ${what}`}
            onClick={() => {
              setEditing((value) => !value);
            }}
          >
            Права
          </Button>
        ) : null}
        {over || self ? (
          <Button
            look="quiet"
            disabled={action.isPending}
            aria-label={`${self ? 'Залишити роль' : 'Прибрати'}: ${what}`}
            onClick={() => {
              const leave = () => {
                action.mutate({ type: 'remove', user: user.slug, role });
              };
              if (!self) {
                leave();
                return;
              }
              void askConfirm({
                title: 'Залишити цю роль?',
                message: what,
                confirmLabel: 'Залишити',
                danger: true,
              }).then((yes) => {
                if (yes) leave();
              });
            }}
          >
            {self ? 'Залишити роль' : 'Прибрати'}
          </Button>
        ) : null}
      </div>
      {editing && over ? (
        <div className="grid gap-2 ps-10">
          <Rights
            role={role}
            scopes={scopes}
            extra={extra}
            offered={delegatable(event)}
            onScopes={setScopes}
            onExtra={setExtra}
          />
          <Button
            busy={action.isPending}
            disabled={role === 'coordinator' && !scopes.length}
            onClick={() => {
              action.mutate(
                { type: 'change', user: user.slug, role, scopes, extra },
                {
                  onSuccess: () => {
                    setEditing(false);
                  },
                },
              );
            }}
          >
            Зберегти права
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function Transfer({ team, action }: { team: TeamMember[]; action: Action }) {
  const [chosen, setChosen] = useState('');
  const [confirming, setConfirming] = useState(false);
  const people = [
    ...new Map(team.filter((m) => m.status === 'accepted').map((m) => [m.user.slug, m.user.alias])),
  ];
  return (
    <section aria-labelledby="team-transfer" className="grid gap-3">
      <h2 id="team-transfer" className="text-heading">
        Передача власності
      </h2>
      {people.length ? (
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Новий власник"
            className={FIELD}
            value={chosen}
            onChange={(change) => {
              setChosen(change.target.value);
              setConfirming(false);
            }}
          >
            <option value="">Оберіть людину з команди</option>
            {people.map(([slug, alias]) => (
              <option key={slug} value={slug}>
                {alias}
              </option>
            ))}
          </select>
          {confirming ? (
            <>
              <Button
                busy={action.isPending}
                onClick={() => {
                  action.mutate({ type: 'transfer', user: chosen });
                }}
              >
                Так, передати подію
              </Button>
              <Button
                look="quiet"
                onClick={() => {
                  setConfirming(false);
                }}
              >
                Залишити собі
              </Button>
            </>
          ) : (
            <Button
              look="secondary"
              disabled={!chosen}
              onClick={() => {
                setConfirming(true);
              }}
            >
              Передати
            </Button>
          )}
        </div>
      ) : (
        <p className="text-quiet">Передати можна лише тому, хто вже прийняв роль у команді.</p>
      )}
    </section>
  );
}

function Communities({ event, owns, action }: { event: EventItem; owns: boolean; action: Action }) {
  const [slug, setSlug] = useState('');
  return (
    <section aria-labelledby="team-communities" className="grid gap-3">
      <h2 id="team-communities" className="text-heading">
        Спільноти-співорганізатори
      </h2>
      {event.co_communities.length ? null : <p className="text-quiet">Поки жодної.</p>}
      <ul className="grid max-w-2xl divide-y divide-rule">
        {event.co_communities.map((community) => (
          <li key={community.slug} className="flex flex-wrap items-center gap-2 py-2">
            <span className="min-w-0 flex-1">
              <Link to={`/communities/${community.slug}`} className="font-medium hover:text-margin">
                {community.name}
              </Link>
              {community.status === 'invited' ? (
                <small className="block text-quiet">запрошення ще без відповіді</small>
              ) : null}
            </span>
            {owns ? (
              <Button
                look="quiet"
                disabled={action.isPending}
                aria-label={`Прибрати спільноту: ${community.name}`}
                onClick={() => {
                  action.mutate({ type: 'community', community: community.slug, add: false });
                }}
              >
                Прибрати
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {owns ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(submit) => {
            submit.preventDefault();
            // A whole address is as welcome as the short name at its end.
            const community = slug.trim().split('/').filter(Boolean).pop();
            if (!community) return;
            action.mutate(
              { type: 'community', community, add: true },
              {
                onSuccess: () => {
                  setSlug('');
                },
              },
            );
          }}
        >
          <label className="grid gap-1">
            <span className="text-sm text-quiet">Адреса спільноти</span>
            <input
              className={FIELD}
              value={slug}
              placeholder="klub-verlibru"
              onChange={(change) => {
                setSlug(change.target.value);
              }}
            />
          </label>
          <Button type="submit" disabled={action.isPending || !slug.trim()}>
            Запросити спільноту
          </Button>
        </form>
      ) : null}
    </section>
  );
}

const LOG_LABELS: Record<string, string> = {
  'event.team_invite': 'запрошення в команду',
  'event.team_change': 'зміна прав',
  'event.team_remove': 'роль знято',
  'event.team_answer': 'відповідь на запрошення',
  'event.transfer': 'передача власності',
  'event.community_add': 'спільноту додано або запрошено',
  'event.community_remove': 'спільноту прибрано',
  'event.publish': 'публікація',
  'event.cancel': 'скасування',
  'event.image_delete': 'видалення зображення',
};

function Log({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const log = useTeamLog(slug, open);
  const entries = log.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section aria-labelledby="team-log" className="grid justify-items-start gap-3">
      <h2 id="team-log" className="text-heading">
        Журнал
      </h2>
      {open ? null : (
        <Button
          look="secondary"
          onClick={() => {
            setOpen(true);
          }}
        >
          Показати журнал
        </Button>
      )}
      {open && log.isPending ? <Skeleton variant="line" /> : null}
      {log.isError ? <Notice tone="error" title={log.error.message} /> : null}
      {log.data && !entries.length ? <p className="text-quiet">Записів поки немає.</p> : null}
      <ul className="grid w-full max-w-2xl divide-y divide-rule">
        {entries.map((entry, at) => (
          <li key={`${entry.created_at}-${String(at)}`} className="py-2">
            <span className="font-medium">{entry.actor}</span>:{' '}
            {LOG_LABELS[entry.action] ?? entry.action}
            {typeof entry.details.who === 'string' ? ` (@${entry.details.who})` : ''}
            {typeof entry.details.community === 'string' ? ` (${entry.details.community})` : ''}
            <small className="block text-quiet">
              {new Date(entry.created_at).toLocaleString('uk-UA')}
            </small>
          </li>
        ))}
      </ul>
      {log.hasNextPage ? (
        <MoreOnScroll
          busy={log.isFetchingNextPage}
          failed={log.isFetchNextPageError}
          onMore={log.fetchNextPage}
        />
      ) : null}
    </section>
  );
}
