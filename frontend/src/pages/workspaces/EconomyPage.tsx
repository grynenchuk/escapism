import '@/features/economy/economy.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type SyntheticEvent, useState } from 'react';

import { type Category, DESIGNS, SHOP, sparks } from '@/features/economy/api';
import { ItemPreview } from '@/features/economy/ItemPreview';
import { Amount } from '@/features/economy/Spark';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Guide, type GuideItem } from '@/shared/components/Guide';
import { Helped } from '@/shared/components/Help';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { SearchField } from '@/shared/components/SearchField';
import { Masthead } from '@/shared/components/Masthead';
import { searchTerm } from '@/shared/lib/search';

import { CATEGORIES, RARITY, TAGS } from '../shop/labels';
import { describe } from '../wallet/WalletPage';

type AdminItem = components['schemas']['AdminItemOut'];
type Person = components['schemas']['UserSummary'];

const ITEMS = ['admin', 'shop'] as const;
const LEDGER = ['admin', 'ledger'] as const;
const AUDIT = ['admin', 'audit', 'economy'] as const;

const GUIDES: Record<'items' | 'people' | 'journal', GuideItem[]> = {
  items: [
    {
      title: 'Додати товар',
      text: 'Кнопка «Новий товар». Категорія задає, що це: значок, рамка тощо, а приклад вигляду підставиться сам.',
    },
    {
      title: 'Змінити',
      text: '«Редагувати» відкриває назву, ціну, доступ і вигляд товару.',
    },
    {
      title: 'Прибрати з продажу',
      text: '«Вимкнути» ховає товар із магазину. Увімкнути назад можна будь-коли.',
    },
  ],
  people: [
    {
      title: '1. Знайдіть людину',
      text: 'Пошук за імʼям або поштою, далі «Обрати».',
    },
    {
      title: '2. Іскорки',
      text: 'Впишіть кількість і причину, потім «Нарахувати» або «Списати». Людина побачить причину в сповіщенні.',
    },
    {
      title: '3. Подарунок',
      text: 'Будь-який предмет магазину можна додати людині в колекцію без оплати.',
    },
  ],
  journal: [
    {
      title: 'Операції',
      text: 'Кожен рух Іскорок: кому, скільки та за що.',
    },
    {
      title: 'Дії адміністраторів',
      text: 'Хто з команди створив чи змінив товар, нарахував або списав Іскорки.',
    },
  ],
};

