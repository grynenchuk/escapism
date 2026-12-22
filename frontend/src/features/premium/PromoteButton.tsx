import './premium.css';

import { Megaphone } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { sparks } from '@/features/economy/api';
import { Amount } from '@/features/economy/Spark';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

import { type Target, usePromote, usePromotions } from './api';

/** On one's own post or work: pays Sparks to have it shown to more people. */
export function PromoteButton({
  target,
  className = '',
  label = 'Просунути',
}: {
  target: Target;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          setOpen(true);
        }}
      >
        <Megaphone aria-hidden="true" size={18} />
        <span>{label}</span>
      </button>
      {open ? (
        <PromotePanel
          target={target}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function PromotePanel({ target, onClose }: { target: Target; onClose: () => void }) {
  return (
    <SystemPanel open onClose={onClose} title="Просування">
      <PromotePlans target={target} onClose={onClose} />
    </SystemPanel>
  );
}

/** How long and for how much: the choice and the payment, inside whatever panel is open. */
export function PromotePlans({ target, onClose }: { target: Target; onClose: () => void }) {
  const mine = usePromotions();
  const promote = usePromote();
  const [hours, setHours] = useState(6);
  // Kept across retries, so a repeated press is charged once.
  const [requestId] = useState(() => crypto.randomUUID());
  const data = mine.data;
  const plan = data?.plans.find((one) => one.hours === hours);
  const free = Boolean(data?.free_available && plan && hours === data.free_hours);
  const price = free ? 0 : (plan?.price ?? 0);
  const short = data ? price - data.balance : 0;

  return (
    <div className="pr-panel">
      {mine.isPending ? <Loader label="Дивимось тарифи…" /> : null}
      {mine.isError ? (
        <ErrorState compact title="Не завантажилось" onRetry={() => void mine.refetch()} />
      ) : null}
      {promote.isSuccess ? (
        <>
          <p role="status">
            Готово! Уже показуємо читачам. Скільки разів побачили — дивись на сторінці{' '}
            <Link to="/premium">Преміуму</Link>.
          </p>
          <Button onClick={onClose}>Чудово</Button>
        </>
      ) : data ? (
        <>
          <p>Покажемо в блоці «Просуваються» на головній, у каталозі та в обговореннях.</p>
          <div className="pr-plans" role="group" aria-label="Скільки показувати">
            {data.plans.map((one) => {
              const gift = data.free_available && one.hours === data.free_hours;
              return (
                <button
                  key={one.hours}
                  type="button"
                  aria-pressed={hours === one.hours}
                  onClick={() => {
                    setHours(one.hours);
                    promote.reset();
                  }}
                >
                  <strong>{one.hours} год</strong>
                  {gift ? <span>Безкоштовно</span> : <Amount value={one.price} />}
                  {!gift && one.price < one.full_price ? <s>{one.full_price}</s> : null}
                </button>
              );
            })}
          </div>
          {data.plans.some((one) => one.price < one.full_price) ? null : (
            <p className="pr-hint">
              З <Link to="/premium">Преміумом</Link> — на 30% дешевше і одне просування щомісяця
              безкоштовно.
            </p>
          )}
          <p className="pr-hint">
            Твій баланс: <Amount value={data.balance} />
          </p>
          {promote.isError ? <Notice tone="error" title={promote.error.message} /> : null}
          {short > 0 ? (
            <p>
              <Link to="/rewards">Бракує {sparks(short)} — як заробити →</Link>
            </p>
          ) : (
            <Button
              busy={promote.isPending}
              onClick={() => {
                promote.mutate({ ...target, hours, price, requestId });
              }}
            >
              {price ? `Просунути за ${sparks(price)}` : 'Просунути безкоштовно'}
            </Button>
          )}
        </>
      ) : null}
    </div>
  );
}
