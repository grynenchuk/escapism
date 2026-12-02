begin;
-- Give every incremental daily reward a distinct idempotency reference.
CREATE OR REPLACE FUNCTION public.esc_writing_record(p_author uuid, p_kind text, p_id text, p_chars integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_hash text;
begin
  if p_author is null or p_id is null or p_kind not in ('notebook','chapter','article','post','community_post') then return; end if;
  insert into public.esc_writing_documents(author_id,source_kind,source_id,max_chars)
  values(p_author,p_kind,p_id,0) on conflict do nothing;
  select max_chars into v_old from public.esc_writing_documents
   where author_id=p_author and source_kind=p_kind and source_id=p_id for update;
  v_delta := greatest(0,least(coalesce(p_chars,0),100000) - coalesce(v_old,0));
  if v_delta <= 0 then return; end if;
  update public.esc_writing_documents set max_chars=greatest(max_chars,least(coalesce(p_chars,0),100000)),updated_at=now()
   where author_id=p_author and source_kind=p_kind and source_id=p_id;
  insert into public.esc_writing_activity_days(author_id,activity_date,chars_added)
   values(p_author,v_day,v_delta)
   on conflict(author_id,activity_date) do update set chars_added=public.esc_writing_activity_days.chars_added+excluded.chars_added;
  select coalesce((select daily_goal from public.esc_writing_goals where user_id=p_author),500) into v_goal;
  select chars_added,sparks_awarded into v_today,v_paid from public.esc_writing_activity_days where author_id=p_author and activity_date=v_day for update;
  v_new_paid := greatest(v_paid,least(floor(v_today/100.0)::integer,floor(v_goal/100.0)::integer));
  if v_new_paid > v_paid then
    v_ref := (substr(md5('writing-daily-tier:' || p_author::text || ':' || v_day::text || ':' || v_new_paid::text),1,8)||'-'||substr(md5('writing-daily-tier:' || p_author::text || ':' || v_day::text || ':' || v_new_paid::text),9,4)||'-'||substr(md5('writing-daily-tier:' || p_author::text || ':' || v_day::text || ':' || v_new_paid::text),13,4)||'-'||substr(md5('writing-daily-tier:' || p_author::text || ':' || v_day::text || ':' || v_new_paid::text),17,4)||'-'||substr(md5('writing-daily-tier:' || p_author::text || ':' || v_day::text || ':' || v_new_paid::text),21,12))::uuid;
    perform public.esc_spark_change(p_author,(v_new_paid-v_paid)::bigint,'writing_daily',v_ref);
    update public.esc_writing_activity_days set sparks_awarded=v_new_paid where author_id=p_author and activity_date=v_day;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('writing-month:'||v_month_start::text,779004));
  select coalesce(sum(chars_added),0) into v_month_total from public.esc_writing_activity_days
   where activity_date>=v_month_start and activity_date<(v_month_start+interval '1 month')::date;
  if v_month_total>=100000 then
    v_hash:=md5('writing-month:'||v_month_start::text);
    v_ref:=(substr(v_hash,1,8)||'-'||substr(v_hash,9,4)||'-'||substr(v_hash,13,4)||'-'||substr(v_hash,17,4)||'-'||substr(v_hash,21,12))::uuid;
    for v_contributor in select distinct author_id from public.esc_writing_activity_days
      where activity_date>=v_month_start and activity_date<(v_month_start+interval '1 month')::date and chars_added>0
    loop
      perform public.esc_spark_change(v_contributor,200,'writing_monthly',v_ref);
    end loop;
  end if;
end $function$;
commit;

