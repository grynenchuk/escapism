begin;
create table if not exists public.esc_comment_blocks(
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 blocked_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 primary key(owner_id,blocked_id),
 check(owner_id<>blocked_id)
);
alter table public.esc_comment_blocks enable row level security;
revoke all on public.esc_comment_blocks from anon,authenticated;
grant select,insert(blocked_id),delete on public.esc_comment_blocks to authenticated;
create policy comment_blocks_read on public.esc_comment_blocks for select to authenticated using(owner_id=(select auth.uid()));
create policy comment_blocks_add on public.esc_comment_blocks for insert to authenticated with check(owner_id=(select auth.uid()));
create policy comment_blocks_remove on public.esc_comment_blocks for delete to authenticated using(owner_id=(select auth.uid()));
create or replace function public.esc_can_comment_for(p_owner uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not exists(
  select 1 from public.esc_comment_blocks b where b.owner_id=p_owner and b.blocked_id=auth.uid()
 )
$$;
revoke all on function public.esc_can_comment_for(uuid) from public,anon;
grant execute on function public.esc_can_comment_for(uuid) to authenticated;
create policy post_comment_blocklist on public.esc_post_feedback as restrictive for insert to authenticated
with check(exists(select 1 from public.esc_public_posts p where p.id=post_id and public.esc_can_comment_for(p.user_id)));
create policy post_reply_blocklist on public.esc_feedback_replies as restrictive for insert to authenticated
with check(exists(select 1 from public.esc_post_feedback f join public.esc_public_posts p on p.id=f.post_id where f.id=feedback_id and public.esc_can_comment_for(p.user_id)));
create policy group_comment_blocklist on public.esc_group_post_comments as restrictive for insert to authenticated
with check(exists(select 1 from public.esc_lit_group_posts p where p.id=post_id and public.esc_can_comment_for(p.author_id)));
create policy article_comment_blocklist on public.esc_article_comments as restrictive for insert to authenticated
with check(exists(select 1 from public.esc_literary_articles a where a.id=article_id and public.esc_can_comment_for(a.author_id)));
commit;
