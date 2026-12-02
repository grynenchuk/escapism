begin;
create index if not exists esc_author_follows_author_idx on public.esc_author_follows(author_id,follower_id);
create or replace function public.esc_author_subscriber_count(p_author uuid)
returns bigint
language sql stable security definer set search_path='' as $$
 select case when auth.uid() is not null and (
  p_author=auth.uid() or exists(select 1 from public.esc_public_profiles p where p.user_id=p_author and p.is_public)
 ) then (
  select count(*) from (
   select f.follower_id as subscriber from public.esc_author_follows f where f.author_id=p_author
   union
   select r.addressee from public.esc_friendships r where r.requester=p_author and r.status='accepted'
   union
   select r.requester from public.esc_friendships r where r.addressee=p_author and r.status='accepted'
  ) subscribers
 ) else null end
$$;
revoke all on function public.esc_author_subscriber_count(uuid) from public,anon;
grant execute on function public.esc_author_subscriber_count(uuid) to authenticated;
commit;
