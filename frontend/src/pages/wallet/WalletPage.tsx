import '@/features/economy/economy.css';

import { useState } from 'react';

import { type Transaction, useHistory, useWallet } from '@/features/economy/api';
import { Amount } from '@/features/economy/Spark';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

const PAGE = 20;

const FILTERS = [
  [null, 'Усі'],
  ['in', 'Отримано'],
  ['out', 'Витрачено'],
] as const;

/** What a history row says happened. */
export function describe(row: Transaction): string {
  if (row.reason === 'purchase') return `Придбано «${row.note}»`;
  if (row.reason === 'admin')
    return `${row.amount > 0 ? 'Нарахування' : 'Списання'} адміністрацією: ${row.note}`;
  if (row.reason === 'achievement' || row.reason === 'honour') return `Досягнення «${row.note}»`;
  if (row.reason === 'wheel') return 'Оберт колеса фортуни';
  if (row.reason === 'wheel_prize') {
    const item = row.note.split('|')[1];
    return item ? `Колесо фортуни: джекпот і «${item}»` : 'Виграш на колесі фортуни';
  }
  if (row.reason === 'lottery') {
    const item = row.note.split('|')[1];
    return item ? `Щаслива іскра і «${item}»` : 'Щаслива іскра';
  }
  if (row.reason === 'letter') {
    const item = row.note.split('|')[2];
    return item ? `Лист без адреси і «${item}»` : 'Лист без адреси';
  }
  return row.note || row.reason;
}

export function WalletPage() {
  const wallet = useWallet();
  const [direction, setDirection] = useState<'in' | 'out' | null>(null);
  const [page, setPage] = useState(0);
  const history = useHistory(direction, page, PAGE);
  const pages = Math.max(1, Math.ceil((history.data?.total ?? 0) / PAGE));

  return (
    <div className="eco-page">
      <title>Гаманець · Escapism</title>
      <Masthead
        title="Гаманець"
        lead="Твої Іскорки та все, що з ними відбувалося."
        actions={
          <>
            <ButtonLink to="/rewards" look="secondary">
              Заробити ще
            </ButtonLink>
            <ButtonLink to="/shop">До магазину</ButtonLink>
          </>
        }
      />

      {wallet.isPending ? <Loader label="Відкриваємо гаманець…" /> : null}
      {wallet.isError ? (
        <ErrorState title="Гаманець не відкрився" onRetry={() => void wallet.refetch()} />
      ) : null}
      {wallet.data ? (
        <section className="eco-panel eco-balance" aria-label="Баланс">
          <p className="eco-quiet">Баланс</p>
          <Amount value={wallet.data.balance} size={40} />
          <p className="eco-row eco-quiet">
            <span>
              Отримано за весь час: <Amount value={wallet.data.earned} />
            </span>
            <span>
              Витрачено: <Amount value={wallet.data.spent} />
            </span>
          </p>
        </section>
      ) : null}

      <section className="eco-panel">
        <h2>Історія</h2>
        <div className="eco-chips" role="group" aria-label="Які операції показати">
          {FILTERS.map(([value, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={direction === value}
              onClick={() => {
                setDirection(value);
                setPage(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {history.isPending ? <Loader label="Гортаємо історію…" /> : null}
        {history.isError ? (
          <ErrorState
            compact
            title="Історія не завантажилась"
            onRetry={() => void history.refetch()}
          />
        ) : null}
        {history.data?.items.length === 0 ? <p className="eco-quiet">Операцій ще немає.</p> : null}
        <ul className="eco-list">
          {history.data?.items.map((row) => (
            <li key={row.id}>
              <span>
                {describe(row)}
                <small>
                  <time dateTime={row.created_at}>
                    {new Date(row.created_at).toLocaleString('uk-UA', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </time>{' '}
                  · залишок {row.balance_after.toLocaleString('uk-UA')}
                </small>
              </span>
              <span className={row.amount > 0 ? 'eco-gain' : 'eco-loss'}>
                <Amount value={row.amount} signed />
              </span>
            </li>
          ))}
        </ul>
        {pages > 1 ? (
          <div className="eco-row">
            <Button
              look="secondary"
              disabled={page === 0}
              onClick={() => {
                setPage(page - 1);
              }}
            >
              Новіші
            </Button>
            <span className="eco-quiet">
              {page + 1} з {pages}
            </span>
            <Button
              look="secondary"
              disabled={page + 1 >= pages}
              onClick={() => {
                setPage(page + 1);
              }}
            >
              Старіші
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
