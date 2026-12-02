-- Reposts refer to the original post, not a copied work. One repost per author and post.
begin;
create table if not exists public.esc_reposts (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 post_id uuid references public.esc_public_posts(id) on delete cascade,
 group_post_id uuid references public.esc_lit_group_posts(id) on delete cascade,
 scope text not null check(scope in ('friends','wall')),
 created_at timestamptz not null default now(),
 check ((post_id is null) <> (group_post_id is null)),
 unique(user_id,post_id), unique(user_id,group_post_id)
);
alter table public.esc_reposts enable row level security;
revoke all on public.esc_reposts from public, anon, authenticated;
grant select,delete on public.esc_reposts to authenticated;
grant insert(user_id,post_id,group_post_id,scope) on public.esc_reposts to authenticated;
grant update(scope) on public.esc_reposts to authenticated;
drop policy if exists esc_reposts_read on public.esc_reposts;
drop policy if exists esc_reposts_insert on public.esc_reposts;
drop policy if exists esc_reposts_update on public.esc_reposts;
drop policy if exists esc_reposts_delete on public.esc_reposts;
create policy esc_reposts_read on public.esc_reposts for select to authenticated using (
 exists(select 1 from public.esc_public_profiles u where u.user_id=esc_reposts.user_id and u.is_public)
 and (user_id=(select auth.uid()) or scope='wall' or exists(select 1 from public.esc_friendships f where f.status='accepted' and ((f.requester=esc_reposts.user_id and f.addressee=(select auth.uid())) or (f.addressee=esc_reposts.user_id and f.requester=(select auth.uid())))))
 and ((post_id is not null and exists(select 1 from public.esc_public_posts p where p.id=post_id)) or (group_post_id is not null and exists(select 1 from public.esc_lit_group_posts p where p.id=group_post_id)))
);
create policy esc_reposts_insert on public.esc_reposts for insert to authenticated with check (
 user_id=(select auth.uid()) and exists(select 1 from public.esc_public_profiles u where u.user_id=(select auth.uid()) and u.is_public)
 and ((post_id is not null and exists(select 1 from public.esc_public_posts p where p.id=post_id)) or (group_post_id is not null and exists(select 1 from public.esc_lit_group_posts p where p.id=group_post_id)))
);
create policy esc_reposts_update on public.esc_reposts for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy esc_reposts_delete on public.esc_reposts for delete to authenticated using(user_id=(select auth.uid()));
create or replace function public.esc_repost_counts(p_kind text,p_ids uuid[]) returns table(post_id uuid,repost_count bigint)
language sql stable security definer set search_path='' as $$
 select case when p_kind='person' then r.post_id else r.group_post_id end, count(*)
 from public.esc_reposts r join public.esc_public_profiles u on u.user_id=r.user_id and u.is_public
 where auth.uid() is not null and ((p_kind='person' and r.post_id=any(p_ids) and exists(select 1 from public.esc_public_posts p join public.esc_public_profiles a on a.user_id=p.user_id and a.is_public where p.id=r.post_id)) or (p_kind='group' and r.group_post_id=any(p_ids) and exists(select 1 from public.esc_lit_group_posts p join public.esc_public_profiles a on a.user_id=p.author_id and a.is_public where p.id=r.group_post_id))) group by 1
$$;
revoke all on function public.esc_repost_counts(text,uuid[]) from public,anon;
grant execute on function public.esc_repost_counts(text,uuid[]) to authenticated;
commit;
