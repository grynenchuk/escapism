import { Check } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { type Item, plural, sparks, usePurchase, useWear } from '@/features/economy/api';
import { MiniPage } from '@/features/economy/MiniPage';
import {
  type Outfit,
  outfitPreview,
  OUTFITS,
  piecesOf,
  type Taste,
  wears,
} from '@/features/economy/outfits';
import { overlay, stopTrying, tryOutfit, useTried } from '@/features/economy/preview';
import { Amount } from '@/features/economy/Spark';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { CATEGORIES } from './labels';

/** Ready-made looks: one press dresses the whole site. */
export function OutfitShelf({
  items,
  balance,
  taste,
}: {
  items: Item[];
  balance: number;
  taste: Taste | null;
}) {
  const worn = useMe().data?.appearance ?? {};
  const tried = useTried();
  const [chosen, setChosen] = useState<Outfit | null>(null);
  const outfits = OUTFITS.filter((outfit) => !taste || outfit.taste === taste)
    .map((outfit) => ({ outfit, pieces: piecesOf(outfit, items) }))
    // One or two leftovers of a set are not a look.
    .filter(({ pieces }) => pieces.length > 2);
  if (!outfits.length) return null;
  const trying = Object.keys(tried).length > 0;

  return (
    <section className="outfits" aria-labelledby="outfits-title">
      <div className="eco-head">
        <h2 id="outfits-title">Готові образи</h2>
        <p>Один дотик змінює все: кольори, шрифт, форму, тло й папір.</p>
      </div>
      <ul>
        {outfits.map(({ outfit, pieces }) => {
          const missing = pieces.filter((piece) => !piece.owned);
          const on = trying && wears(overlay(worn, tried), pieces);
          const piece = (category: Item['category']) =>
            pieces.find((one) => one.category === category);
          return (
            <li key={outfit.id} className={on ? 'is-trying' : undefined}>
              <MiniPage
                title={outfit.name}
                line="Рядок, який хочеться перечитати."
                look={{
                  theme: piece('theme'),
                  font: piece('font'),
                  style: piece('style'),
                  background: piece('background'),
                }}
              />
              <h3>{outfit.name}</h3>
              <p>{outfit.about}</p>
              <div className="outfit-foot">
                <Button
                  look="secondary"
                  aria-pressed={on}
                  aria-label={
                    on ? `Зняти образ «${outfit.name}»` : `Приміряти образ «${outfit.name}»`
                  }
                  onClick={() => {
                    if (on) stopTrying();
                    else tryOutfit(outfitPreview(pieces));
                  }}
                >
                  {on ? 'Прибрати' : 'Приміряти'}
                </Button>
                {!trying && wears(worn, pieces) ? (
                  <span className="outfit-worn">
                    <Check aria-hidden="true" size={16} /> На тобі
                  </span>
                ) : (
                  <Button
                    aria-label={`Вдягнути образ «${outfit.name}»`}
                    onClick={() => {
                      setChosen(outfit);
                    }}
                  >
                    {missing.length ? (
                      <Amount value={missing.reduce((sum, one) => sum + one.price, 0)} />
                    ) : (
                      'Вдягнути'
                    )}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <OutfitPanel
        key={chosen?.id}
        outfit={chosen}
        pieces={chosen ? piecesOf(chosen, items) : []}
        balance={balance}
        onClose={() => {
          setChosen(null);
        }}
      />
    </section>
  );
}

/** Says what is still to be bought, buys it and puts the whole look on. */
function OutfitPanel({
  outfit,
  pieces,
  balance,
  onClose,
}: {
  outfit: Outfit | null;
  pieces: Item[];
  balance: number;
  onClose: () => void;
}) {
  const purchase = usePurchase();
  const wear = useWear();
  const [busy, setBusy] = useState(false);
  const missing = pieces.filter((piece) => !piece.owned);
  const price = missing.reduce((sum, piece) => sum + piece.price, 0);
  const short = price - balance;
  const error = purchase.error ?? wear.error;

  const dress = async () => {
    setBusy(true);
    try {
      // One by one: if something stops halfway, what is bought stays bought and is not charged again.
      for (const piece of missing) await purchase.mutateAsync(piece);
      const slots = Object.entries(outfitPreview(pieces)).map(([category, piece]) => [
        category,
        piece?.slug ?? null,
      ]);
      await wear.mutateAsync(Object.fromEntries(slots) as Parameters<typeof wear.mutateAsync>[0]);
      stopTrying();
      onClose();
    } catch {
      // The mutation keeps its error, and it is shown below.
    } finally {
      setBusy(false);
    }
  };

  return (
    <SystemPanel open={Boolean(outfit)} onClose={onClose} title={outfit?.name ?? 'Образ'}>
      <div className="eco-buy">
        <p>
          {missing.length
            ? `Щоб зібрати образ, бракує ${String(missing.length)} ${plural(missing.length, 'речі', 'речей', 'речей')}.`
            : 'Усе вже твоє. Образ замінить поточні кольори, шрифт, стиль, тло й папір.'}
        </p>
        <dl>
          {pieces.map((piece) => (
            <div key={piece.id} className="outfit-line">
              <dt>
                {piece.name} <small>{CATEGORIES.find(([id]) => id === piece.category)?.[1]}</small>
              </dt>
              <dd>{piece.owned ? '✓ є' : <Amount value={piece.price} />}</dd>
            </div>
          ))}
        </dl>
        {error ? <Notice tone="error" title={error.message} /> : null}
        {short > 0 ? (
          <p>
            <Link to="/rewards" onClick={onClose}>
              Подивись, як заробити ще {sparks(short)} →
            </Link>
          </p>
        ) : (
          <Button busy={busy} onClick={() => void dress()}>
            {missing.length ? `Придбати й вдягнути за ${sparks(price)}` : 'Вдягнути образ'}
          </Button>
        )}
        <Button look="quiet" onClick={onClose}>
          Скасувати
        </Button>
      </div>
    </SystemPanel>
  );
}
