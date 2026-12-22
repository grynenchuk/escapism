import '@/features/feedback/feedback.css';

import { useState } from 'react';
import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { moment } from '@/features/admin/format';
import { useFilters } from '@/features/admin/hooks';
import { Chips, Choice, Data, Empty, Pager } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { CATEGORIES, SUGGESTION_STATUSES, type SuggestionStatus } from '@/features/feedback/labels';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { Button } from '@/shared/components/Button';
import { SelectField, TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';

type Suggestion = components['schemas']['AdminSuggestion'];
type Query = NonNullable<
  operations['suggestion_queue_api_v1_admin_suggestions_get']['parameters']['query']
>;

const LIMIT = 25;

export function SuggestionsPage() {
  const { get, set, offset } = useFilters();
  const state = (get('state') || 'open') as NonNullable<Query['state']>;
  const category = get('category') as Suggestion['category'] | '';
  const params: Query = { state, limit: LIMIT, offset, ...(category ? { category } : {}) };
  const list = useAdminData(['suggestions', params], () =>
    unwrap(api.GET('/api/v1/admin/suggestions', { params: { query: params } })),
  );
  return (
    <div className="adm-stack">
      <p className="adm-note">Коли змінюється стан чи відповідь, автор отримує сповіщення.</p>
      <Chips
        label="Стан"
        value={state}
        options={[['open', 'Відкриті'], ...Object.entries(SUGGESTION_STATUSES), ['all', 'Усі']]}
        onChange={(value) => {
          set({ state: value === 'open' ? '' : value });
        }}
      />
      <div className="adm-filters">
        <Choice
          label="Категорія"
          value={category ?? ''}
          options={[['', 'Усі'], ...Object.entries(CATEGORIES)]}
          onChange={(value) => {
            set({ category: value });
          }}
        />
      </div>
      <Data query={list}>
        {(page) => (
          <>
            {page.items.length ? (
              <ul className="adm-stack" aria-label="Пропозиції">
                {page.items.map((item) => (
                  <Entry key={item.id} item={item} />
                ))}
              </ul>
            ) : (
              <Empty />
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

function Entry({ item }: { item: Suggestion }) {
  const me = useMe();
  const userLink = Boolean(me.data?.permissions.includes('user.view'));
  const [status, setStatus] = useState<SuggestionStatus>(item.status);
  const [reply, setReply] = useState(item.reply);
  const save = useAdminChange(() =>
    unwrap(
      api.PUT('/api/v1/admin/suggestions/{suggestion_id}', {
        params: { path: { suggestion_id: item.id } },
        body: { status, reply },
      }),
    ),
  );
  const changed = status !== item.status || reply.trim() !== item.reply;
  return (
    <li className="grid min-w-0 gap-2 border-t border-rule pt-3">
      <p className="adm-note">
        {userLink ? (
          <Link className="adm-link" to={`/admin/users/${item.author.id}`}>
            {item.author.alias}
          </Link>
        ) : (
          item.author.alias
        )}{' '}
        · {moment(item.created_at)}
        {item.category ? ` · ${CATEGORIES[item.category]}` : ''} ·{' '}
        {SUGGESTION_STATUSES[item.status]}
      </p>
      <p className="font-medium">{item.topic}</p>
      <p className="adm-quote">{item.body}</p>
      <form
        className="grid max-w-prose gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <SelectField
          label="Стан"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as SuggestionStatus);
          }}
        >
          {Object.entries(SUGGESTION_STATUSES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        <TextArea
          label="Відповідь автору"
          rows={2}
          maxLength={500}
          value={reply}
          onChange={(event) => {
            setReply(event.target.value);
          }}
        />
        <Button
          type="submit"
          className="justify-self-start"
          disabled={!changed}
          busy={save.isPending}
        >
          Зберегти
        </Button>
      </form>
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
    </li>
  );
}
