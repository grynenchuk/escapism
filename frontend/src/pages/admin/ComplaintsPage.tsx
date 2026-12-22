import '@/features/feedback/feedback.css';

import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { moment } from '@/features/admin/format';
import { useFilters } from '@/features/admin/hooks';
import { Chips, Choice, Data, Empty, Pager } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { COMPLAINT_STATUSES, REASONS } from '@/features/feedback/labels';
import { WithReason } from '@/features/honours/AdminParts';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';

type Complaint = components['schemas']['AdminComplaint'];
type Query = NonNullable<
  operations['complaint_queue_api_v1_admin_complaints_get']['parameters']['query']
>;

const LIMIT = 25;

export function ComplaintsPage() {
  const { get, set, offset } = useFilters();
  const state = (get('state') || 'open') as NonNullable<Query['state']>;
  const type = get('type') as Complaint['target_type'] | '';
  const params: Query = { state, limit: LIMIT, offset, ...(type ? { target_type: type } : {}) };
  const list = useAdminData(['complaints', params], () =>
    unwrap(api.GET('/api/v1/admin/complaints', { params: { query: params } })),
  );
  return (
    <div className="adm-stack">
      <p className="adm-note">
        Рішення «Вжито заходів» чи «Порушень не знайдено» закриває всі відкриті скарги на той самий
        об'єкт і надсилає відповідь кожному, хто скаржився. Скарг на твої власні тексти тут немає.
      </p>
      <Chips
        label="Стан"
        value={state}
        options={[['open', 'Відкриті'], ...Object.entries(COMPLAINT_STATUSES), ['all', 'Усі']]}
        onChange={(value) => {
          set({ state: value === 'open' ? '' : value });
        }}
      />
      <div className="adm-filters">
        <Choice
          label="На що"
          value={type}
          options={[
            ['', 'На все'],
            ['post', 'Дописи й коментарі'],
            ['work', 'Твори'],
            ['profile', 'Профілі'],
            ['general', 'Загальні'],
          ]}
          onChange={(value) => {
            set({ type: value });
          }}
        />
      </div>
      <Data query={list}>
        {(page) => (
          <>
            {page.items.length ? (
              <ul className="adm-stack" aria-label="Скарги">
                {page.items.map((item) => (
                  <Entry key={item.id} item={item} />
                ))}
              </ul>
            ) : (
              <Empty {...(state === 'open' ? { text: 'Відкритих скарг немає.' } : {})} />
            )}
            <Pager
              total={page.total}
              offset={offset}
              limit={LIMIT}
              onMove={(next) => {
                set({ offset: String(next) });
              }}
            />
          </>
        )}
      </Data>
    </div>
  );
}

function Entry({ item }: { item: Complaint }) {
  const me = useMe();
  const has = (permission: string) =>
    Boolean(me.data?.permissions.some((own) => own === permission));
  const [answer, setAnswer] = useState('');
  const decide = useAdminChange((status: 'reviewing' | 'resolved' | 'rejected') =>
    unwrap(
      api.PUT('/api/v1/admin/complaints/{complaint_id}', {
        params: { path: { complaint_id: item.id } },
        body: { status, answer: status === 'reviewing' ? '' : answer },
      }),
    ),
  );
  const open = item.status === 'new' || item.status === 'reviewing';
  return (
    <li className="grid min-w-0 gap-2 border-t border-rule pt-3">
      <p className="adm-note">
        {REASONS[item.reason]} · {COMPLAINT_STATUSES[item.status]} · {moment(item.created_at)} ·
        скаржиться{' '}
        {has('user.view') ? (
          <Link className="adm-link" to={`/admin/users/${item.reporter.id}`}>
            {item.reporter.alias}
          </Link>
        ) : (
          item.reporter.alias
        )}
        {item.same > 1 ? ` · відкритих скарг на це: ${String(item.same)}` : ''}
      </p>
      <p className="font-medium">{item.target_label}</p>
      {item.excerpt ? <p className="adm-quote">{item.excerpt}</p> : null}
      {item.details ? <p className="fb-reply">{item.details}</p> : null}
      {item.state === 'hidden' ? <p className="adm-note">Уже приховано.</p> : null}
      {item.state === 'gone' ? <p className="adm-note">Уже видалено.</p> : null}
      {item.state === 'closed' ? (
        <p className="adm-note">
          Написано в закритій спільноті чи події: переглянути й приховати можуть лише її модератори.
        </p>
      ) : null}
      <div className="adm-actions">
        {item.link && item.state !== 'gone' && item.state !== 'closed' ? (
          <Link className="adm-link inline-flex min-h-11 items-center" to={item.link}>
            Відкрити
          </Link>
        ) : null}
        {item.state === 'visible' && item.target_id ? (
          <Hide item={item} id={item.target_id} has={has} />
        ) : null}
        {item.target_type === 'profile' && item.target_id && has('user.view') ? (
          <Link
            className="adm-link inline-flex min-h-11 items-center"
            to={`/admin/users/${item.target_id}`}
          >
            Обліковий запис
          </Link>
        ) : null}
      </div>
      {open ? (
        <div className="grid max-w-prose gap-2">
          <TextArea
            label="Відповідь заявнику"
            hint="Необов'язково. Прийде в сповіщення разом із рішенням."
            rows={2}
            maxLength={500}
            value={answer}
            onChange={(event) => {
              setAnswer(event.target.value);
            }}
          />
          <div className="adm-actions">
            {item.status === 'new' ? (
              <Button
                look="quiet"
                busy={decide.isPending}
                onClick={() => {
                  decide.mutate('reviewing');
                }}
              >
                Взяти в роботу
              </Button>
            ) : null}
            <Button
              busy={decide.isPending}
              onClick={() => {
                decide.mutate('resolved');
              }}
            >
              Вжито заходів
            </Button>
            <Button
              look="secondary"
              busy={decide.isPending}
              onClick={() => {
                decide.mutate('rejected');
              }}
            >
              Порушень немає
            </Button>
          </div>
        </div>
      ) : (
        <p className="adm-note">
          {item.decided_by ? `Вирішує: ${item.decided_by}` : 'Вирішено'}
          {item.decided_at ? ` · ${moment(item.decided_at)}` : ''}
          {item.answer ? ` · відповідь: ${item.answer}` : ''}
        </p>
      )}
      {decide.error ? <Notice tone="error" title={decide.error.message} /> : null}
    </li>
  );
}

/** Hiding goes through the moderation of posts and works, with its own reason and record. */
function Hide({
  item,
  id,
  has,
}: {
  item: Complaint;
  id: string;
  has: (permission: string) => boolean;
}) {
  const post = item.target_type === 'post';
  const hide = useAdminChange((reason: string) =>
    post
      ? unwrap(
          api.PUT('/api/v1/admin/posts/{post_id}/hidden', {
            params: { path: { post_id: id } },
            body: { reason },
          }),
        )
      : unwrap(
          api.PUT('/api/v1/admin/works/{work_id}/hidden', {
            params: { path: { work_id: id } },
            body: { reason },
          }),
        ),
  );
  const allowed =
    (post && has('comment.moderate')) || (item.target_type === 'work' && has('work.edit_any'));
  if (!allowed) return null;
  return (
    <WithReason
      label="Приховати"
      name={item.target_label}
      busy={hide.isPending}
      error={hide.error}
      onConfirm={(reason) => {
        hide.mutate(reason);
      }}
    />
  );
}
