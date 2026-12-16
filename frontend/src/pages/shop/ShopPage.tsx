import '@/features/economy/economy.css';

import { Gift, Shirt } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import {
  type Category,
  type Item,
  sparks,
  usePurchase,
  useShop,
  useWear,
} from '@/features/economy/api';
import { ItemPreview } from '@/features/economy/ItemPreview';
import { stopTrying, tryOn, usePreview } from '@/features/economy/preview';
import { Amount } from '@/features/economy/Spark';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

import { CATEGORIES, RARITY, TAGS } from './labels';

type Sort = 'featured' | 'cheap' | 'dear' | 'new';
type Access = 'all' | Item['access'];
type Owned = 'all' | 'mine' | 'missing';

const SORTS: Record<Sort, (a: Item, b: Item) => number> = {
  featured: (a, b) => a.position - b.position,
  cheap: (a, b) => a.price - b.price || a.position - b.position,
  dear: (a, b) => b.price - a.price || a.position - b.position,
  new: (a, b) => b.created_at.localeCompare(a.created_at) || a.position - b.position,
};

/** The shop and, on its second tab, everything the person already has. */
export function ShopPage() {
  const me = useMe().data;
  const shop = useShop();
  const [params, setParams] = useSearchParams();
  const [access, setAccess] = useState<Access>('all');
  const [owned, setOwned] = useState<Owned>('all');
  const [sort, setSort] = useState<Sort>('featured');
  const [buying, setBuying] = useState<Item | null>(null);
  const collection = params.get('tab') === 'collection';
  const category = params.get('category') as Category | null;
  const only = params.get('item');

  const set = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete('item');
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const items = (shop.data?.items ?? [])
    .filter((item) => (only ? item.slug === only : true))
    .filter((item) => !category || item.category === category)
    .filter((item) => (collection ? item.owned : owned !== 'mine' || item.owned))
    .filter((item) => collection || owned !== 'missing' || !item.owned)
    .filter((item) => access === 'all' || item.access === access)
    .sort(SORTS[sort]);

  return (
    <div className="eco-page">
      <title>Магазин · Escapism</title>
      <header className="eco-head">
        <div>
          <h1>Магазин</h1>
          <p>Теми, шрифти, фони та значки, щоб Escapism виглядав по-твоєму.</p>
        </div>
        <div className="eco-row">
          {shop.data ? (
            <ButtonLink to="/wallet" look="secondary">
              <Amount value={shop.data.balance} />
            </ButtonLink>
          ) : null}
          <ButtonLink to="/rewards" look="secondary">
            <Gift aria-hidden="true" size={17} /> Заробити
          </ButtonLink>
          <ButtonLink to="/appearance" look="secondary">
            <Shirt aria-hidden="true" size={17} /> Оформлення
          </ButtonLink>
        </div>
      </header>

      <div className="eco-chips" role="group" aria-label="Розділ магазину">
        <button
          type="button"
          aria-pressed={!collection}
          onClick={() => {
            set('tab', null);
          }}
        >
          Крамниця
        </button>
        <button
          type="button"
          aria-pressed={collection}
          onClick={() => {
            set('tab', 'collection');
          }}
        >
          Моя колекція
        </button>
      </div>

      <div className="eco-chips" role="group" aria-label="Категорія">
        <button
          type="button"
          aria-pressed={!category}
          onClick={() => {
            set('category', null);
          }}
        >
          Усе
        </button>
        {CATEGORIES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={category === id}
            onClick={() => {
              set('category', id);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="eco-filters">
        <label>
          Доступ
          <select
            value={access}
            onChange={(event) => {
              setAccess(event.target.value as Access);
            }}
          >
            <option value="all">Будь-який</option>
            <option value="free">Безкоштовно</option>
            <option value="paid">Преміум</option>
            <option value="exclusive">Ексклюзив</option>
          </select>
        </label>
        {collection ? null : (
          <label>
            Придбання
            <select
              value={owned}
              onChange={(event) => {
                setOwned(event.target.value as Owned);
              }}
            >
              <option value="all">Усі</option>
              <option value="missing">Ще не мої</option>
              <option value="mine">Уже мої</option>
            </select>
          </label>
        )}
        <label>
          Сортування
          <select
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as Sort);
            }}
          >
            <option value="featured">Рекомендовані</option>
            <option value="cheap">Спершу дешевші</option>
            <option value="dear">Спершу дорожчі</option>
            <option value="new">Спершу нові</option>
          </select>
        </label>
      </div>

      {shop.isPending ? <Loader label="Відчиняємо крамницю…" /> : null}
      {shop.isError ? (
        <ErrorState title="Магазин не відкрився" onRetry={() => void shop.refetch()} />
      ) : null}
      {shop.data && !items.length ? (
        <Notice title="Тут поки порожньо">Спробуй інший фільтр або категорію.</Notice>
      ) : null}
      {only ? (
        <Button
          look="quiet"
          onClick={() => {
            set('item', null);
          }}
        >
          Показати всі товари
        </Button>
      ) : null}

      <ul className="eco-grid">
        {items.map((item) => (
          <ItemCard key={item.id} item={item} name={me?.alias} onBuy={setBuying} />
        ))}
      </ul>

      <PurchasePanel
        item={buying}
        name={me?.alias}
        balance={shop.data?.balance ?? 0}
        onClose={() => {
          setBuying(null);
        }}
      />
    </div>
  );
}

