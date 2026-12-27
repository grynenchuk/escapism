import '@/shared/components/error-state.css';

import { ArrowLeft, Feather, UserRound } from 'lucide-react';
import { Link } from 'react-router';

/** «Писати» for a person whose page is still closed: opening it is what makes them an author. */
export function WriteInvite() {
  return (
    <div className="error-state">
      <title>Писати — Escapism</title>
      <span className="error-state-icon" aria-hidden="true">
        <Feather size={28} />
      </span>
      <h1>Хочеш писати?</h1>
      <p>
        Відкрий свій профіль: у налаштуваннях увімкни «Відкритий профіль» і збережи. Одразу після
        цього тут з’явиться кабінет автора з чернетками й новими творами.
      </p>
      <div className="error-state-actions">
        <Link to="/account?tab=profile" className="error-state-primary">
          <UserRound aria-hidden="true" size={16} /> Відкрити профіль
        </Link>
        <Link to="/reader" className="error-state-secondary">
          <ArrowLeft aria-hidden="true" size={16} /> На головну
        </Link>
      </div>
    </div>
  );
}
