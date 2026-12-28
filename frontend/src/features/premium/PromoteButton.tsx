import './premium.css';

import { Crown, Gift, Megaphone } from 'lucide-react';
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

/** What each length is good for, by hours. */
const REACH: Record<number, string> = {
  6: 'Швидкий поштовх',
  12: 'Пів дня на виду',
  24: 'Цілу добу на виду',
};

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
  // What is already being shown cannot be bought again until it ends.
  const running = useRunning(target);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={Boolean(running)}
        onClick={() => {
          setOpen(true);
        }}
      >
        <Megaphone aria-hidden="true" size={18} />
        <span>{running ? 'Просувається' : label}</span>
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

/** The promotion of this post or work that is running now, if there is one. */
function useRunning(target: Target) {
  const id = 'post_id' in target ? target.post_id : target.work_id;
  return usePromotions().data?.items.find((one) => one.target_id === id && one.active);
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
  const running = useRunning(target);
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
      ) : running ? (
        <p role="status">Це вже просувається. Ще раз можна буде, коли показ завершиться.</p>
      ) : data ? (
        <>
          <p className="pr-lead">Твоє з’явиться в блоці «Просуваються», де його побачать читачі.</p>
          <ul className="pr-places" aria-label="Де покажемо">
            <li>Головна</li>
            <li>Каталог</li>
            <li>Обговорення</li>
          </ul>
          <div className="pr-plans" role="group" aria-label="Скільки показувати">
            {data.plans.map((one) => {
              const gift = data.free_available && one.hours === data.free_hours;
              const off = Math.round((1 - one.price / one.full_price) * 100);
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
                  <span className="pr-mark" aria-hidden="true" />
                  <span className="pr-term">
                    <strong>
                      {one.hours} годин{one.hours === 24 ? 'и' : ''}
                    </strong>
                    <small>{REACH[one.hours]}</small>
                  </span>
                  <span className="pr-price">
                    {gift ? (
                      <b className="pr-gift">
                        <Gift aria-hidden="true" size={16} /> Безкоштовно
                      </b>
                    ) : (
                      <Amount value={one.price} />
                    )}
                    {!gift && off > 0 ? (
                      <small>
                        <s>{one.full_price}</s> −{off}%
                      </small>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          {data.plans.some((one) => one.price < one.full_price) ? null : (
            <p className="pr-upsell">
              <Crown aria-hidden="true" size={18} />
              <span>
                З <Link to="/premium">Преміумом</Link> — на 40% дешевше і два безкоштовні на місяць
                безкоштовно.
              </span>
            </p>
          )}
          <p className="pr-balance">
            <span>
              Баланс <Amount value={data.balance} />
            </span>
            {price > 0 && short <= 0 ? (
              <span>
                Залишиться <Amount value={data.balance - price} />
              </span>
            ) : null}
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
