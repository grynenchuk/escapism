-- Community-authored wall posts and 3/1/0 duel standings.

alter table public.esc_lit_group_posts
  add column if not exists posted_as_community boolean not null default false;

-- Keep the human account as the audited author, but only a community owner may
-- publish with the community identity. Ordinary members retain existing access.
drop policy if exists lit_post_write on public.esc_lit_group_posts;
create policy lit_post_write on public.esc_lit_group_posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.esc_group_can_post(community_id)
    and (
      not posted_as_community
      or exists (
        select 1 from public.esc_literary_communities c
        where c.id = community_id and c.owner_id = (select auth.uid())
      )
    )
  );

-- The feed RPC exposes the identity flag while preserving the existing joins,
-- public-profile requirement and membership-only feed scope.
drop function if exists public.esc_joined_group_feed();
create function public.esc_joined_group_feed()
returns table(
  id uuid,
  community_id uuid,
  group_name text,
  group_photo text,
  author_id uuid,
  author_alias text,
  author_photo text,
  body text,
  image text,
  attachment_path text,
  attachment_name text,
  attachment_mime text,
  attachment_size integer,
  created_at timestamptz,
  posted_as_community boolean
)
language sql stable set search_path = '' as $$
  select p.id,g.id,g.name,g.photo,p.author_id,a.alias,a.photo,p.body,p.image,
         p.attachment_path,p.attachment_name,p.attachment_mime,p.attachment_size,
         p.created_at,p.posted_as_community
  from public.esc_lit_group_posts p
  join public.esc_community_members m
    on m.community_id=p.community_id and m.user_id=(select auth.uid())
  join public.esc_literary_communities g on g.id=p.community_id
  join public.esc_public_profiles a on a.user_id=p.author_id and a.is_public
  where (select auth.uid()) is not null
  order by p.created_at desc
  limit 100
$$;
revoke all on function public.esc_joined_group_feed() from public,anon;
grant execute on function public.esc_joined_group_feed() to authenticated;

