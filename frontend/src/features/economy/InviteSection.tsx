import { useQuery } from '@tanstack/react-query';
import { Check, Copy } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

import { INVITATIONS, plural, sparks } from './api';

/** One's own link for friends, what it gives and what it has brought. */
export function InviteSection() {
  const query = useQuery({
    queryKey: INVITATIONS,
    queryFn: () => unwrap(api.GET('/api/v1/me/invitations')),
  });
  const field = useRef<HTMLInputElement>(null);
  const label = useId();
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const mine = query.data;

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setState('copied');
    } catch {
      // Without permission the link is selected, so it can be copied by hand.
      field.current?.select();
      setState('manual');
    }
  };

  return (
    <section className="rw-section rw-invite" aria-labelledby="rw-invite">
      <h2 id="rw-invite">Запроси друга</h2>
      {query.isPending ? <Skeleton variant="text" count={1} /> : null}
      {query.isError ? (
        <ErrorState
          compact
          title="Запрошення не завантажились"
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {mine ? (
        <>
          <p>
            Тобі {sparks(mine.bonus_inviter)}, другові {sparks(mine.bonus_friend)}. А ще за
            запрошених є окремі досягнення.
          </p>
          <label htmlFor={label}>Твоє посилання</label>
          <div className="rw-link">
            <input
              ref={field}
              id={label}
              readOnly
              value={mine.link}
              onFocus={(event) => {
                event.target.select();
              }}
            />
            <Button
              className="rw-button"
              onClick={() => {
                void copy(mine.link);
              }}
            >
              {state === 'copied' ? (
                <Check aria-hidden="true" className="size-4" />
              ) : (
                <Copy aria-hidden="true" className="size-4" />
              )}
              {state === 'copied' ? 'Скопійовано' : 'Копіювати'}
            </Button>
          </div>
          <p role="status" className="eco-quiet">
            {state === 'manual' ? 'Посилання виділено, скопіюй його вручну.' : ''}
          </p>
          <p>
            Зареєструвалися: <strong>{mine.joined}</strong>, прижилися:{' '}
            <strong>{mine.settled}</strong>
          </p>
          <p className="eco-quiet">
            Бонус приходить, коли друг підтвердить пошту, зайде в {mine.visits_needed}{' '}
            {plural(mine.visits_needed, 'різний день', 'різні дні', 'різних днів')} і опублікує твір
            або залишить два змістовні коментарі. За місяць оплачуються до {mine.month_limit}{' '}
            друзів, решта переходить на наступний.
          </p>
        </>
      ) : null}
    </section>
  );
}
