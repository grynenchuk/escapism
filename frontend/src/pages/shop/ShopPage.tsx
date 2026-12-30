import '@/features/economy/economy.css';

import { Gift, Hourglass, Play, RotateCcw, Shirt, Wallet, SlidersHorizontal } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { ReactionShop } from '@/features/reactions/ReactionShop';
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
import { Mirror } from '@/features/economy/Mirror';
import { suits, type Taste, TASTES } from '@/features/economy/outfits';
import { stopTrying, tryOn, usePreview } from '@/features/economy/preview';
import { Amount } from '@/features/economy/Spark';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { SearchField } from '@/shared/components/SearchField';
import { Masthead } from '@/shared/components/Masthead';
import { searchTerm } from '@/shared/lib/search';

import { CATEGORIES, CHANGES, RARITY, RARITY_ORDER, RARITY_PLURAL, TAGS } from './labels';
import { OutfitShelf } from './OutfitShelf';

type Sort = 'featured' | 'cheap' | 'dear' | 'new' | 'rare';
type Rarity = Item['rarity'];

const rank = (item: Item) => RARITY_ORDER.indexOf(item.rarity);

/** Whether a background or an avatar effect moves. */
function moves(item: Item): boolean {
  const value = item.value as {
    motion?: boolean;
    effect?: string;
    style?: string;
    finish?: string;
  };
  return (
    Boolean(value.motion) ||
    item.category === 'effect' ||
    ['holo', 'orbit', 'neon', 'aura'].includes(value.style ?? '') ||
    value.finish === 'holo'
  );
}
type Access = 'all' | Item['access'];
type Owned = 'all' | 'mine' | 'missing';

const SORTS: Record<Sort, (a: Item, b: Item) => number> = {
  featured: (a, b) => a.position - b.position,
  cheap: (a, b) => a.price - b.price || a.position - b.position,
  dear: (a, b) => b.price - a.price || a.position - b.position,
  new: (a, b) => b.created_at.localeCompare(a.created_at) || a.position - b.position,
  rare: (a, b) => rank(b) - rank(a) || b.price - a.price || a.position - b.position,
};

