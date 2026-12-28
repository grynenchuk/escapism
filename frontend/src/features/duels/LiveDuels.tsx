import './duels.css';

import { Swords } from 'lucide-react';
import { Link } from 'react-router';

import { useDuels } from './api';
import { DuelCard } from './DuelParts';
import { liveDuels } from './groups';

const SHOWN = 4;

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
        <Link to="/duels">Усі дуелі</Link>
      </header>
      <ul>
        {live.slice(0, SHOWN).map((duel) => (
          <li key={duel.id}>
            <DuelCard duel={duel} />
          </li>
        ))}
      </ul>
    </section>
  );
}
