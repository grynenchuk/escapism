import { ExternalLink, Eye, EyeOff, FolderTree } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Columns, Figure } from '@/features/admin/charts';
import { count, longDay, moment } from '@/features/admin/format';
import { FORMAT_LABELS, STATE_LABELS, STATE_TONES } from '@/features/admin/labels';
import { AuditRows } from '@/features/admin/tables';
import {
  ActionRow,
  CardHead,
  Choice,
  Confirm,
  Data,
  Empty,
  Panel,
  Status,
} from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { WithReason } from '@/features/honours/AdminParts';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ButtonLink } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';

type Card = components['schemas']['WorkCardAdmin'];

export function WorkAdminPage() {
  const { work_id = '' } = useParams();
  const work = useAdminData(['work', work_id], () =>
    unwrap(api.GET('/api/v1/admin/works/{work_id}', { params: { path: { work_id } } })),
  );
  return <Data query={work}>{(card) => <Details card={card} />}</Data>;
}

function Details({ card }: { card: Card }) {
  const { work } = card;
  const me = useMe();
  const userLink = Boolean(me.data?.permissions.includes('user.view'));
  const path = { params: { path: { work_id: work.id } } };
  const hide = useAdminChange((reason: string) =>
    unwrap(api.PUT('/api/v1/admin/works/{work_id}/hidden', { ...path, body: { reason } })),
  );
  const restore = useAdminChange(() =>
    unwrap(api.DELETE('/api/v1/admin/works/{work_id}/hidden', path)),
  );
  const move = useAdminChange((category_id: string) =>
    unwrap(api.PUT('/api/v1/admin/works/{work_id}/category', { ...path, body: { category_id } })),
  );
  const categories = useAdminData(['category-options'], () =>
    unwrap(api.GET('/api/v1/categories')),
  );
  const failed = restore.error ?? move.error;
  const title = work.title || 'Без назви';

  return (
    <>
      <CardHead
        back={{ to: '/admin/works', label: 'Усі твори' }}
        title={title}
        status={<Status tone={STATE_TONES[work.state]}>{STATE_LABELS[work.state]}</Status>}
      >
        {userLink ? (
          <Link className="adm-link" to={`/admin/users/${work.author_id}`}>
            {work.author}
          </Link>
        ) : (
          <span>{work.author}</span>
        )}
        <span>{FORMAT_LABELS[work.format] ?? work.format}</span>
      </CardHead>
      <Panel title="Що можна зробити">
        <ul className="adm-action-list">
          <ActionRow
            icon={work.hidden_at ? EyeOff : Eye}
            title="Видимість на сайті"
            text={
              work.hidden_at
                ? `Приховано ${moment(work.hidden_at)}: ${work.hidden_reason ?? 'без пояснення'}`
                : 'Приховання зберігає текст: автор бачить причину, а твір можна повернути.'
            }
          >
            {work.hidden_at ? (
              <Confirm
                label="Повернути на сайт"
                question="Твір знову побачать читачі."
                busy={restore.isPending}
                onConfirm={() => {
                  restore.mutate();
                }}
              />
            ) : (
              <WithReason
                label="Приховати твір"
                look="secondary"
                className="adm-danger"
                name={title}
                busy={hide.isPending}
                error={hide.error}
                onConfirm={(reason) => {
                  hide.mutate(reason);
                }}
              />
            )}
          </ActionRow>
          <ActionRow
            icon={FolderTree}
            title="Категорія"
            text="Де читачі знайдуть твір. Зберігається одразу після вибору."
          >
            <Choice
              label="Категорія"
              value={work.category_id ?? ''}
              options={[
                ['', 'Без категорії'],
                ...(categories.data ?? []).map((one) => [one.id, one.label] as const),
              ]}
              onChange={(value) => {
                move.mutate(value);
              }}
            />
          </ActionRow>
          {work.state === 'published' ? (
            <ActionRow
              icon={ExternalLink}
              title="Сторінка на сайті"
              text="Побачити твір так, як його бачать читачі."
            >
              <ButtonLink look="secondary" to={`/works/${work.slug}`}>
                Відкрити на сайті
              </ButtonLink>
            </ActionRow>
          ) : null}
        </ul>
        {failed ? <Notice tone="error" title={failed.message} /> : null}
      </Panel>
      <Panel title="Текст">
        {card.texts.length ? (
          card.texts.map((text, at) => (
            <details key={at} open={card.texts.length === 1}>
              <summary>{text.title || title}</summary>
              <p className="adm-quote">{text.body}</p>
            </details>
          ))
        ) : (
          <Empty text="Чернетку бачить лише автор." />
        )}
      </Panel>
      <div className="adm-tiles">
        <Figure label="Перегляди за весь час" value={count(work.view_count)} />
        <Figure label="Слів" value={count(work.word_count)} />
        <Figure label="Створено" value={longDay(work.created_at.slice(0, 10))} />
        <Figure
          label="Опубліковано"
          value={work.published_at ? longDay(work.published_at.slice(0, 10)) : '—'}
        />
      </div>
      <Panel
        title="Перегляди за 30 днів"
        hint={
          card.views_tracked_since
            ? `Вимірюються з ${longDay(card.views_tracked_since)}.`
            : 'Перегляди по днях ще не зафіксовано.'
        }
      >
        <Columns label="Перегляди" points={card.views} bucket="day" />
      </Panel>
      <Panel title="Історія модерації">
        <AuditRows rows={card.history} />
      </Panel>
    </>
  );
}