/** For administrators: what the shop sells, who has how many Sparks, and every change made. */
export function EconomyPage() {
  const [tab, setTab] = useState<'items' | 'people' | 'journal'>('items');
  return (
    <div className="eco-page">
      <title>Економіка · Escapism</title>
      <Masthead title="Економіка" lead="Товари магазину, баланси людей та журнал операцій." />
      <div className="eco-chips" role="group" aria-label="Розділ">
        {(
          [
            ['items', 'Товари'],
            ['people', 'Користувачі'],
            ['journal', 'Журнал'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <Guide key={tab} items={GUIDES[tab]} />
      {tab === 'items' ? <Items /> : tab === 'people' ? <People /> : <Journal />}
    </div>
  );
}

function useItems() {
  return useQuery({ queryKey: ITEMS, queryFn: () => unwrap(api.GET('/api/v1/admin/shop/items')) });
}

/** Everything that may show what an administrator just changed. */
function useChanged() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [ITEMS, LEDGER, AUDIT, SHOP, DESIGNS].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
}

function Items() {
  const items = useItems();
  const [editing, setEditing] = useState<AdminItem | 'new' | null>(null);
  const changed = useChanged();
  const toggle = useMutation({
    mutationFn: (item: AdminItem) =>
      unwrap(
        api.PATCH('/api/v1/admin/shop/items/{item_id}', {
          params: { path: { item_id: item.id } },
          body: { is_active: !item.is_active },
        }),
      ),
    onSuccess: changed,
  });
  if (items.isPending) return <Loader label="Завантажуємо товари…" />;
  if (items.isError)
    return <ErrorState title="Товари не завантажились" onRetry={() => void items.refetch()} />;
  if (editing)
    return (
      <ItemForm
        key={editing === 'new' ? 'new' : editing.id}
        item={editing === 'new' ? null : editing}
        all={items.data}
        onClose={() => {
          setEditing(null);
        }}
      />
    );
  return (
    <section className="eco-panel">
      <div className="eco-head">
        <h2>Товари ({items.data.length})</h2>
        <Button
          onClick={() => {
            setEditing('new');
          }}
        >
          Новий товар
        </Button>
      </div>
      <p className="eco-quiet">
        Те, що продається в магазині. Біля кожного видно ціну та скільки людей його мають.
      </p>
      {toggle.isError ? <Notice tone="error" title={toggle.error.message} /> : null}
      {items.data.length === 0 ? (
        <p className="eco-empty">Товарів ще немає. Натисніть «Новий товар».</p>
      ) : null}
      <ul className="eco-list">
        {items.data.map((item) => (
          <li key={item.id}>
            <span>
              {item.name}
              <small>
                {CATEGORIES.find(([id]) => id === item.category)?.[1]} · {TAGS[item.access]}
                {item.access === 'paid' ? ` · ${sparks(item.price)}` : ''} · власників:{' '}
                {item.owners}
                {item.is_active ? '' : ' · вимкнено'}
              </small>
            </span>
            <span className="eco-row">
              <Button
                look="quiet"
                onClick={() => {
                  setEditing(item);
                }}
              >
                Редагувати
              </Button>
              <Button
                look="secondary"
                busy={toggle.isPending && toggle.variables.id === item.id}
                onClick={() => {
                  toggle.mutate(item);
                }}
              >
                {item.is_active ? 'Вимкнути' : 'Увімкнути'}
              </Button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A datetime-local field speaks in local time without a zone. */
function toLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

interface Draft {
  slug: string;
  category: Category;
  name: string;
  description: string;
  access: AdminItem['access'];
  price: string;
  rarity: AdminItem['rarity'];
  value: string;
  unlock_rule: string;
  from: string;
  until: string;
  position: string;
  is_active: boolean;
}

function ItemForm({
  item,
  all,
  onClose,
}: {
  item: AdminItem | null;
  all: AdminItem[];
  onClose: () => void;
}) {
  const changed = useChanged();
  // A working example of the chosen category, so nobody writes a design from nothing.
  const example = (category: Category) =>
    JSON.stringify(all.find((row) => row.category === category)?.value ?? {}, null, 2);
  const [draft, setDraft] = useState<Draft>({
    slug: item?.slug ?? '',
    category: item?.category ?? 'badge',
    name: item?.name ?? '',
    description: item?.description ?? '',
    access: item?.access ?? 'paid',
    price: String(item?.price ?? 100),
    rarity: item?.rarity ?? 'common',
    value: item ? JSON.stringify(item.value, null, 2) : example('badge'),
    unlock_rule: item?.unlock_rule ?? '',
    from: toLocal(item?.available_from),
    until: toLocal(item?.available_until),
    position: String(item?.position ?? 0),
    is_active: item?.is_active ?? true,
  });
  const [preview, setPreview] = useState<File | null>(null);
  const set = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  let value: Record<string, unknown> | null = null;
  try {
    value = JSON.parse(draft.value) as Record<string, unknown>;
  } catch {
    value = null;
  }

  const save = useMutation({
    mutationFn: async () => {
      if (!value) throw new Error('Вигляд має бути правильним JSON.');
      const body = {
        name: draft.name.trim(),
        description: draft.description.trim(),
        access: draft.access,
        price: draft.access === 'paid' ? Number(draft.price) : 0,
        rarity: draft.rarity,
        value,
        unlock_rule: draft.unlock_rule.trim() || null,
        available_from: toIso(draft.from),
        available_until: toIso(draft.until),
        position: Number(draft.position),
        is_active: draft.is_active,
      };
      const saved = item
        ? await unwrap(
            api.PATCH('/api/v1/admin/shop/items/{item_id}', {
              params: { path: { item_id: item.id } },
              body,
            }),
          )
        : await unwrap(
            api.POST('/api/v1/admin/shop/items', {
              body: { ...body, slug: draft.slug.trim(), category: draft.category },
            }),
          );
      if (preview) await upload(saved.id, preview);
    },
    onSuccess: async () => {
      await changed();
      onClose();
    },
    onError: changed,
  });

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    save.mutate();
  };

  return (
    <section className="eco-panel">
      <h2>{item ? `Редагувати «${item.name}»` : 'Новий товар'}</h2>
      <p className="eco-quiet">Зміни побачать у магазині одразу після «Зберегти».</p>
      <form className="eco-form" onSubmit={submit}>
        {item ? null : (
          <>
            <Helped
              about="код товару"
              text="Службова назва латиницею з дефісами, наприклад gold-frame. Після створення не міняється."
            >
              <label>
                Код (латиницею)
                <input
                  required
                  pattern="[a-z0-9][a-z0-9\-]{2,59}"
                  value={draft.slug}
                  onChange={(event) => {
                    set({ slug: event.target.value });
                  }}
                />
              </label>
            </Helped>
            <label>
              Категорія
              <select
                value={draft.category}
                onChange={(event) => {
                  const category = event.target.value as Category;
                  set({ category, value: example(category) });
                }}
              >
                {CATEGORIES.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          Назва
          <input
            required
            minLength={2}
            maxLength={80}
            value={draft.name}
            onChange={(event) => {
              set({ name: event.target.value });
            }}
          />
        </label>
        <label>
          Опис
          <input
            maxLength={300}
            value={draft.description}
            onChange={(event) => {
              set({ description: event.target.value });
            }}
          />
        </label>
        <Helped about="доступ" text="Визначає, як товар отримують. Ціна потрібна лише платному.">
          <label>
            Доступ
            <select
              value={draft.access}
              onChange={(event) => {
                set({ access: event.target.value as AdminItem['access'] });
              }}
            >
              {Object.entries(TAGS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </Helped>
        {draft.access === 'paid' ? (
          <label>
            Ціна в Іскорках
            <input
              type="number"
              min={1}
              max={1_000_000}
              required
              value={draft.price}
              onChange={(event) => {
                set({ price: event.target.value });
              }}
            />
          </label>
        ) : null}
        <label>
          Рідкість
          <select
            value={draft.rarity}
            onChange={(event) => {
              set({ rarity: event.target.value as AdminItem['rarity'] });
            }}
          >
            {Object.entries(RARITY).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Helped
          about="вигляд"
          text="Налаштування оформлення у форматі JSON. Приклад підставляється з наявного товару тієї ж категорії, а нижче видно результат."
        >
          <label>
            Вигляд (JSON)
            <textarea
              rows={9}
              spellCheck={false}
              required
              aria-invalid={!value}
              value={draft.value}
              onChange={(event) => {
                set({ value: event.target.value });
              }}
            />
          </label>
        </Helped>
        {value ? (
          <div style={{ maxWidth: '18rem' }}>
            <ItemPreview
              item={{
                slug: draft.slug || 'new',
                category: draft.category,
                name: draft.name || 'Новий товар',
                value,
                preview_url: item?.preview_url ?? null,
              }}
            />
          </div>
        ) : (
          <p role="alert">Це ще не правильний JSON.</p>
        )}
        <label>
          Зображення-прев’ю (PNG, JPEG або WEBP, до 512 КБ)
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => {
              setPreview(event.target.files?.[0] ?? null);
            }}
          />
        </label>
        <Helped
          about="умова здобуття"
          text="Код правила, за яким ексклюзив видається. Для звичайних товарів лишіть порожнім."
        >
          <label>
            Умова здобуття (для ексклюзивів)
            <input
              list="unlock-rules"
              maxLength={40}
              value={draft.unlock_rule}
              onChange={(event) => {
                set({ unlock_rule: event.target.value });
              }}
            />
            <datalist id="unlock-rules">
              {[...new Set(all.flatMap((row) => row.unlock_rule ?? []))].map((rule) => (
                <option key={rule} value={rule} />
              ))}
            </datalist>
          </label>
        </Helped>
        <label>
          Продається з
          <input
            type="datetime-local"
            value={draft.from}
            onChange={(event) => {
              set({ from: event.target.value });
            }}
          />
        </label>
        <label>
          Продається до
          <input
            type="datetime-local"
            value={draft.until}
            onChange={(event) => {
              set({ until: event.target.value });
            }}
          />
        </label>
        <Helped about="порядок у вітрині" text="Менше число стоїть раніше.">
          <label>
            Порядок у вітрині
            <input
              type="number"
              min={0}
              max={10_000}
              value={draft.position}
              onChange={(event) => {
                set({ position: event.target.value });
              }}
            />
          </label>
        </Helped>
        <label className="eco-row">
          <input
            type="checkbox"
            checked={draft.is_active}
            onChange={(event) => {
              set({ is_active: event.target.checked });
            }}
          />
          Увімкнений
        </label>
        {save.isError ? <Notice tone="error" title={save.error.message} /> : null}
        <div className="eco-row">
          <Button type="submit" busy={save.isPending}>
            Зберегти
          </Button>
          <Button type="button" look="quiet" onClick={onClose}>
            Скасувати
          </Button>
        </div>
      </form>
    </section>
  );
}

/** The image goes as the raw request body, which the typed client does not do. */
async function upload(id: string, file: File) {
  const response = await fetch(`/api/v1/admin/shop/items/${id}/preview`, {
    method: 'PUT',
    body: file,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'escapism', 'Content-Type': file.type },
  });
  if (!response.ok)
    throw new Error('Товар збережено, але зображення не прийнято. Перевір формат і розмір.');
}

function People() {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<Person | null>(null);
  const q = searchTerm(text);
  const found = useQuery({
    queryKey: ['admin', 'people', q],
    queryFn: () => unwrap(api.GET('/api/v1/admin/users', { params: { query: { q, limit: 10 } } })),
  });
  return (
    <div className="eco-columns">
      <section className="eco-panel">
        <h2>Кому</h2>
        <p className="eco-quiet">Знайдіть людину й натисніть «Обрати».</p>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
          }}
        >
          <SearchField
            label="Пошук користувача"
            placeholder="Ім’я або пошта…"
            value={text}
            onChange={setText}
          />
        </form>
        {found.isError ? <Notice tone="error" title={found.error.message} /> : null}
        <ul className="eco-list">
          {found.data?.items.map((person) => (
            <li key={person.id}>
              <span>{person.alias}</span>
              <Button
                look={chosen?.id === person.id ? 'primary' : 'quiet'}
                onClick={() => {
                  setChosen(person);
                }}
              >
                Обрати
              </Button>
            </li>
          ))}
        </ul>
        {found.data?.items.length === 0 ? (
          <p className="eco-empty">Нікого не знайшли. Спробуйте інше імʼя або пошту.</p>
        ) : null}
      </section>
      {chosen ? (
        <Account key={chosen.id} person={chosen} />
      ) : (
        <p className="eco-empty">Тут зʼявляться баланс і дії, щойно ви оберете людину.</p>
      )}
    </div>
  );
}

function Account({ person }: { person: Person }) {
  const changed = useChanged();
  const client = useQueryClient();
  const items = useItems();
  const key = ['admin', 'balance', person.id];
  const balance = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/wallet/{user_id}', { params: { path: { user_id: person.id } } }),
      ),
  });
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [item, setItem] = useState('');
  // One id per intended operation: pressing twice, or retrying after a lost answer, pays once.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());

  const adjust = useMutation({
    mutationFn: (sign: 1 | -1) =>
      unwrap(
        api.POST('/api/v1/admin/wallet/{user_id}/adjustments', {
          params: { path: { user_id: person.id } },
          body: { amount: sign * Number(amount), note: note.trim(), request_id: requestId },
        }),
      ),
    onSuccess: async () => {
      setAmount('');
      setNote('');
      setRequestId(crypto.randomUUID());
      await client.invalidateQueries({ queryKey: key });
      await changed();
    },
  });
  const grant = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/admin/shop/items/{item_id}/grants', {
          params: { path: { item_id: item } },
          body: { user_id: person.id },
        }),
      ),
    onSuccess: changed,
  });
  const ready = Number.isInteger(Number(amount)) && Number(amount) > 0 && note.trim().length >= 3;

  return (
    <section className="eco-panel">
      <h2>{person.alias}</h2>
      {balance.data ? <Amount value={balance.data.balance} size={28} /> : null}
      <div className="eco-form">
        <h3 className="is-wide">Іскорки</h3>
        <p className="eco-quiet is-wide">
          Обидва поля обовʼязкові, причина — щонайменше 3 символи.
        </p>
        <label>
          Скільки Іскорок
          <input
            type="number"
            min={1}
            max={1_000_000}
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setRequestId(crypto.randomUUID());
            }}
          />
        </label>
        <label>
          Причина (побачить людина)
          <input
            maxLength={300}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setRequestId(crypto.randomUUID());
            }}
          />
        </label>
        <div className="eco-row is-wide">
          <Button
            disabled={!ready}
            busy={adjust.isPending}
            onClick={() => {
              adjust.mutate(1);
            }}
          >
            Нарахувати
          </Button>
          <Button
            look="secondary"
            disabled={!ready}
            busy={adjust.isPending}
            onClick={() => {
              adjust.mutate(-1);
            }}
          >
            Списати
          </Button>
        </div>
        {adjust.isError ? <Notice tone="error" title={adjust.error.message} /> : null}
        {adjust.isSuccess ? <Notice tone="success" title="Баланс змінено." /> : null}
        <h3 className="is-wide">Подарунок</h3>
        <p className="eco-quiet is-wide">
          Предмет одразу зʼявиться в колекції, Іскорки не списуються.
        </p>
        <label>
          Подарувати предмет
          <select
            value={item}
            onChange={(event) => {
              setItem(event.target.value);
              grant.reset();
            }}
          >
            <option value="">Обери предмет</option>
            {items.data?.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <Button
          look="secondary"
          disabled={!item}
          busy={grant.isPending}
          onClick={() => {
            grant.mutate();
          }}
        >
          Подарувати
        </Button>
        {grant.isError ? <Notice tone="error" title={grant.error.message} /> : null}
        {grant.isSuccess ? <Notice tone="success" title="Предмет у колекції людини." /> : null}
      </div>
    </section>
  );
}

