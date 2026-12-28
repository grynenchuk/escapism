import './duels.css';

import { Swords } from 'lucide-react';
import { Link } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';

import { type Duel, useDuels } from './api';
import { Score } from './DuelParts';
import { liveDuels } from './groups';
import { deadlineOf, PHASES } from './labels';

const SHOWN = 4;

/** What the row invites to do, and whether it is something still waiting for the reader. */
function move(duel: Duel): { text: string; kind: 'call' | 'done' | 'own' | 'quiet' } {
  if (duel.can_answer) return { text: 'Відповісти', kind: 'call' };
  if (duel.my_role) return { text: '❦ Ти учасник', kind: 'own' };
  if (duel.my_vote) return { text: '✓ Твій голос є', kind: 'done' };
  if (duel.phase === 'voting') return { text: 'Голосувати', kind: 'call' };
  return { text: PHASES[duel.phase], kind: 'quiet' };
}

function Row({ duel }: { duel: Duel }) {
  const { challenger, opponent, stake } = duel;
  const { text, kind } = move(duel);
  return (
    <Link to={`/duels/${duel.id}`} className="duel-row">
      <span className="duel-row-faces" aria-hidden="true">
        <Avatar name={challenger.alias} appearance={challenger.appearance} />
        <Avatar name={opponent.alias} appearance={opponent.appearance} />
      </span>
      <span className="duel-row-what">
        <strong>{duel.theme}</strong>
        <span>
          {challenger.alias} <em>проти</em> {opponent.alias}
        </span>
        <small>
          {deadlineOf(duel)}
          {stake ? ` · ставка ${String(stake)} ✦` : ''}
        </small>
        <Score duel={duel} />
      </span>
      <span className="duel-row-go" data-kind={kind}>
        {text}
      </span>
    </Link>
  );
}

/** The duels going on now, for the home page. Nothing at all when there are none. */
export function LiveDuels() {
  const { data } = useDuels(false);
  const live = liveDuels(data?.items ?? []);
  if (!live.length) return null;
  return (
    <section className="duel-live" aria-labelledby="duel-live-title">
      <header>
        <h2 id="duel-live-title">
          <Swords aria-hidden="true" size={18} /> Дуелі зараз
        </h2>
        <Link to="/duels">Усі дуелі{live.length > SHOWN ? ` (${String(live.length)})` : ''}</Link>
      </header>
      <ul>
        {live.slice(0, SHOWN).map((duel) => (
          <li key={duel.id}>
            <Row duel={duel} />
          </li>
        ))}
      </ul>
    </section>
  );
}
