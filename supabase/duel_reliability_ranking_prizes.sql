-- Repair the weekly prompt RPC without replacing the rest of its live logic.
-- PostgreSQL exposed output column names as PL/pgSQL variables, so these
-- unqualified challenger/opponent/id references were ambiguous (42702).
do $migration$
declare
  definition text;
  original text;
begin
  definition := pg_catalog.pg_get_functiondef('public.esc_weekly_duel_prompts()'::regprocedure);
  original := definition;
  definition := pg_catalog.replace(definition,
    '(select challenger from public.esc_duels where id=pending_prompt.duel_id)',
    '(select d.challenger from public.esc_duels as d where d.id=pending_prompt.duel_id)');
  definition := pg_catalog.replace(definition,
    '(select opponent from public.esc_duels where id=pending_prompt.duel_id)',
    '(select d.opponent from public.esc_duels as d where d.id=pending_prompt.duel_id)');
  definition := pg_catalog.replace(definition,
    'update public.esc_weekly_duel_prompts set prize_paid_at=now() where id=pending_prompt.id;',
    'update public.esc_weekly_duel_prompts as prompt set prize_paid_at=now() where prompt.id=pending_prompt.id;');
  if definition <> original then
    execute definition;
  elsif pg_catalog.strpos(definition,'select d.challenger from public.esc_duels as d')=0
     or pg_catalog.strpos(definition,'update public.esc_weekly_duel_prompts as prompt')=0 then
    raise exception 'Weekly duel RPC did not contain the expected expressions';
  end if;
end
$migration$;

-- The ranking now exposes weighted score (a draw is half a win) and its
-- underlying win/draw counts. Only public profiles appear in the result.
drop function public.esc_duel_ranking(text);
create function public.esc_duel_ranking(p_period text)
returns table(user_id uuid, score numeric, wins bigint, draws bigint)
language sql stable security definer set search_path=''
as $function$
  with finished as (
    select d.id,d.challenger,d.opponent,
      count(v.choice) filter(where v.choice=d.challenger)::bigint as challenger_votes,
      count(v.choice) filter(where v.choice=d.opponent)::bigint as opponent_votes
    from public.esc_duels d
    left join public.esc_duel_all_votes v on v.duel_id=d.id
    where auth.uid() is not null
      and d.status='active' and d.ends_at<=now()
      and (p_period='all'
        or (p_period='month' and d.ends_at >= date_trunc('month',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv')
        or (p_period='year' and d.ends_at >= date_trunc('year',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv'))
    group by d.id,d.challenger,d.opponent
  ), results as (
    select f.challenger as user_id,
      case when challenger_votes=opponent_votes then 0.5::numeric when challenger_votes>opponent_votes then 1::numeric else 0::numeric end as score,
      (challenger_votes>opponent_votes)::integer as wins,
      (challenger_votes=opponent_votes and challenger_votes>0)::integer as draws
    from finished f where challenger_votes>0
    union all
    select f.opponent,
      case when challenger_votes=opponent_votes then 0.5::numeric when opponent_votes>challenger_votes then 1::numeric else 0::numeric end,
      (opponent_votes>challenger_votes)::integer,
      (challenger_votes=opponent_votes and challenger_votes>0)::integer
    from finished f where opponent_votes>0
  )
  select r.user_id,sum(r.score)::numeric,sum(r.wins)::bigint,sum(r.draws)::bigint
  from results r
  join public.esc_public_profiles p on p.user_id=r.user_id and p.is_public
  group by r.user_id
  having sum(r.score)>0
  order by sum(r.score) desc,sum(r.wins) desc,sum(r.draws) desc,r.user_id
$function$;
revoke all on function public.esc_duel_ranking(text) from public,anon;
grant execute on function public.esc_duel_ranking(text) to authenticated;

-- Monthly leaderboard awards. The first eligible payout is for November 2026;
-- awards are recorded and credited atomically, with one settlement per month.
create table if not exists public.esc_duel_monthly_prize_periods (
  month_start date primary key,
  settled_at timestamptz,
  prize_count integer not null default 0
);
create table if not exists public.esc_duel_monthly_prizes (
  id uuid primary key default gen_random_uuid(),
  month_start date not null references public.esc_duel_monthly_prize_periods(month_start),
  place smallint not null check(place between 1 and 3),
  user_id uuid not null,
  sparks bigint not null check(sparks>0),
  score numeric not null,
  wins bigint not null,
  draws bigint not null,
  awarded_at timestamptz not null default now(),
  unique(month_start,place),
  unique(month_start,user_id)
);
alter table public.esc_duel_monthly_prize_periods enable row level security;
alter table public.esc_duel_monthly_prizes enable row level security;
revoke all on public.esc_duel_monthly_prize_periods,public.esc_duel_monthly_prizes from public,anon,authenticated;

create or replace function public.esc_duel_monthly_prize_settle()
returns integer
language plpgsql security definer set search_path=''
as $function$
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
      case when challenger_votes=opponent_votes then 0.5::numeric when challenger_votes>opponent_votes then 1::numeric else 0::numeric end as score,
      (challenger_votes>opponent_votes)::integer as wins,
      (challenger_votes=opponent_votes and challenger_votes>0)::integer as draws
    from finished f where challenger_votes>0
    union all
    select f.opponent,
      case when challenger_votes=opponent_votes then 0.5::numeric when opponent_votes>challenger_votes then 1::numeric else 0::numeric end,
      (opponent_votes>challenger_votes)::integer,
      (challenger_votes=opponent_votes and challenger_votes>0)::integer
    from finished f where opponent_votes>0
  ), totals as (
    select r.user_id,sum(r.score)::numeric as score,sum(r.wins)::bigint as wins,sum(r.draws)::bigint as draws
    from results r join public.esc_public_profiles p on p.user_id=r.user_id and p.is_public
    group by r.user_id
  ), winners as (
    select t.*,row_number() over(order by t.score desc,t.wins desc,t.draws desc,t.user_id) as place
    from totals t where t.score>0
  )
  insert into public.esc_duel_monthly_prizes(month_start,place,user_id,sparks,score,wins,draws)
  select target_month,w.place, w.user_id,
    case w.place when 1 then 1000 when 2 then 500 when 3 then 200 end,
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
revoke all on function public.esc_duel_monthly_prize_settle() from public,anon,authenticated;

do $schedule$
declare job bigint;
begin
  for job in select jobid from cron.job where jobname='esc-duel-monthly-prizes' loop
    perform cron.unschedule(job);
  end loop;
  perform cron.schedule('esc-duel-monthly-prizes','30 22 * * *','select public.esc_duel_monthly_prize_settle()');
end
$schedule$;
