begin;
create table public.esc_article_saves(
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 article_id uuid not null references public.esc_literary_articles(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(user_id,article_id)
);
alter table public.esc_article_saves enable row level security;
revoke all on public.esc_article_saves from anon,authenticated;
grant select,insert(article_id),delete on public.esc_article_saves to authenticated;
create policy article_saves_select on public.esc_article_saves for select to authenticated using(user_id=(select auth.uid()));
create policy article_saves_delete on public.esc_article_saves for delete to authenticated using(user_id=(select auth.uid()));
create policy article_saves_insert on public.esc_article_saves for insert to authenticated with check(
 user_id=(select auth.uid()) and exists(select 1 from public.esc_literary_articles a where a.id=article_id and a.status='published')
);
commit;
