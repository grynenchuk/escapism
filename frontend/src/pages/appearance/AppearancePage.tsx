import '@/features/economy/economy.css';

import { useMe } from '@/features/auth/session';
import { type Category, type Item, useResetAppearance, useShop } from '@/features/economy/api';
import { UserBadge } from '@/features/economy/Cosmetics';
import { ItemPreview } from '@/features/economy/ItemPreview';
import { ModeSwitch } from '@/features/economy/ModeSwitch';
import { overlay, stopTrying, tryOn, usePreview } from '@/features/economy/preview';
import { Avatar } from '@/features/shell/AppShell';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { Masthead } from '@/shared/components/Masthead';

import { CATEGORIES } from '../shop/labels';

/** Choosing from what is owned. A choice is only tried on until "Застосувати" in the bar below. */
export function AppearancePage() {
  const me = useMe().data;
  const shop = useShop();
  const preview = usePreview();
  const reset = useResetAppearance();
  const shown = overlay(me?.appearance ?? {}, preview);

  return (
    <div className="eco-page">
      <title>Оформлення · Escapism</title>
      <Masthead
        title="Оформлення"
        lead="Обери, приміряй і застосуй. Те, чого ще немає, чекає в магазині."
        actions={
          <>
            <ButtonLink to="/shop?tab=collection" look="secondary">
              Моя колекція
            </ButtonLink>
            <Button
              look="secondary"
              busy={reset.isPending}
              onClick={() => {
                reset.mutate(undefined, { onSuccess: stopTrying });
              }}
            >
              Стандартне оформлення
            </Button>
          </>
        }
      />
      {reset.isError ? <Notice tone="error" title={reset.error.message} /> : null}

      {me ? (
        <section className="eco-panel" aria-label="Так тебе бачать інші">
          <p className="eco-quiet">Так тебе бачать інші</p>
          <div className="eco-row">
            <Avatar name={me.alias} size="lg" appearance={shown} />
            <strong>
              {me.alias}
              <UserBadge appearance={shown} size={20} />
            </strong>
          </div>
          <div className="eco-row">
            <span className="eco-quiet">Світла чи темна:</span>
            <ModeSwitch />
          </div>
        </section>
      ) : null}

      {shop.isPending ? <Loader label="Відчиняємо шафу…" /> : null}
      {shop.isError ? (
        <ErrorState title="Колекція не завантажилась" onRetry={() => void shop.refetch()} />
      ) : null}
      {shop.data
        ? CATEGORIES.map(([category, label]) => (
            <Slot
              key={category}
              category={category}
              label={label}
              items={shop.data.items.filter((item) => item.category === category && item.owned)}
              current={shown[category]}
            />
          ))
        : null}
    </div>
  );
}

function Slot({
  category,
  label,
  items,
  current,
}: {
  category: Category;
  label: string;
  items: Item[];
  current: string | undefined;
}) {
  return (
    <section className="eco-panel">
      <div className="eco-head">
        <h2>{label}</h2>
        <ButtonLink to={`/shop?category=${category}`} look="quiet">
          Більше в магазині →
        </ButtonLink>
      </div>
      <div className="eco-slot" role="group" aria-label={label}>
        <button
          type="button"
          aria-pressed={!current}
          onClick={() => {
            tryOn(category, null);
          }}
        >
          <span className="eco-preview">Без змін</span>
          Стандарт
        </button>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={current === item.slug}
            onClick={() => {
              tryOn(category, item);
            }}
          >
            <ItemPreview item={item} />
            {item.name}
          </button>
        ))}
      </div>
    </section>
  );
}
