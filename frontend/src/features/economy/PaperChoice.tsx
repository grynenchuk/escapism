import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';

import { useShop, useWear } from './api';
import type { PaperValue } from './paper';
import { stopTrying } from './preview';

/** The sheets a person owns, to change the paper without leaving the text. */
export function PaperChoice() {
  const worn = useMe().data?.appearance['paper'];
  const shop = useShop();
  const wear = useWear();
  const sheets = shop.data?.items.filter((item) => item.category === 'paper' && item.owned) ?? [];
  if (!shop.data) return null;

  const put = (paper: string | null) => {
    wear.mutate({ paper }, { onSuccess: stopTrying });
  };
  return (
    <section className="draft-card" aria-label="Папір">
      <div className="draft-paper-head">
        <strong>Папір</strong>
        <Link to="/shop?category=paper">Більше в магазині</Link>
      </div>
      <div className="paper-choice">
        <button
          type="button"
          aria-label="Без паперу"
          title="Без паперу"
          aria-pressed={!worn}
          disabled={wear.isPending}
          onClick={() => {
            put(null);
          }}
        >
          —
        </button>
        {sheets.map((sheet) => {
          const value = sheet.value as unknown as PaperValue;
          return (
            <button
              key={sheet.id}
              type="button"
              aria-label={sheet.name}
              title={sheet.name}
              aria-pressed={worn === sheet.slug}
              disabled={wear.isPending}
              style={{ background: value.paper, color: value.ink }}
              onClick={() => {
                put(sheet.slug);
              }}
            >
              Аа
            </button>
          );
        })}
      </div>
      {wear.isError ? <small role="alert">{wear.error.message}</small> : null}
    </section>
  );
}
