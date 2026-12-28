import { Link } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { askConfirm } from '@/shared/popups/popups';

import { useBuyVoters, useVoters } from './api';

/** For a member of the duel: the names of those who voted for their side, bought once for Sparks. */
export function Voters({ id, team }: { id: string; team: boolean }) {
  const { data } = useVoters(id, true);
  const buy = useBuyVoters(id);
  if (!data) return null;
  const side = team ? 'твою команду' : 'тебе';
  const price = `${String(data.price)} ✦`;
  return (
    <section className="duel-note duel-voters" aria-labelledby="duel-voters-title">
      <h2 id="duel-voters-title" className="duel-heading">
        Хто проголосував за {side}
      </h2>
      {buy.error ? <Notice tone="error" title={buy.error.message} /> : null}
      {data.voters ? (
        <ul>
          {data.voters.map(({ author, public: open }) => (
            <li key={author.slug}>
              <Avatar name={author.alias} appearance={author.appearance} />
              {open ? <Link to={`/authors/${author.slug}`}>{author.alias}</Link> : author.alias}
            </li>
          ))}
        </ul>
      ) : data.count ? (
        <Button
          look="secondary"
          busy={buy.isPending}
          onClick={() => {
            void askConfirm({
              title: `Дізнатися за ${price}?`,
              message: `Побачиш імена тих, хто проголосував за ${side} в цій дуелі, і тих, хто зробить це пізніше.`,
              confirmLabel: 'Дізнатися',
              cancelLabel: 'Не зараз',
            }).then((yes) => {
              if (yes) buy.mutate();
            });
          }}
        >
          Дізнатися за {price}
        </Button>
      ) : (
        <p className="duel-deadline">Поки що жодного голосу.</p>
      )}
    </section>
  );
}
