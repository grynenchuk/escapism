begin;
create or replace function public.esc_friend_suggestions()
returns table(user_id uuid,alias text,name text,city text,story text,direction text,social text,photo text,mutual_friends bigint,mutual_groups bigint,mutual_contests bigint)
language sql stable security definer set search_path='' as $$
 with own_friends as (
  select case when f.requester=auth.uid() then f.addressee else f.requester end as friend_id
  from public.esc_friendships f where auth.uid() is not null and f.status='accepted' and auth.uid() in(f.requester,f.addressee)
 ), counts as (
  select p.user_id,
   (select count(*) from own_friends my join public.esc_public_profiles fp on fp.user_id=my.friend_id and fp.is_public join public.esc_friendships f on f.status='accepted' and ((f.requester=p.user_id and f.addressee=my.friend_id) or (f.addressee=p.user_id and f.requester=my.friend_id))) as nf,
   (select count(*) from public.esc_community_members mine join public.esc_community_members theirs on theirs.community_id=mine.community_id where mine.user_id=auth.uid() and theirs.user_id=p.user_id) as ng,
   (select count(*) from public.esc_contest_entries mine join public.esc_contest_entries theirs on theirs.contest_id=mine.contest_id where mine.user_id=auth.uid() and theirs.user_id=p.user_id) as nc
  from public.esc_public_profiles p where auth.uid() is not null and p.is_public and p.user_id<>auth.uid()
    and not exists(select 1 from public.esc_friendships f where (f.requester=auth.uid() and f.addressee=p.user_id) or (f.addressee=auth.uid() and f.requester=p.user_id))
 )
 select p.user_id,p.alias,p.name,p.city,p.story,p.direction,p.social,p.photo,c.nf,c.ng,c.nc
 from counts c join public.esc_public_profiles p on p.user_id=c.user_id
 where c.nf+c.ng+c.nc>0 order by c.nf desc,c.ng desc,c.nc desc,p.created_at desc,p.user_id limit 20
$$;
revoke all on function public.esc_friend_suggestions() from public,anon;
grant execute on function public.esc_friend_suggestions() to authenticated;
commit;
