-- Raise the shared writing goal to one million symbols per monthly milestone.
-- Snapshot contributors when each milestone is first reached, then award each
-- of them exactly once for that milestone. Posts remain part of the existing
-- esc_writing_capture_content trigger path.
begin;

create table if not exists public.esc_writing_monthly_milestones (
  month_start date not null,
  milestone integer not null check (milestone > 0),
  eligible_authors uuid[] not null,
  reached_at timestamptz not null default now(),
  primary key (month_start, milestone)
);

alter table public.esc_writing_monthly_milestones enable row level security;
revoke all on public.esc_writing_monthly_milestones from public, anon, authenticated;

create or replace function public.esc_writing_record(p_author uuid, p_kind text, p_id text, p_chars integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_old integer;
  v_delta integer;
  v_day date := (now() at time zone 'Europe/Kyiv')::date;
  v_goal integer;
  v_today integer;
  v_paid integer;
  v_new_paid integer;
  v_ref uuid;
  v_month_total bigint;
  v_month_start date := date_trunc('month', (now() at time zone 'Europe/Kyiv'))::date;
  v_contributor uuid;
  v_eligible_authors uuid[];
  v_hash text;
  v_milestone_count integer;
  v_milestone integer;
begin
  if p_author is null or p_id is null or p_kind not in ('notebook','chapter','article','post','community_post') then return; end if;

  insert into public.esc_writing_documents(author_id,source_kind,source_id,max_chars)
  values(p_author,p_kind,p_id,0) on conflict do nothing;

  select max_chars into v_old
    from public.esc_writing_documents
   where author_id=p_author and source_kind=p_kind and source_id=p_id
   for update;

  v_delta := greatest(0,least(coalesce(p_chars,0),100000) - coalesce(v_old,0));
  if v_delta <= 0 then return; end if;

  -- Serialize month totals before any per-author spark-ledger locks are taken.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('writing-month:'||v_month_start::text,779004)
  );

  update public.esc_writing_documents
     set max_chars=greatest(max_chars,least(coalesce(p_chars,0),100000)),updated_at=now()
   where author_id=p_author and source_kind=p_kind and source_id=p_id;

  insert into public.esc_writing_activity_days(author_id,activity_date,chars_added)
  values(p_author,v_day,v_delta)
  on conflict(author_id,activity_date) do update
    set chars_added=public.esc_writing_activity_days.chars_added+excluded.chars_added;

  select coalesce((select daily_goal from public.esc_writing_goals where user_id=p_author),500)
    into v_goal;
  select chars_added,sparks_awarded into v_today,v_paid
    from public.esc_writing_activity_days
   where author_id=p_author and activity_date=v_day
   for update;

  v_new_paid := greatest(v_paid,least(floor(v_today/100.0)::integer,floor(v_goal/100.0)::integer));
  if v_new_paid > v_paid then
    v_hash := md5('writing-daily-tier:'||p_author::text||':'||v_day::text||':'||v_new_paid::text);
    v_ref := (substr(v_hash,1,8)||'-'||substr(v_hash,9,4)||'-'||substr(v_hash,13,4)||'-'||substr(v_hash,17,4)||'-'||substr(v_hash,21,12))::uuid;
    perform public.esc_spark_change(p_author,(v_new_paid-v_paid)::bigint,'writing_daily',v_ref);
    update public.esc_writing_activity_days set sparks_awarded=v_new_paid
     where author_id=p_author and activity_date=v_day;
  end if;

  select coalesce(sum(chars_added),0) into v_month_total
    from public.esc_writing_activity_days
   where activity_date>=v_month_start and activity_date<(v_month_start+interval '1 month')::date;

  v_milestone_count := (v_month_total / 1000000)::integer;
  if v_milestone_count > 0 then
    for v_milestone in 1..v_milestone_count loop
      insert into public.esc_writing_monthly_milestones(month_start,milestone,eligible_authors)
      select v_month_start,v_milestone,array_agg(distinct author_id order by author_id)
        from public.esc_writing_activity_days
       where activity_date>=v_month_start
         and activity_date<(v_month_start+interval '1 month')::date
         and chars_added>0
      on conflict(month_start,milestone) do nothing;

      select eligible_authors into v_eligible_authors
        from public.esc_writing_monthly_milestones
       where month_start=v_month_start and milestone=v_milestone;

      foreach v_contributor in array coalesce(v_eligible_authors,array[]::uuid[]) loop
        v_hash := md5('writing-month:'||v_month_start::text||':'||v_milestone::text||':'||v_contributor::text);
        v_ref := (substr(v_hash,1,8)||'-'||substr(v_hash,9,4)||'-'||substr(v_hash,13,4)||'-'||substr(v_hash,17,4)||'-'||substr(v_hash,21,12))::uuid;
        perform public.esc_spark_change(v_contributor,200,'writing_monthly',v_ref);
      end loop;
    end loop;
  end if;
end $$;

create or replace function public.esc_writing_progress()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid:=auth.uid();
  today date:=(now() at time zone 'Europe/Kyiv')::date;
  goal integer;
  chars integer;
  earned integer;
  streak integer;
  month_total bigint;
  month_goal bigint;
  writing_total bigint;
begin
  if u is null then raise exception 'sign in required'; end if;

  select coalesce((select daily_goal from public.esc_writing_goals where user_id=u),500)
    into goal;
  select coalesce(chars_added,0),coalesce(sparks_awarded,0)
    into chars,earned
    from public.esc_writing_activity_days
   where author_id=u and activity_date=today;
  chars:=coalesce(chars,0);
  earned:=coalesce(earned,0);

  with days as (
    select activity_date,row_number() over(order by activity_date desc) rn
      from public.esc_writing_activity_days
     where author_id=u and chars_added>0 and activity_date<=today
  )
  select count(*) into streak from days
   where activity_date=today-(rn::integer-1);

  select coalesce(sum(chars_added),0) into month_total
    from public.esc_writing_activity_days
   where activity_date>=date_trunc('month',today)::date
     and activity_date<(date_trunc('month',today)+interval '1 month')::date;

  month_goal := ((month_total / 1000000) + 1) * 1000000;

  select coalesce(sum(amount),0) into writing_total
    from public.esc_spark_ledger
   where user_id=u and reason in ('writing_daily','writing_monthly') and amount>0;

  return jsonb_build_object(
    'daily_goal',goal,
    'today_chars',chars,
    'today_sparks',earned,
    'writing_earned_total',writing_total,
    'streak',coalesce(streak,0),
    'monthly_chars',month_total,
    'monthly_goal',month_goal,
    'balance',public.esc_my_spark_balance()
  );
end $$;

revoke all on function public.esc_writing_record(uuid,text,text,integer) from public,anon,authenticated;
revoke all on function public.esc_writing_progress() from public,anon;
grant execute on function public.esc_writing_progress() to authenticated;

commit;
