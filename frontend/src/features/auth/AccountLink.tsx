import { CircleUserRound } from 'lucide-react';
import { Link } from 'react-router';

import { useMe } from './session';

/** The header's way in: "Увійти" for a visitor, the person's name once signed in. */
export function AccountLink() {
  const me = useMe();
  if (me.isPending) return <span className="min-h-11 min-w-11" aria-hidden="true" />;
  const person = me.data ?? null;
  return (
    <Link
      to={person ? '/account' : '/sign-in'}
      className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-sm px-2 font-medium hover:bg-raised"
    >
      <CircleUserRound aria-hidden="true" className="size-5" />
      {/* On a phone the header has room only for the icon; the name stays for screen readers. */}
      <span className="sr-only sm:not-sr-only sm:max-w-48 sm:truncate">
        {person ? person.alias : 'Увійти'}
      </span>
    </Link>
  );
}
