begin;
create or replace function public.esc_contest_participants(p_contest uuid) returns table(user_id uuid,alias text,name text,photo text,city text,direction text,story text,social text,created_at timestamptz) language sql stable security definer set search_path='' as $$
 select p.user_id,p.alias,p.name,p.photo,p.city,p.direction,p.story,p.social,e.created_at from public.esc_contest_entries e join public.esc_public_profiles p on p.user_id=e.user_id where auth.uid() is not null and e.contest_id=p_contest and p.is_public order by e.created_at limit 500
$$;
create or replace function public.esc_contest_entry_notices() returns table(contest_id uuid,contest_name text,user_id uuid,alias text,created_at timestamptz) language sql stable security definer set search_path='' as $$
 select c.id,c.title,p.user_id,p.alias,e.created_at from public.esc_contest_entries e join public.esc_community_contests c on c.id=e.contest_id join public.esc_public_profiles p on p.user_id=e.user_id where c.owner_id=auth.uid() and e.user_id<>auth.uid() and p.is_public order by e.created_at desc limit 100
$$;
revoke all on function public.esc_contest_participants(uuid),public.esc_contest_entry_notices() from public,anon;
grant execute on function public.esc_contest_participants(uuid),public.esc_contest_entry_notices() to authenticated;
commit;
