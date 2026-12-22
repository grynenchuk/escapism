import './economy.css';

import { ArrowLeftRight, Check, Eye, X } from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '@/shared/components/Button';

import { type Category, type Item, useShop, useWear } from './api';
import { peek, type Preview, stopTrying, usePreview, useTried } from './preview';

/** Shown while something is tried on: keep it or take it off, from any page. */
export function PreviewBar() {
  const preview = useTried();
  return Object.keys(preview).length ? <Bar preview={preview} /> : null;
}

function Bar({ preview }: { preview: Preview }) {
  const shop = useShop();
  const wear = useWear();
  const hidden = usePreview() !== preview;
  const tried = Object.entries(preview);
  const missing = tried
    .map(([, design]) => shop.data?.items.find((item) => item.slug === design?.slug))
    .filter((item): item is Item => Boolean(item) && !item?.owned);
  const names = tried.map(([, design]) => design?.name ?? 'стандартний вигляд').join(', ');

  const keep = () => {
    const slots = Object.fromEntries(
      tried.map(([category, design]) => [category, design?.slug ?? null]),
    ) as Partial<Record<Category, string | null>>;
    wear.mutate(slots, { onSuccess: stopTrying });
  };

  return (
    <section className="eco-preview-bar" aria-label="Попередній перегляд">
      <p>
        <Eye aria-hidden="true" size={18} />
        <span>
          <strong>{hidden ? 'Так було' : 'Попередній перегляд'}</strong>
          <small>{names}</small>
          {missing.length ? (
            <small>
              Щоб залишити, спершу здобудь:{' '}
              <Link to={`/shop?item=${missing[0]?.slug ?? ''}`} onClick={stopTrying}>
                {missing.map((item) => item.name).join(', ')}
              </Link>
            </small>
          ) : null}
          {wear.isError ? <small role="alert">{wear.error.message}</small> : null}
        </span>
      </p>
      <div>
        <Button
          look="quiet"
          aria-pressed={hidden}
          onClick={() => {
            peek(!hidden);
          }}
        >
          <ArrowLeftRight aria-hidden="true" size={16} /> {hidden ? 'Як стане' : 'Як було'}
        </Button>
        <Button look="secondary" onClick={stopTrying}>
          <X aria-hidden="true" size={16} /> Скасувати
        </Button>
        <Button
          onClick={keep}
          busy={wear.isPending}
          disabled={!shop.data || Boolean(missing.length)}
        >
          <Check aria-hidden="true" size={16} /> Застосувати
        </Button>
      </div>
    </section>
  );
}
