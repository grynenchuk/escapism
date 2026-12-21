import { Link } from 'react-router';

import { useAdminChange, useAdminData } from '@/features/admin/api';
import { moment } from '@/features/admin/format';
import { useFilters, useSettled } from '@/features/admin/hooks';
import { Choice, Confirm, Data, Empty, Pager, Panel } from '@/features/admin/ui';
import { useMe } from '@/features/auth/session';
import { WithReason } from '@/features/honours/AdminParts';
import { api, unwrap } from '@/shared/api/client';
import type { components, operations } from '@/shared/api/schema';
import { SearchField } from '@/shared/components/SearchField';
import { Notice } from '@/shared/components/Notice';

type Post = components['schemas']['AdminPost'];
type PostsQuery = NonNullable<operations['posts_api_v1_admin_posts_get']['parameters']['query']>;

const LIMIT = 30;

export function CommentsPage() {
  const me = useMe();
  const { get, set, offset } = useFilters();
  const q = useSettled(get('q'));
  const kind = get('kind') as Post['kind'] | '';
  const params: PostsQuery = {
    q,
    limit: LIMIT,
    offset,
    ...(kind ? { kind } : {}),
    ...(get('hidden') ? { hidden: get('hidden') === 'true' } : {}),
    ...(get('user') ? { user_id: get('user') } : {}),
  };
  const posts = useAdminData(['posts', params], () =>
    unwrap(api.GET('/api/v1/admin/posts', { params: { query: params } })),
  );
  const userLinks = Boolean(me.data?.permissions.includes('user.view'));

  return (
    <Panel
      title="Дописи й коментарі"
      hint="Лише публічні обговорення: приватні повідомлення й чати сюди не потрапляють."
    >
      <div className="adm-filters">
        <SearchField
          label="Пошук у тексті"
          placeholder="Слова з тексту або автор"
          value={get('q')}
          onChange={(value) => {
            set({ q: value });
          }}
        />
        <Choice
          label="Вид"
          value={kind}
          options={[
            ['', 'Усе'],
            ['post', 'Дописи'],
            ['reply', 'Коментарі'],
          ]}
          onChange={(value) => {
            set({ kind: value });
          }}
        />
        <Choice
          label="Видимість"
          value={get('hidden')}
          options={[
            ['', 'Усі'],
            ['false', 'Видимі'],
            ['true', 'Приховані'],
          ]}
          onChange={(value) => {
            set({ hidden: value });
          }}
        />
      </div>
      {get('user') ? (
        <p className="adm-note">
          Лише від однієї людини.{' '}
          <button
            type="button"
            className="adm-link"
            onClick={() => {
              set({ user: '' });
            }}
          >
            Показати всі
          </button>
        </p>
      ) : null}
      <Data query={posts}>
        {(page) => (
          <>
            {page.items.length ? (
              <ul className="adm-stack" aria-label="Дописи й коментарі">
                {page.items.map((post) => (
                  <Entry key={post.id} post={post} userLinks={userLinks} />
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
    </Panel>
  );
}

function Entry({ post, userLinks }: { post: Post; userLinks: boolean }) {
  const path = { params: { path: { post_id: post.id } } };
  const hide = useAdminChange((reason: string) =>
    unwrap(api.PUT('/api/v1/admin/posts/{post_id}/hidden', { ...path, body: { reason } })),
  );
  const restore = useAdminChange(() =>
    unwrap(api.DELETE('/api/v1/admin/posts/{post_id}/hidden', path)),
  );
  return (
    <li className="grid min-w-0 gap-2 border-t border-rule pt-3">
      <p className="adm-note">
        {userLinks ? (
          <Link className="adm-link" to={`/admin/users/${post.author_id}`}>
            {post.author}
          </Link>
        ) : (
          post.author
        )}{' '}
        · {post.kind === 'reply' ? 'Коментар' : 'Допис'} · {moment(post.published_at)}
        {post.work_title ? ` · про «${post.work_title}»` : ''}
        {post.hidden ? ' · приховано' : ''}
      </p>
      {post.title ? <p className="font-medium">{post.title}</p> : null}
      <p className="adm-quote">{post.body}</p>
      <div className="adm-actions">
        <Link className="adm-link inline-flex min-h-11 items-center" to={`/posts/${post.id}`}>
          Відкрити обговорення
        </Link>
        {post.hidden ? (
          <Confirm
            label="Повернути"
            question="Його знову всі побачать."
            busy={restore.isPending}
            onConfirm={() => {
              restore.mutate();
            }}
          />
        ) : (
          <WithReason
            label="Приховати"
            name={`${post.author}: ${post.body.slice(0, 40)}`}
            busy={hide.isPending}
            error={hide.error}
            onConfirm={(reason) => {
              hide.mutate(reason);
            }}
          />
        )}
      </div>
      {restore.error ? <Notice tone="error" title={restore.error.message} /> : null}
    </li>
  );
}
