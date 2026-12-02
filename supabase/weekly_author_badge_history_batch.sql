begin;

create or replace function public.esc_weekly_author_badges(p_users uuid[])
returns table(user_id uuid, week_start date, week_number bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select winners.author_id, winners.week_start, winners.week_number
  from (
    select w.week_start,
           w.author_id,
           row_number() over (order by w.week_start) as week_number
    from public.esc_weekly_author_results w
    where w.author_id is not null
  ) winners
  join public.esc_public_profiles p on p.user_id = winners.author_id and p.is_public
  where winners.author_id = any(p_users)
  order by winners.week_start desc;
$$;

revoke all on function public.esc_weekly_author_badges(uuid[]) from public;
grant execute on function public.esc_weekly_author_badges(uuid[]) to anon, authenticated;

commit;