-- Wins score 3, draws 1, losses 0. A duel with no votes is omitted from
-- individual standings, while still counted in the period's total-duel metric.
drop function if exists public.esc_duel_ranking(text);
create function public.esc_duel_ranking(p_period text)
returns table(user_id uuid, score numeric, wins bigint, draws bigint, losses bigint, duels bigint)
language sql stable security definer set search_path = '' as $$
  with finished as (
    select d.id,d.challenger,d.opponent,
      count(v.choice) filter(where v.choice=d.challenger)::bigint as challenger_votes,
      count(v.choice) filter(where v.choice=d.opponent)::bigint as opponent_votes
    from public.esc_duels d
    left join public.esc_duel_all_votes v on v.duel_id=d.id
    where (select auth.uid()) is not null
      and d.status='active' and d.ends_at<=now()
      and (p_period='all'
        or (p_period='month' and d.ends_at >= date_trunc('month',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv')
        or (p_period='year' and d.ends_at >= date_trunc('year',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv'))
    group by d.id,d.challenger,d.opponent
  ), results as (
    select f.challenger as user_id,
      case when challenger_votes>opponent_votes then 3::numeric
           when challenger_votes=opponent_votes then 1::numeric else 0::numeric end as score,
      (challenger_votes>opponent_votes)::integer as wins,
      (challenger_votes=opponent_votes)::integer as draws,
      (challenger_votes<opponent_votes)::integer as losses
    from finished f where challenger_votes+opponent_votes>0
    union all
    select f.opponent,
      case when opponent_votes>challenger_votes then 3::numeric
           when opponent_votes=challenger_votes then 1::numeric else 0::numeric end,
      (opponent_votes>challenger_votes)::integer,
      (opponent_votes=challenger_votes)::integer,
      (opponent_votes<challenger_votes)::integer
    from finished f where challenger_votes+opponent_votes>0
  )
  select r.user_id,sum(r.score)::numeric,sum(r.wins)::bigint,sum(r.draws)::bigint,
         sum(r.losses)::bigint,count(*)::bigint
  from results r
  join public.esc_public_profiles p on p.user_id=r.user_id and p.is_public
  group by r.user_id
  order by sum(r.score) desc,sum(r.wins) desc,sum(r.draws) desc,r.user_id
$$;
revoke all on function public.esc_duel_ranking(text) from public,anon;
grant execute on function public.esc_duel_ranking(text) to authenticated;

create or replace function public.esc_duel_total_count(p_period text)
returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*)::bigint
  from public.esc_duels d
  where (select auth.uid()) is not null
    and d.status='active' and d.ends_at<=now()
    and (p_period='all'
      or (p_period='month' and d.ends_at >= date_trunc('month',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv')
      or (p_period='year' and d.ends_at >= date_trunc('year',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv'))
$$;
revoke all on function public.esc_duel_total_count(text) from public,anon;
grant execute on function public.esc_duel_total_count(text) to authenticated;

-- Future monthly prizes follow the same 3/1/0 standings. Existing settlements
-- and already-paid rewards are untouched.
create or replace function public.esc_duel_monthly_prize_settle()
returns integer language plpgsql security definer set search_path = '' as $function$
declare
  target_month date := (date_trunc('month',now() at time zone 'Europe/Kyiv')::date - interval '1 month')::date;
  new_month date;
  prize record;
  paid integer := 0;
begin
  if target_month < date '2026-11-01' then return 0; end if;
  insert into public.esc_duel_monthly_prize_periods(month_start)
  values(target_month) on conflict do nothing returning month_start into new_month;
  if new_month is null then return 0; end if;

  with finished as (
    select d.id,d.challenger,d.opponent,
      count(v.choice) filter(where v.choice=d.challenger)::bigint as challenger_votes,
      count(v.choice) filter(where v.choice=d.opponent)::bigint as opponent_votes
    from public.esc_duels d
    left join public.esc_duel_all_votes v on v.duel_id=d.id
    where d.status='active'
      and d.ends_at >= target_month::timestamp at time zone 'Europe/Kyiv'
      and d.ends_at < (target_month + interval '1 month')::timestamp at time zone 'Europe/Kyiv'
      and d.ends_at<=now()
    group by d.id,d.challenger,d.opponent
  ), results as (
    select f.challenger as user_id,
      case when challenger_votes>opponent_votes then 3::numeric
           when challenger_votes=opponent_votes then 1::numeric else 0::numeric end as score,
      (challenger_votes>opponent_votes)::integer as wins,
      (challenger_votes=opponent_votes)::integer as draws
    from finished f where challenger_votes+opponent_votes>0
    union all
    select f.opponent,
      case when opponent_votes>challenger_votes then 3::numeric
           when opponent_votes=challenger_votes then 1::numeric else 0::numeric end,
      (opponent_votes>challenger_votes)::integer,
      (opponent_votes=challenger_votes)::integer
    from finished f where challenger_votes+opponent_votes>0
  ), totals as (
    select r.user_id,sum(r.score)::numeric as score,sum(r.wins)::bigint as wins,sum(r.draws)::bigint as draws
    from results r join public.esc_public_profiles p on p.user_id=r.user_id and p.is_public
    group by r.user_id
  ), winners as (
    select t.*,row_number() over(order by t.score desc,t.wins desc,t.draws desc,t.user_id) as place
    from totals t where t.score>0
  )
  insert into public.esc_duel_monthly_prizes(month_start,place,user_id,sparks,score,wins,draws)
  select target_month,w.place,
    w.user_id,case w.place when 1 then 1000 when 2 then 500 when 3 then 200 end,
    w.score,w.wins,w.draws
  from winners w where w.place<=3;

  for prize in
    select p.id,p.user_id,p.sparks from public.esc_duel_monthly_prizes p
    where p.month_start=target_month order by p.place
  loop
    perform public.esc_spark_change(prize.user_id,prize.sparks,'duel_monthly_prize',prize.id);
    paid := paid+1;
  end loop;
  update public.esc_duel_monthly_prize_periods
  set settled_at=now(),prize_count=paid where month_start=target_month;
  return paid;
end
$function$;

notify pgrst, 'reload schema';
