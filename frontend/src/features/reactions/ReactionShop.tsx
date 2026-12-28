import './reaction-shop.css';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

import { BOUGHT_REACTIONS } from './kinds';
import { REACTION_SHELF, useReactionShelf } from './owned';
import { PoeticIcon } from './PoeticIcon';

/** Reactions for Sparks: bought once, then offered in posts, comments and chats. */
export function ReactionShop() {
  const shelf = useReactionShelf();
  const client = useQueryClient();
  // A price is paid only on the second press, on the button that names it.
  const [asked, setAsked] = useState('');
  const buy = useMutation({
    mutationFn: (kind: string) =>
      unwrap(api.POST('/api/v1/reactions/{kind}/buy', { params: { path: { kind } } })),
    onSuccess: (updated) => {
      setAsked('');
      client.setQueryData(REACTION_SHELF, updated);
      // The balance on screen has changed.
      return Promise.all(
        [['wallet'], ['shop']].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
  const section = useRef<HTMLElement>(null);
  const loaded = Array.isArray(shelf.data) && shelf.data.length > 0;
  // Who came by the «Ще реакції» link is brought here once there is something to see.
  useEffect(() => {
    if (loaded && window.location.hash === '#reactions') section.current?.scrollIntoView();
  }, [loaded]);
  if (!Array.isArray(shelf.data) || !shelf.data.length) return null;
  return (
    <section
      ref={section}
      id="reactions"
      className="reaction-shop"
      aria-labelledby="reaction-shop-title"
    >
      <h2 id="reaction-shop-title">Реакції</h2>
      <p>Купуєш один раз і ставиш у дописах, коментарях та чатах.</p>
      {buy.error ? <Notice tone="error" title={buy.error.message} /> : null}
      <ul>
        {shelf.data.map(({ kind, price, owned }) => {
          const found = BOUGHT_REACTIONS.find((one) => one.kind === kind);
          if (!found) return null;
          return (
            <li key={kind} data-owned={owned || undefined}>
              <PoeticIcon kind={found.kind} size={56} animate />
              <strong>{found.label}</strong>
              {owned ? (
                <span>✓ Твоя</span>
              ) : (
                <Button
                  look={asked === kind ? 'primary' : 'secondary'}
                  disabled={buy.isPending}
                  aria-label={`${asked === kind ? 'Так, купити' : 'Купити'}: ${found.label}, ${String(price)} Іскорок`}
                  onClick={() => {
                    if (asked === kind) buy.mutate(kind);
                    else setAsked(kind);
                  }}
                >
                  {asked === kind ? `Так, за ${String(price)} ✦` : `${String(price)} ✦`}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
