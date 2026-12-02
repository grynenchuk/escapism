-- Return only the signed-in user's roulette results; the source table remains private.
create or replace function public.esc_spark_roulette_history(p_limit integer default 30)
returns table(
 request_id uuid,
 rarity text,
 prize_code text,
 badge_id smallint,
 promotion_hours integer,
 created_at timestamptz
)
language sql stable security definer set search_path='' as $$
 select s.request_id,s.rarity,s.prize_code,s.badge_id,p.duration_hours,s.created_at
 from public.esc_spark_roulette_spins s
 left join public.esc_promotion_credits p on p.id=s.promotion_id and p.user_id=s.user_id
 where auth.uid() is not null and s.user_id=auth.uid()
 order by s.created_at desc
 limit greatest(1,least(coalesce(p_limit,30),50))
$$;
revoke all on function public.esc_spark_roulette_history(integer) from public,anon,authenticated;
grant execute on function public.esc_spark_roulette_history(integer) to authenticated;
