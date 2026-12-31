import '@/features/economy/economy.css';

import { useRewards } from '@/features/economy/api';
import { Amount } from '@/features/economy/Spark';
import { ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

import { Letters } from './Letters';

/** One free letter a day. */
export function LettersPage() {
  const query = useRewards();
  return (
    <div className="eco-page">
      <title>Листи без адреси · Escapism</title>
      <Masthead
        title="Листи без адреси"
        lead="Щодня один конверт безкоштовно: усередині вірш і виграш."
        actions={
          <>
            {query.data ? (
              <ButtonLink to="/wallet" look="secondary">
                <Amount value={query.data.balance} />
              </ButtonLink>
            ) : null}
            <ButtonLink to="/wheel" look="secondary">
              Колесо фортуни
            </ButtonLink>
          </>
        }
      />
      {query.isPending ? <Loader label="Розкладаємо листи…" /> : null}
      {query.isError ? (
        <ErrorState title="Листи не завантажились" onRetry={() => void query.refetch()} />
      ) : null}
      {query.data ? <Letters draw={query.data.letters} nextReset={query.data.next_reset} /> : null}
    </div>
  );
}