const ACTIONS: Record<string, string> = {
  'wallet.grant': 'Нарахування',
  'wallet.deduct': 'Списання',
  'shop.item_create': 'Створено товар',
  'shop.item_update': 'Змінено товар',
  'shop.item_preview': 'Нове прев’ю',
  'shop.item_grant': 'Подаровано предмет',
  'shop.grant': 'Подаровано предмет',
};

function Journal() {
  const ledger = useQuery({
    queryKey: LEDGER,
    queryFn: () =>
      unwrap(api.GET('/api/v1/admin/wallet/transactions', { params: { query: { limit: 50 } } })),
  });
  const audit = useQuery({
    queryKey: AUDIT,
    queryFn: () => unwrap(api.GET('/api/v1/admin/audit', { params: { query: { limit: 100 } } })),
  });
  const actions = audit.data?.items.filter((entry) => /^(wallet|shop)\./.test(entry.action));
  return (
    <div className="eco-columns">
      <section className="eco-panel">
        <h2>Останні операції з Іскорками</h2>
        {ledger.isPending ? <Loader label="Завантажуємо…" /> : null}
        {ledger.isError ? <Notice tone="error" title={ledger.error.message} /> : null}
        <p className="eco-quiet">Останні 50 записів, найновіші зверху.</p>
        {ledger.data?.items.length === 0 ? <p className="eco-empty">Операцій ще не було.</p> : null}
        <ul className="eco-list">
          {ledger.data?.items.map((row) => (
            <li key={row.id}>
              <span>
                {row.user_alias ?? 'Видалений обліковий запис'}
                <small>
                  {describe(row)} · {new Date(row.created_at).toLocaleString('uk-UA')}
                </small>
              </span>
              <span className={row.amount > 0 ? 'eco-gain' : 'eco-loss'}>
                <Amount value={row.amount} signed />
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="eco-panel">
        <h2>Дії адміністраторів</h2>
        {audit.isError ? <Notice tone="error" title={audit.error.message} /> : null}
        <p className="eco-quiet">Що змінювали в магазині та гаманцях.</p>
        {actions?.length === 0 ? <p className="eco-empty">Поки без змін.</p> : null}
        <ul className="eco-list">
          {actions?.map((entry) => (
            <li key={entry.id}>
              <span>
                {ACTIONS[entry.action] ?? entry.action}: {entry.target_label}
                <small>
                  {entry.actor_label} · {new Date(entry.created_at).toLocaleString('uk-UA')}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
