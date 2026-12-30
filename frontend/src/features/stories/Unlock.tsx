import { LoaderCircle } from 'lucide-react';
import { Link } from 'react-router';

import { type Item, sparks, usePurchase, useWallet } from '@/features/economy/api';

/** The story wears something not bought yet: here it is bought, for the price written on the button. */
export function Unlock({ item }: { item: Item }) {
  const purchase = usePurchase();
  const balance = useWallet().data?.balance;
  const short = balance === undefined ? 0 : item.price - balance;
  return (
    <div className="st-toast st-unlock" role="status">
      <span>
        {item.name}
        <small>
          {purchase.isError
            ? purchase.error.message
            : short > 0
              ? `Бракує: ${sparks(short)}`
              : 'Приміряно. Щоб опублікувати, відкрий її назавжди.'}
        </small>
      </span>
      {short > 0 ? (
        // Beside the story and not in its place: it is not kept anywhere yet.
        <Link to="/rewards" target="_blank">
          Заробити
        </Link>
      ) : (
        <button
          type="button"
          disabled={purchase.isPending}
          onClick={() => {
            purchase.mutate(item);
          }}
        >
          {purchase.isPending ? (
            <LoaderCircle aria-hidden="true" size={16} className="st-spin" />
          ) : null}
          Відкрити за {sparks(item.price)}
        </button>
      )}
    </div>
  );
}
