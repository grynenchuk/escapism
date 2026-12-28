import '@/features/economy/economy.css';
import '@/features/premium/premium.css';

import { useState } from 'react';
import { Link } from 'react-router';

import { useAuction, useBid } from '@/features/auction/api';
import { sparks } from '@/features/economy/api';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Amount } from '@/features/economy/Spark';
import { Avatar } from '@/features/shell/AppShell';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';

const moment = (value: string) =>
  new Date(value).toLocaleString('uk-UA', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

export function AuctionPage() {
  const auction = useAuction();
  const data = auction.data;

  return (
    <div className="eco-page">
      <title>Аукціон · Escapism</title>
      <Masthead
        title="Аукціон: тиждень на видноті"
        lead="Найбільша ставка — і весь наступний тиждень тебе бачать на головній, у каталозі та обговореннях."
        actions={
          <>
            {data ? (
              <ButtonLink to="/wallet" look="secondary">
                <Amount value={data.balance} />
              </ButtonLink>
            ) : null}
            <ButtonLink to="/rewards" look="secondary">
              Заробити Іскорки
            </ButtonLink>
          </>
        }
      />

      {auction.isPending ? <Loader label="Відкриваємо торги…" /> : null}
      {auction.isError ? (
        <ErrorState title="Аукціон не відкрився" onRetry={() => void auction.refetch()} />
      ) : null}

      {data ? (
        <>
          <section className="eco-panel">
            <h2>Хто на видноті цього тижня</h2>
            {data.winner ? (
              <p className="eco-row">
                <Avatar name={data.winner.alias} appearance={data.winner.appearance} />
                <Link to={`/authors/${data.winner.slug}`}>
                  {data.winner.alias}
                  <UserBadge appearance={data.winner.appearance} />
                </Link>
              </p>
            ) : (
              <p className="eco-quiet">Цього тижня місце вільне. Наступне може бути твоїм.</p>
            )}
          </section>

          <section className="eco-panel">
            <h2>Торги за наступний тиждень</h2>
            <p>
              Найвища ставка: <Amount value={data.highest} />
              <span className="eco-quiet"> · учасників: {data.bidders}</span>
            </p>
            {data.my_bid ? (
              <p role="status">
                Твоя ставка: <Amount value={data.my_bid} />
                {data.my_bid >= data.highest ? ' — ти попереду!' : ' — тебе перебили.'}
              </p>
            ) : null}
            <p className="eco-quiet">Торги закриваються: {moment(data.closes_at)}.</p>
            {data.may_bid ? (
              <BidForm
                key={data.min_bid}
                minimum={data.min_bid}
                already={data.my_bid}
                balance={data.balance}
              />
            ) : (
              <p>
                Переможця бачать усі, тому спершу <Link to="/account">відкрий профіль</Link>.
              </p>
            )}
          </section>

          <section className="eco-panel">
            <h2>Правила</h2>
            <ul>
              <li>Тут місце купують. Автора тижня обирають читачі, і купити це звання не можна.</li>
              <li>Іскорки списуються одразу. Піднімаючи ставку, доплачуєш лише різницю.</li>
              <li>Ставку не можна забрати до кінця торгів.</li>
              <li>Якщо не переможеш — уся ставка повернеться на баланс.</li>
              <li>За рівних ставок перемагає та, що зроблена раніше.</li>
            </ul>
          </section>
        </>
      ) : null}
    </div>
  );
}

function BidForm({
  minimum,
  already,
  balance,
}: {
  minimum: number;
  already: number;
  balance: number;
}) {
  const bid = useBid();
  const [value, setValue] = useState(String(minimum));
  // One per amount, so a repeated press is charged once.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const amount = Number(value);
  const added = amount - already;
  const valid = Number.isInteger(amount) && amount >= minimum;
  const short = added - balance;

  return (
    <form
      className="pr-panel"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && short <= 0) bid.mutate({ amount, requestId });
      }}
    >
      <label>
        Твоя ставка, від {sparks(minimum)}
        <input
          type="number"
          inputMode="numeric"
          min={minimum}
          step={1}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setRequestId(crypto.randomUUID());
            bid.reset();
          }}
        />
      </label>
      {bid.isError ? <Notice tone="error" title={bid.error.message} /> : null}
      {valid && short > 0 ? (
        <p>
          <Link to="/rewards">Не вистачає: {sparks(short)}. Як заробити →</Link>
        </p>
      ) : (
        <Button type="submit" busy={bid.isPending} disabled={!valid}>
          {already && valid ? `Підняти ставку · доплата: ${sparks(added)}` : 'Зробити ставку'}
        </Button>
      )}
    </form>
  );
}
