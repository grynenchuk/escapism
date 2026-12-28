import { useQuery } from '@tanstack/react-query';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { TextField } from '@/shared/components/TextField';
import { searchTerm } from '@/shared/lib/search';

/** What is typed as somebody's address, as the server knows it. */
export const slugOf = (typed: string) => typed.trim().replace(/^@/, '');

/** Somebody's address, with people found by what has been typed so far. */
export function PersonField({
  label,
  slug,
  onChange,
}: {
  label: string;
  slug: string;
  onChange: (slug: string) => void;
}) {
  const q = slugOf(slug);
  const people = useQuery({
    queryKey: ['people', q],
    enabled: searchTerm(q) !== '',
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q } } })),
  });
  const found = people.data?.filter((person) => person.slug !== q).slice(0, 5) ?? [];
  return (
    <div className="grid min-w-0 content-start gap-3">
      <TextField
        label={label}
        hint="Почни писати імʼя або встав адресу сторінки автора"
        required
        autoComplete="off"
        value={slug}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      {found.length ? (
        <ul aria-label="Знайдені автори" className="duel-found">
          {found.map((person) => (
            <li key={person.slug}>
              <button
                type="button"
                onClick={() => {
                  onChange(person.slug);
                }}
              >
                <Avatar name={person.alias} size="sm" appearance={person.appearance} />
                <span>
                  {person.alias}
                  <UserBadge appearance={person.appearance} size={14} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The places of a team beside its captain. */
export function TeamFields({
  team,
  onChange,
}: {
  team: string[];
  onChange: (team: string[]) => void;
}) {
  return team.map((slug, place) => (
    <PersonField
      // A place is what it is, whoever is typed into it.
      key={place}
      label={team.length > 1 ? `Твоя команда: ${String(place + 1)}-й` : 'Хто у твоїй команді'}
      slug={slug}
      onChange={(next) => {
        onChange(team.map((one, at) => (at === place ? next : one)));
      }}
    />
  ));
}
