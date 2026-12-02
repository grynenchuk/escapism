begin;
alter table public.esc_public_profiles add column if not exists friend_list_privacy text not null default 'everyone' check (friend_list_privacy in ('everyone','friends','nobody'));
grant update(friend_list_privacy) on public.esc_public_profiles to authenticated;
create or replace function public.esc_visible_friends(p_author uuid)
returns table(user_id uuid,alias text)
language sql stable security definer set search_path='' as $$
 select p.user_id,p.alias::text
 from public.esc_friendships f
 join public.esc_public_profiles p on p.user_id=case when f.requester=p_author then f.addressee else f.requester end
 where auth.uid() is not null and f.status='accepted' and p.is_public
 and p_author in (f.requester,f.addressee)
 and exists(
  select 1 from public.esc_public_profiles a where a.user_id=p_author and a.is_public
  and (a.friend_list_privacy='everyone' or (a.friend_list_privacy='friends' and exists(
   select 1 from public.esc_friendships viewer
   where viewer.status='accepted' and
   ((viewer.requester=p_author and viewer.addressee=auth.uid()) or
    (viewer.addressee=p_author and viewer.requester=auth.uid()))
  )))
 )
 order by p.alias,p.user_id
$$;
revoke all on function public.esc_visible_friends(uuid) from public,anon;
grant execute on function public.esc_visible_friends(uuid) to authenticated;
commit;
