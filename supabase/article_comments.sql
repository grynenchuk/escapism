begin;
create table if not exists public.esc_article_comments (
 id uuid primary key default gen_random_uuid(),
 article_id uuid not null references public.esc_literary_articles(id) on delete cascade,
 user_id uuid not null default auth.uid() references public.esc_public_profiles(user_id) on delete cascade,
 body text not null check (char_length(btrim(body)) between 1 and 3000),
 created_at timestamptz not null default now(),
 deleted_at timestamptz
);
create index if not exists esc_article_comments_recent on public.esc_article_comments(article_id, created_at desc, id desc);
alter table public.esc_article_comments enable row level security;
revoke all on public.esc_article_comments from anon, authenticated;
grant select, insert(article_id,body), update(body,deleted_at) on public.esc_article_comments to authenticated;
drop policy if exists article_comments_read on public.esc_article_comments;
create policy article_comments_read on public.esc_article_comments for select to authenticated using (
 (deleted_at is null or user_id=(select auth.uid())) and exists(select 1 from public.esc_literary_articles a where a.id=article_id and a.status='published')
);
drop policy if exists article_comments_add on public.esc_article_comments;
create policy article_comments_add on public.esc_article_comments for insert to authenticated with check (
 user_id=(select auth.uid()) and exists(select 1 from public.esc_literary_articles a where a.id=article_id and a.status='published')
);
drop policy if exists article_comments_owner on public.esc_article_comments;
create policy article_comments_owner on public.esc_article_comments for update to authenticated using (
 user_id=(select auth.uid()) and deleted_at is null
) with check (
 user_id=(select auth.uid()) and (deleted_at is null or body='Коментар видалено')
);
commit;
