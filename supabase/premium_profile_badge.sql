begin;
create or replace function public.esc_premium_profiles(p_users uuid[])
returns table(user_id uuid, active_until timestamptz)
language sql stable security definer set search_path='' as $$
 select m.user_id,m.active_until from public.esc_premium_memberships m
 join public.esc_public_profiles p on p.user_id=m.user_id and p.is_public
 where auth.uid() is not null and cardinality(p_users)<=100
 and m.user_id=any(p_users) and m.active_until>now()
$$;
revoke all on function public.esc_premium_profiles(uuid[]) from public,anon;
grant execute on function public.esc_premium_profiles(uuid[]) to authenticated;
commit;
