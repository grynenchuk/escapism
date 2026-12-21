import { Link } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';

import type { Duel } from './api';
import { deadlineOf, PHASES } from './labels';

type Person = Duel['challenger'];

function Side({ person, winner, link }: { person: Person; winner: boolean; link: boolean }) {
  return (
    <span className="duel-side" data-winner={winner || undefined}>
      <Avatar name={person.alias} size="lg" appearance={person.appearance} />
      {link ? (
        <Link to={`/authors/${person.slug}`} className="duel-name">
          {person.alias}
        </Link>
      ) : (
        <span className="duel-name">{person.alias}</span>
      )}
      {winner ? <span className="duel-laurel">переможець</span> : null}
    </span>
  );
}

/** The two authors facing each other, with what stands between them. */
export function Versus({ duel, link = false }: { duel: Duel; link?: boolean }) {
  const won = duel.phase === 'finished' && duel.outcome === 'win' ? duel.winner : null;
  return (
    <span className="duel-versus">
      <Side person={duel.challenger} winner={won === duel.challenger.slug} link={link} />
      <span className="duel-against">проти</span>
      <Side person={duel.opponent} winner={won === duel.opponent.slug} link={link} />
    </span>
  );
}

export function DuelCard({ duel }: { duel: Duel }) {
  const deadline = deadlineOf(duel);
  return (
    <Link to={`/duels/${duel.id}`} className="duel-card" data-phase={duel.phase}>
      <span className="duel-phase">{PHASES[duel.phase]}</span>
      <strong className="duel-card-theme">{duel.theme}</strong>
      <Versus duel={duel} />
      {deadline ? <span className="duel-card-foot">{deadline}</span> : null}
    </Link>
  );
}
