-- Pay featured-author rewards once per weekly award and once per New Voice author.
-- esc_featured_authors() is already authenticated and SECURITY DEFINER; the
-- private table makes every grant idempotent even when the RPC runs repeatedly.
begin;

create table if not exists public.esc_featured_author_rewards (
  id uuid primary key default gen_random_uuid(),
  award_type text not null check (award_type in ('weekly_author', 'new_voice')),
  week_start date,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  check (
    (award_type = 'weekly_author' and week_start is not null and amount = 500)
    or (award_type = 'new_voice' and week_start is null and amount = 100)
  )
);

create unique index if not exists esc_featured_author_rewards_weekly_unique
  on public.esc_featured_author_rewards (week_start)
  where award_type = 'weekly_author';
create unique index if not exists esc_featured_author_rewards_new_voice_unique
  on public.esc_featured_author_rewards (recipient_user_id)
  where award_type = 'new_voice';

alter table public.esc_featured_author_rewards enable row level security;
revoke all on public.esc_featured_author_rewards from public, anon, authenticated;

create or replace function public.esc_featured_authors()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_week date := (date_trunc('week', now() at time zone 'Europe/Kyiv'))::date;
  v_start timestamptz;
  v_prev timestamptz;
  v_winner uuid;
  v_score bigint;
  v_interactions bigint;
  v_average numeric;
  v_weekly jsonb;
  v_new jsonb;
  v_weekly_id uuid;
  v_new_voice_id uuid;
  v_reward_ref uuid;
  v_excluded constant uuid := '5cbbb5f9-52b7-45fc-997e-7579d2270c60';
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  v_start := v_week::timestamp at time zone 'Europe/Kyiv';
  v_prev := (v_week - 7)::timestamp at time zone 'Europe/Kyiv';

  if not exists (
    select 1 from public.esc_weekly_author_results
    where week_start = v_week and algorithm_version >= 2
  ) then
    with published as (
      select p.id, p.user_id
      from public.esc_public_posts p
      join public.esc_public_profiles a on a.user_id = p.user_id and a.is_public
      where p.created_at >= v_prev and p.created_at < v_start
        and p.user_id <> v_excluded
    ), activity as (
      select p.user_id, l.user_id actor, 1 points
      from published p join public.esc_post_likes l on l.post_id = p.id
      where l.user_id <> p.user_id and l.created_at >= v_prev and l.created_at < v_start
      union all
      select p.user_id, r.user_id actor, 3 points
      from published p join public.esc_reposts r on r.post_id = p.id
      where r.user_id <> p.user_id and r.created_at >= v_prev and r.created_at < v_start
    ), posts as (
      select user_id, count(*) n from published group by user_id
    ), scores as (
      select user_id, sum(points) score, count(*) interactions
      from activity group by user_id
    )
    select a.user_id, a.score, a.interactions,
           a.score::numeric / greatest(posts.n, 1)
      into v_winner, v_score, v_interactions, v_average
    from scores a
    join posts on posts.user_id = a.user_id
    join public.esc_public_profiles p on p.user_id = a.user_id
    order by a.score::numeric / greatest(posts.n, 1) desc,
             a.interactions desc, p.created_at asc, a.user_id
    limit 1;

    insert into public.esc_weekly_author_results
      (week_start, author_id, score, interactions, average_score, algorithm_version)
    values
      (v_week, v_winner, coalesce(v_score, 0), coalesce(v_interactions, 0), coalesce(v_average, 0), 2)
    on conflict (week_start) do update
      set author_id = excluded.author_id,
          score = excluded.score,
          interactions = excluded.interactions,
          average_score = excluded.average_score,
          algorithm_version = excluded.algorithm_version
      where public.esc_weekly_author_results.algorithm_version < 2;
  end if;

  select w.author_id,
         jsonb_build_object('user_id', p.user_id, 'alias', p.alias, 'name', p.name,
                            'photo', p.photo, 'city', p.city)
    into v_weekly_id, v_weekly
  from public.esc_weekly_author_results w
  join public.esc_public_profiles p on p.user_id = w.author_id and p.is_public
  where w.week_start = v_week and p.user_id <> v_excluded;

  if v_weekly_id is not null then
    v_reward_ref := null;
    insert into public.esc_featured_author_rewards
      (award_type, week_start, recipient_user_id, amount)
    values ('weekly_author', v_week, v_weekly_id, 500)
    on conflict do nothing
    returning id into v_reward_ref;
    if v_reward_ref is not null then
      perform public.esc_spark_change(v_weekly_id, 500, 'weekly_author_reward', v_reward_ref);
    end if;
  end if;

  with activity as (
    select p.user_id, l.user_id actor, 1 points
    from public.esc_post_likes l
    join public.esc_public_posts p on p.id = l.post_id
    where l.user_id <> p.user_id and p.user_id <> v_excluded
      and l.created_at >= now() - interval '7 days'
    union all
    select p.user_id, r.user_id actor, 3 points
    from public.esc_reposts r
    join public.esc_public_posts p on p.id = r.post_id
    where r.user_id <> p.user_id and p.user_id <> v_excluded
      and r.created_at >= now() - interval '7 days'
  ), scores as (
    select user_id, sum(points) score, count(*) interactions
    from activity group by user_id
  )
  select jsonb_build_object('user_id', p.user_id, 'alias', p.alias, 'name', p.name,
                            'photo', p.photo, 'city', p.city)
    into v_new
  from scores s
  join public.esc_public_profiles p on p.user_id = s.user_id and p.is_public
  where p.created_at >= now() - interval '30 days' and p.user_id <> v_excluded
  order by s.score desc, s.interactions desc, p.created_at desc, p.user_id
  limit 1;

  v_new_voice_id := nullif(v_new ->> 'user_id', '')::uuid;
  if v_new_voice_id is not null then
    v_reward_ref := null;
    insert into public.esc_featured_author_rewards
      (award_type, week_start, recipient_user_id, amount)
    values ('new_voice', null, v_new_voice_id, 100)
    on conflict do nothing
    returning id into v_reward_ref;
    if v_reward_ref is not null then
      perform public.esc_spark_change(v_new_voice_id, 100, 'new_voice_reward', v_reward_ref);
    end if;
  end if;

  return jsonb_build_object('weekly', v_weekly, 'new_voice', v_new, 'week_start', v_week);
end;
$$;

revoke all on function public.esc_featured_authors() from public, anon;
grant execute on function public.esc_featured_authors() to authenticated;

commit;
