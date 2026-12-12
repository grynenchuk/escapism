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
      className="flex min-h-11 items-center gap-2 rounded-sm px-2 font-medium hover:bg-raised"
    >
      <CircleUserRound aria-hidden="true" className="size-5" />
      <span className="max-w-32 truncate sm:max-w-48">{person ? person.alias : 'Увійти'}</span>
    </Link>
  );
}
