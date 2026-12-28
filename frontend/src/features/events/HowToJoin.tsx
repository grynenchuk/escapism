import './how-to-join.css';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { Button, ButtonLink } from '@/shared/components/Button';
import { plural } from '@/shared/lib/plural';

import type { EventItem } from './types';

const DAY = 86_400_000;

/** How much time there still is, in words a person reads at a glance. */
function timeLeft(ends: string | null | undefined): string {
  if (!ends) return '';
  const days = Math.ceil((Date.parse(ends) - Date.now()) / DAY);
  if (days <= 0) return '';
  if (days === 1) return 'Останній день';
  return `Лишилось ${String(days)} ${plural(days, 'день', 'дні', 'днів')}`;
}

/**
 * What one has to do to take part in an event that gathers works by a tag: three steps, each ticked
 * once it is done, so nobody has to ask whether they did it right.
 */
export function HowToJoin({ event, tag }: { event: EventItem; tag: string }) {
  const me = useMe().data;
  // The same list the «Твори» section shows, so the two never disagree.
  const works = useQuery({
    queryKey: ['events', 'works', tag],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { tag, limit: 100 } } })),
  });
  const [copied, setCopied] = useState(false);
  const joined = event.my_status === 'going';
  const mine = me ? (works.data?.items ?? []).filter((work) => work.author.slug === me.slug) : [];
  const sent = mine.length > 0;
  const left = timeLeft(event.ends_at);
  return (
    <section className="how-join" aria-labelledby="how-join-title">
      <header>
        <h2 id="how-join-title">Як узяти участь</h2>
        {left ? <strong className="how-join-left">{left}</strong> : null}
      </header>
      {sent ? (
        <p role="status" className="how-join-done">
          ✓ Твій твір уже в події:{' '}
          <Link to={`/works/${mine[0]?.slug ?? ''}`}>{mine[0]?.title}</Link>
        </p>
      ) : null}
      <ol>
        <li data-done={joined || undefined}>
          <strong>Натисни «Взяти участь»</strong>
          <span>{joined ? 'Зроблено: ти в списку учасників.' : 'Кнопка вгорі сторінки.'}</span>
        </li>
        <li data-done={sent || undefined}>
          <strong>Опублікуй твір із міткою події</strong>
          <span>
            Впиши <b>{tag}</b> у поле «Мітки» твору. Хештег у назві чи тексті не рахується.
          </span>
          <span className="how-join-actions">
            <Button
              look="secondary"
              onClick={() => {
                void navigator.clipboard.writeText(tag).then(() => {
                  setCopied(true);
                });
              }}
            >
              {copied ? '✓ Мітку скопійовано' : 'Скопіювати мітку'}
            </Button>
            {me?.permissions.includes('work.create') ? (
              <ButtonLink to="/author">Написати твір</ButtonLink>
            ) : null}
          </span>
        </li>
        <li data-done={sent || undefined}>
          <strong>Перевір, чи твір зʼявився</strong>
          <span>
            {sent
              ? 'Так: його видно у вкладці «Твори».'
              : 'Він має бути у вкладці «Твори» на цій сторінці.'}
          </span>
        </li>
      </ol>
    </section>
  );
}