function ItemCard({
  item,
  name,
  onBuy,
}: {
  item: Item;
  name: string | undefined;
  onBuy: (item: Item) => void;
}) {
  const wear = useWear();
  const tried = usePreview()[item.category];
  const trying = tried?.slug === item.slug;
  return (
    <li className={`eco-card ${item.equipped ? 'is-worn' : ''}`}>
      <ItemPreview item={item} name={name} />
      <div className="eco-tags">
        <span className={`eco-tag is-${item.access}`}>{TAGS[item.access]}</span>
        {item.rarity !== 'common' ? <span className="eco-tag">{RARITY[item.rarity]}</span> : null}
      </div>
      <h3>{item.name}</h3>
      <p>{item.description}</p>
      {item.available_until && !item.owned ? (
        <p>
          До {new Date(item.available_until).toLocaleDateString('uk-UA', { dateStyle: 'long' })}
        </p>
      ) : null}
      <div className="eco-card-foot">
        {item.owned ? (
          <p>{item.equipped ? '✓ Зараз на тобі' : '✓ У колекції'}</p>
        ) : item.access === 'paid' ? (
          <Amount value={item.price} />
        ) : null}
        <Button
          look="quiet"
          aria-pressed={trying}
          onClick={() => {
            if (trying) stopTrying();
            else tryOn(item.category, item);
          }}
        >
          {trying ? 'Прибрати перегляд' : 'Приміряти'}
        </Button>
        {item.owned ? (
          <Button
            look={item.equipped ? 'secondary' : 'primary'}
            busy={wear.isPending}
            onClick={() => {
              wear.mutate(
                { [item.category]: item.equipped ? null : item.slug },
                { onSuccess: stopTrying },
              );
            }}
          >
            {item.equipped ? 'Зняти' : 'Вдягнути'}
          </Button>
        ) : item.access === 'exclusive' ? (
          <ButtonLink to="/rewards" look="secondary">
            Як здобути
          </ButtonLink>
        ) : (
          <Button
            onClick={() => {
              onBuy(item);
            }}
          >
            Придбати
          </Button>
        )}
        {wear.isError ? <p role="alert">{wear.error.message}</p> : null}
      </div>
    </li>
  );
}

/** Confirming a purchase, in the same window every other system panel uses. */
function PurchasePanel({
  item,
  name,
  balance,
  onClose,
}: {
  item: Item | null;
  name: string | undefined;
  balance: number;
  onClose: () => void;
}) {
  const purchase = usePurchase();
  const wear = useWear();
  const close = () => {
    purchase.reset();
    wear.reset();
    onClose();
  };
  const bought = purchase.isSuccess;
  const short = item ? item.price - balance : 0;
  return (
    <SystemPanel open={Boolean(item)} onClose={close} title={bought ? 'Твоє!' : 'Придбати?'}>
      {item ? (
        <div className="eco-buy">
          <ItemPreview item={item} name={name} />
          <h3>{item.name}</h3>
          {bought ? (
            <>
              <p role="status">Предмет уже в твоїй колекції.</p>
              <Button
                busy={wear.isPending}
                onClick={() => {
                  wear.mutate(
                    { [item.category]: item.slug },
                    {
                      onSuccess: () => {
                        stopTrying();
                        close();
                      },
                    },
                  );
                }}
              >
                Вдягнути зараз
              </Button>
              <Button look="quiet" onClick={close}>
                Пізніше
              </Button>
            </>
          ) : (
            <>
              <dl>
                <dt>Ціна</dt>
                <dd>
                  <Amount value={item.price} />
                </dd>
                <dt>Твій баланс</dt>
                <dd>
                  <Amount value={balance} />
                </dd>
                <dt>{short > 0 ? 'Бракує' : 'Залишиться'}</dt>
                <dd>
                  <Amount value={Math.abs(short)} />
                </dd>
              </dl>
              {purchase.isError ? <Notice tone="error" title={purchase.error.message} /> : null}
              {short > 0 ? (
                <p>
                  <Link to="/rewards" onClick={close}>
                    Подивись, як заробити ще {sparks(short)} →
                  </Link>
                </p>
              ) : (
                <Button
                  busy={purchase.isPending}
                  onClick={() => {
                    purchase.mutate(item);
                  }}
                >
                  Придбати за {sparks(item.price)}
                </Button>
              )}
              <Button look="quiet" onClick={close}>
                Скасувати
              </Button>
            </>
          )}
        </div>
      ) : null}
    </SystemPanel>
  );
}