/** The shop and, on its second tab, everything the person already has. */
export function ShopPage() {
  const me = useMe().data;
  const shop = useShop();
  const [params, setParams] = useSearchParams();
  const [access, setAccess] = useState<Access>('all');
  const [owned, setOwned] = useState<Owned>('all');
  const [sort, setSort] = useState<Sort>('featured');
  const [term, setTerm] = useState('');
  const [rarities, setRarities] = useState<Rarity[]>([]);
  const [affordable, setAffordable] = useState(false);
  const [limited, setLimited] = useState(false);
  const [moving, setMoving] = useState(false);
  const [buying, setBuying] = useState<Item | null>(null);
  const collection = params.get('tab') === 'collection';
  const category = params.get('category') as Category | null;
  const only = params.get('item');
  const taste = TASTES.find(([id]) => id === params.get('taste'))?.[0] ?? null;

  const set = (name: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    next.delete('item');
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const balance = shop.data?.balance ?? 0;
  const needle = searchTerm(term).toLocaleLowerCase('uk-UA');
  const filtered = Boolean(
    needle ||
    rarities.length ||
    affordable ||
    limited ||
    moving ||
    access !== 'all' ||
    owned !== 'all',
  );
  const reset = () => {
    setTerm('');
    setRarities([]);
    setAffordable(false);
    setLimited(false);
    setMoving(false);
    setAccess('all');
    setOwned('all');
  };
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters =
    rarities.length +
    [affordable, moving, limited, access !== 'all', owned !== 'all'].filter(Boolean).length;
  const all = (shop.data?.items ?? []).filter((item) => (collection ? item.owned : true));
  const counts = new Map<string, number>();
  for (const item of all) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);

  const items = all
    .filter((item) => (only ? item.slug === only : true))
    .filter((item) => !category || item.category === category)
    .filter((item) => !taste || suits(taste, item.slug))
    .filter(
      (item) =>
        !needle || `${item.name} ${item.description}`.toLocaleLowerCase('uk-UA').includes(needle),
    )
    .filter((item) => !rarities.length || rarities.includes(item.rarity))
    .filter((item) => !affordable || item.owned || item.access !== 'paid' || item.price <= balance)
    .filter((item) => !limited || Boolean(item.available_until))
    .filter((item) => !moving || moves(item))
    .filter((item) => (collection ? item.owned : owned !== 'mine' || item.owned))
    .filter((item) => collection || owned !== 'missing' || !item.owned)
    .filter((item) => access === 'all' || item.access === access)
    .sort(SORTS[sort]);

  return (
    <div className="eco-page eco-shop">
      <title>Магазин · Escapism</title>
      <Masthead
        title="Магазин"
        lead="Обери готовий образ або збери свій. «Приміряти» одразу покаже його на всьому сайті, безкоштовно."
        actions={
          <>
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
          </>
        }
      />

      <div className="eco-nav">
        <div className="eco-chips eco-tabs" role="group" aria-label="Розділ магазину">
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
            Усе <small>{all.length}</small>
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
              {label} <small>{counts.get(id) ?? 0}</small>
            </button>
          ))}
        </div>
      </div>

      <TasteChoice
        taste={taste}
        onChoose={(value) => {
          set('taste', value);
        }}
      />

      {collection || category || only || filtered ? null : (
        <>
          <Mirror />
          {shop.data ? (
            <OutfitShelf items={shop.data.items} balance={balance} taste={taste} />
          ) : null}
        </>
      )}

      <ReactionShop />

      <div className="eco-toolbar">
        <div className="eco-bar">
          <SearchField
            label="Пошук у магазині"
            placeholder="Назва чи опис предмета…"
            value={term}
            onChange={setTerm}
          />
          <label className="eco-sort">
            <span className="sr-only">Сортування</span>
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
              <option value="rare">Спершу найрідкісніші</option>
            </select>
          </label>
          <button
            type="button"
            className="eco-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="shop-filters"
            onClick={() => {
              setFiltersOpen((value) => !value);
            }}
          >
            <SlidersHorizontal aria-hidden="true" size={16} /> Фільтри
            {activeFilters ? <small>{activeFilters}</small> : null}
          </button>
        </div>

        <div id="shop-filters" className="eco-more" hidden={!filtersOpen}>
          <div className="eco-chips eco-rarities" role="group" aria-label="Рідкість">
            {RARITY_ORDER.map((rarity) => (
              <button
                key={rarity}
                type="button"
                className={`is-${rarity}`}
                aria-pressed={rarities.includes(rarity)}
                onClick={() => {
                  setRarities((current) =>
                    current.includes(rarity)
                      ? current.filter((one) => one !== rarity)
                      : [...current, rarity],
                  );
                }}
              >
                <span className="eco-gem" aria-hidden="true" />
                {RARITY_PLURAL[rarity]}
              </button>
            ))}
          </div>
          <div className="eco-chips" role="group" aria-label="Швидкі фільтри">
            {collection ? null : (
              <button
                type="button"
                aria-pressed={affordable}
                onClick={() => {
                  setAffordable((value) => !value);
                }}
              >
                <Wallet aria-hidden="true" size={15} /> Можу дозволити
              </button>
            )}
            <button
              type="button"
              aria-pressed={moving}
              onClick={() => {
                setMoving((value) => !value);
              }}
            >
              <Play aria-hidden="true" size={15} /> Анімовані
            </button>
            <button
              type="button"
              aria-pressed={limited}
              onClick={() => {
                setLimited((value) => !value);
              }}
            >
              <Hourglass aria-hidden="true" size={15} /> Обмежений час
            </button>
            {filtered ? (
              <button type="button" className="eco-chip-reset" onClick={reset}>
                <RotateCcw aria-hidden="true" size={15} /> Скинути
              </button>
            ) : null}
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
                <option value="paid">За Іскорки</option>
                <option value="premium">Преміум</option>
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
          </div>
        </div>
      </div>

      {shop.isPending ? <Loader label="Відчиняємо крамницю…" /> : null}
      {shop.isError ? (
        <ErrorState title="Магазин не відкрився" onRetry={() => void shop.refetch()} />
      ) : null}
      {shop.data ? (
        <p className="eco-quiet eco-found" role="status">
          Знайдено: {items.length}
        </p>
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
        {items.map((item, index) => (
          <ItemCard key={item.id} item={item} index={index} name={me?.alias} onBuy={setBuying} />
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

/** What a person likes, in a word: narrows both the ready-made looks and the single items. */
function TasteChoice({
  taste,
  onChoose,
}: {
  taste: Taste | null;
  onChoose: (taste: Taste | null) => void;
}) {
  return (
    <div className="eco-tastes" role="group" aria-label="Твій смак">
      <span>Мені до душі:</span>
      {TASTES.map(([id, label]) => (
        <button
          key={id}
          type="button"
          className={`is-${id}`}
          aria-pressed={taste === id}
          onClick={() => {
            onChoose(taste === id ? null : id);
          }}
        >
          <span aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}

function ItemCard({
  item,
  index,
  name,
  onBuy,
}: {
  item: Item;
  index: number;
  name: string | undefined;
  onBuy: (item: Item) => void;
}) {
  const wear = useWear();
  const tried = usePreview()[item.category];
  const trying = tried?.slug === item.slug;
  return (
    <li
      className={`eco-card is-${item.rarity} ${item.equipped ? 'is-worn' : ''} ${trying ? 'is-trying' : ''}`}
      // Only the first screenful steps in one after another; later cards just appear.
      style={{ '--i': Math.min(index, 11) } as CSSProperties}
    >
      <ItemPreview item={item} name={name} />
      <div className="eco-tags">
        <span className={`eco-tag is-${item.access}`}>{TAGS[item.access]}</span>
        {item.rarity !== 'common' ? (
          <span className={`eco-tag is-${item.rarity}`}>{RARITY[item.rarity]}</span>
        ) : null}
      </div>
      <h3>{item.name}</h3>
      <p>{item.description}</p>
      {CHANGES[item.category] ? (
        <p className="eco-changes">Змінює: {CHANGES[item.category]}</p>
      ) : null}
      {item.available_until && !item.owned ? (
        <p>
          До {new Date(item.available_until).toLocaleDateString('uk-UA', { dateStyle: 'long' })}
        </p>
      ) : null}
      <div className="eco-card-foot">
        {item.owned ? (
          <p>{item.equipped ? '✓ Зараз на тобі' : '✓ У колекції'}</p>
        ) : item.access === 'paid' ? (
          <p className="eco-price">
            Ціна: <Amount value={item.price} />
          </p>
        ) : null}
        {item.category === 'story' ? null : (
          <Button
            look="quiet"
            aria-pressed={trying}
            aria-label={trying ? 'Прибрати перегляд' : undefined}
            onClick={() => {
              if (trying) stopTrying();
              else tryOn(item.category, item);
            }}
          >
            {trying ? 'Прибрати' : 'Приміряти'}
          </Button>
        )}
        {item.owned && item.category === 'story' ? (
          <ButtonLink to="/community" look="secondary">
            До історій
          </ButtonLink>
        ) : item.owned ? (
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
        ) : item.access === 'premium' ? (
          <ButtonLink to="/premium" look="secondary">
            Відкрити з Преміумом
          </ButtonLink>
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
              {item.category === 'story' ? (
                <p>Чекає на тебе в редакторі історій.</p>
              ) : (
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
              )}
              <Button look="quiet" onClick={close}>
                {item.category === 'story' ? 'Гаразд' : 'Пізніше'}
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
