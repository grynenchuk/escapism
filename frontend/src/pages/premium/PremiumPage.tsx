import '@/features/economy/economy.css';
import '@/features/premium/premium.css';

import { CircleDashed, Crown, Megaphone, Pin, Smile, Sparkles, Sun, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { sparks, useShop } from '@/features/economy/api';
import { Amount } from '@/features/economy/Spark';
import { type Plan, useBuyPremium, usePremium, usePromotions } from '@/features/premium/api';
import { Avatar } from '@/features/shell/AppShell';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';

const PERKS = [
  [Smile, 'Преміум-реакції', 'Вогонь, корона, сяйво, перо та інші під дописами — їх бачать усі.'],
  [UserRound, 'Аватарки й рамки', 'Дракон, лис, єдиноріг, золотий вінець, комета та інше.'],
  [Crown, 'Корона біля імені', 'Тебе помітно в стрічці, коментарях і на сторінках.'],
  [
    Megaphone,
    'Просування дешевше',
    'Знижка 40%, два безкоштовні просування на місяць і до 5 одночасно замість 3.',
  ],
  [CircleDashed, 'Історії на 48 годин', 'Твоя особиста історія живе вдвічі довше.'],
  [Pin, 'Шість закріплених творів', 'На своїй сторінці — вдвічі більше найкращого зверху.'],
  [Sun, 'Подвійний щоденний бонус', 'Щодня вдвічі більше Іскорок за візит.'],
  [Sparkles, 'Ефекти й обкладинки', 'Жарини, сяйво, зоряна ніч для профілю.'],
] as const;

const date = (value: string) => new Date(value).toLocaleDateString('uk-UA', { dateStyle: 'long' });

export function PremiumPage() {
  const premium = usePremium();
  const data = premium.data;
  const [buying, setBuying] = useState<Plan | null>(null);
  const perDay = (plan: Plan) => Math.round(plan.price / plan.days);

  return (
    <div className="eco-page">
      <title>Преміум · Escapism</title>
      <Masthead
        title="Преміум"
        lead="Купується за Іскорки — тобто за те, що ти пишеш, читаєш і повертаєшся."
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

      {premium.isPending ? <Loader label="Відчиняємо…" /> : null}
      {premium.isError ? (
        <ErrorState title="Сторінка не відкрилась" onRetry={() => void premium.refetch()} />
      ) : null}

      {data ? (
        <>
          <Faces
            status={
              data.until ? `Преміум діє до ${date(data.until)}` : 'Стань помітнішим з Преміумом'
            }
          />
          <section className="pr-offers" aria-label="Тарифи">
            {data.plans.map((plan) => {
              const short = plan.price - data.balance;
              return (
                <article key={plan.code} className="eco-panel">
                  <h2>{plan.days} днів</h2>
                  <p>
                    <Amount value={plan.price} size={28} />
                  </p>
                  <p className="eco-quiet">≈ {sparks(perDay(plan))} на день</p>
                  <Button
                    look={short > 0 ? 'secondary' : 'primary'}
                    onClick={() => {
                      setBuying(plan);
                    }}
                  >
                    {data.active ? 'Продовжити' : 'Придбати'}
                  </Button>
                  {short > 0 ? <p className="eco-quiet">Бракує {sparks(short)}</p> : null}
                </article>
              );
            })}
          </section>
        </>
      ) : null}

      <section className="eco-panel">
        <h2>Що відкривається</h2>
        <ul className="pr-perks">
          {PERKS.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon aria-hidden="true" size={22} />
              <strong>{title}</strong>
              <small>{text}</small>
            </li>
          ))}
        </ul>
        <p>
          <Link to="/shop?category=avatar">Переглянути аватарки в магазині →</Link>
        </p>
      </section>

      <MyPromotions />

      {buying && data ? (
        <BuyPanel
          plan={buying}
          balance={data.balance}
          onClose={() => {
            setBuying(null);
          }}
        />
      ) : null}
    </div>
  );
}

/** One's own face in some of the Premium avatars: easier to want what is already seen on oneself. */
function Faces({ status }: { status: string }) {
  const me = useMe().data;
  const avatars = (useShop().data?.items ?? []).filter(
    (item) => item.category === 'avatar' && item.access === 'premium',
  );
  return (
    <section className="pr-hero">
      <Crown aria-hidden="true" size={40} />
      <p>
        <strong>{status}</strong>
        {me?.alias}, ось як ти можеш виглядати:
      </p>
      <ul className="pr-faces" aria-hidden="true">
        {avatars.slice(0, 5).map((item) => (
          <li key={item.id}>
            <Avatar name={me?.alias ?? ''} size="lg" appearance={{ avatar: item.slug }} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function BuyPanel({
  plan,
  balance,
  onClose,
}: {
  plan: Plan;
  balance: number;
  onClose: () => void;
}) {
  const buy = useBuyPremium();
  // Kept across retries, so a repeated press is charged once.
  const [requestId] = useState(() => crypto.randomUUID());
  const short = plan.price - balance;
  return (
    <SystemPanel open onClose={onClose} title={buy.isSuccess ? 'Преміум твій!' : 'Придбати?'}>
      <div className="pr-panel">
        {buy.isSuccess ? (
          <>
            <p role="status">Корона вже біля твого імені. Обери аватарку чи рамку.</p>
            <ButtonLink to="/shop?category=avatar">Обрати аватарку</ButtonLink>
          </>
        ) : (
          <>
            <p>
              Преміум на {plan.days} днів за <Amount value={plan.price} />
            </p>
            <p className="pr-hint">
              Баланс: <Amount value={balance} />
            </p>
            {buy.isError ? <Notice tone="error" title={buy.error.message} /> : null}
            {short > 0 ? (
              <p>
                <Link to="/rewards">Бракує {sparks(short)} — як заробити →</Link>
              </p>
            ) : (
              <Button
                busy={buy.isPending}
                onClick={() => {
                  buy.mutate({ plan, requestId });
                }}
              >
                Придбати за {sparks(plan.price)}
              </Button>
            )}
          </>
        )}
      </div>
    </SystemPanel>
  );
}

function MyPromotions() {
  const mine = usePromotions();
  return (
    <section className="eco-panel">
      <h2>Мої просування</h2>
      <p className="eco-quiet">
        Просунути можна свій допис (кнопка під ним) або твір (кнопка на його сторінці).
        {mine.data?.free_available ? ' Одне просування на 6 годин зараз безкоштовне.' : ''}
      </p>
      {mine.isError ? (
        <ErrorState compact title="Не завантажилось" onRetry={() => void mine.refetch()} />
      ) : null}
      <ul className="eco-list">
        {mine.data?.items.map((row) => (
          <li key={row.id}>
            <span>
              {row.title || 'Допис без тексту'}
              <small>
                {row.target === 'work' ? 'Твір' : 'Допис'} · {row.hours} год ·{' '}
                {row.active ? 'показується' : 'завершено'} · показів: {row.views}
              </small>
            </span>
            {row.price ? <Amount value={row.price} /> : <span>Подарунок</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
