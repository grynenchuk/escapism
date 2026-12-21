import { Link, useParams } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { Columns, Figure } from '@/features/admin/charts';
import { count, longDay, moment } from '@/features/admin/format';
import { FORMAT_LABELS, STATE_LABELS } from '@/features/admin/labels';
import { AuditRows } from '@/features/admin/tables';
import { Choice, Confirm, Data, Empty, Panel } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { WithReason } from '@/features/honours/AdminParts';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Notice } from '@/shared/components/Notice';

type Card = components['schemas']['WorkCardAdmin'];

export function WorkAdminPage() {
  const { work_id = '' } = useParams();
  const work = useAdminData(['work', work_id], () =>
    unwrap(api.GET('/api/v1/admin/works/{work_id}', { params: { path: { work_id } } })),
  );
  return (
    <>
      <p>
        <Link className="adm-link" to="/admin/works">
          ← Усі твори
        </Link>
      </p>
      <Data query={work}>{(card) => <Details card={card} />}</Data>
    </>
  );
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
      <Panel title={title}>
        <dl className="adm-facts">
          <div>
            <dt>Автор</dt>
            <dd>
              {userLink ? (
                <Link className="adm-link" to={`/admin/users/${work.author_id}`}>
                  {work.author}
                </Link>
              ) : (
                work.author
              )}
            </dd>
          </div>
          <div>
            <dt>Стан</dt>
            <dd>{STATE_LABELS[work.state]}</dd>
          </div>
          <div>
            <dt>Формат</dt>
            <dd>{FORMAT_LABELS[work.format] ?? work.format}</dd>
          </div>
          <div>
            <dt>Створено</dt>
            <dd>{moment(work.created_at)}</dd>
          </div>
          <div>
            <dt>Опубліковано</dt>
            <dd>{moment(work.published_at)}</dd>
          </div>
          {work.hidden_at ? (
            <div>
              <dt>Приховано</dt>
              <dd>
                {moment(work.hidden_at)}: {work.hidden_reason}
              </dd>
            </div>
          ) : null}
        </dl>
        {work.state === 'published' ? (
          <p>
            <Link className="adm-link" to={`/works/${work.slug}`}>
              Відкрити на сайті
            </Link>
          </p>
        ) : null}
        <div className="adm-actions">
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
              name={title}
              busy={hide.isPending}
              error={hide.error}
              onConfirm={(reason) => {
                hide.mutate(reason);
              }}
            />
          )}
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
        </div>
        {failed ? <Notice tone="error" title={failed.message} /> : null}
        <p className="adm-note">
          Приховання зберігає текст: автор бачить причину, а твір можна повернути.
        </p>
      </Panel>
      <div className="adm-tiles">
        <Figure label="Перегляди за весь час" value={count(work.view_count)} />
        <Figure label="Слів" value={count(work.word_count)} />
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
      <Panel title="Історія модерації">
        <AuditRows rows={card.history} />
      </Panel>
    </>
  );
}
