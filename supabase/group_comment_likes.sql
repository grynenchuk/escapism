begin;
create table if not exists public.esc_group_comment_likes (
 comment_id uuid not null references public.esc_group_post_comments(id) on delete cascade,
 user_id uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 primary key(comment_id,user_id)
);
alter table public.esc_group_comment_likes enable row level security;
grant select,insert,delete on public.esc_group_comment_likes to authenticated;
create policy group_comment_likes_read on public.esc_group_comment_likes for select to authenticated using(exists(select 1 from public.esc_group_post_comments c where c.id=comment_id));
create policy group_comment_likes_add on public.esc_group_comment_likes for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.esc_group_post_comments c where c.id=comment_id) and exists(select 1 from public.esc_public_profiles p where p.user_id=(select auth.uid()) and p.is_public));
create policy group_comment_likes_del on public.esc_group_comment_likes for delete to authenticated using(user_id=(select auth.uid()));
commit;
