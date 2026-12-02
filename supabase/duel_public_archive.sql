create or replace function public.esc_duel_archive_list()
returns table(
  id uuid,
  challenger uuid,
  opponent uuid,
  topic text,
  challenger_text text,
  opponent_text text,
  status text,
  created_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  challenger_votes bigint,
  opponent_votes bigint,
  my_vote uuid
)
language sql
stable
security definer
set search_path=''
as $$
  select
    d.id,
    d.challenger,
    d.opponent,
    d.topic,
    d.challenger_text,
    d.opponent_text,
    d.status,
    d.created_at,
    d.starts_at,
    d.ends_at,
    (select count(*) from public.esc_duel_all_votes v where v.duel_id=d.id and v.choice=d.challenger),
    (select count(*) from public.esc_duel_all_votes v where v.duel_id=d.id and v.choice=d.opponent),
    null::uuid
  from public.esc_duels d
  where auth.uid() is not null
    and (
      d.status='completed'
      or (d.status='active' and d.ends_at is not null and d.ends_at<=now())
    )
    and exists(select 1 from public.esc_public_profiles p where p.user_id=d.challenger and p.is_public)
    and exists(select 1 from public.esc_public_profiles p where p.user_id=d.opponent and p.is_public)
  order by coalesce(d.ends_at,d.starts_at,d.created_at) desc
  limit 200
$$;

revoke all on function public.esc_duel_archive_list() from public,anon;
grant execute on function public.esc_duel_archive_list() to authenticated;
