-- Creative activity counter: only counts text that has actually been saved.
begin;

create table if not exists public.esc_writing_goals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_goal integer not null default 500 check (daily_goal between 100 and 50000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.esc_writing_documents (
  author_id uuid not null references auth.users(id) on delete cascade,
  source_kind text not null check (source_kind in ('notebook','chapter','article','post','community_post')),
  source_id text not null,
  max_chars integer not null default 0 check (max_chars >= 0),
  updated_at timestamptz not null default now(),
  primary key (author_id, source_kind, source_id)
);

create table if not exists public.esc_writing_activity_days (
  author_id uuid not null references auth.users(id) on delete cascade,
  activity_date date not null,
  chars_added integer not null default 0 check (chars_added >= 0),
  sparks_awarded integer not null default 0 check (sparks_awarded >= 0),
  primary key (author_id, activity_date)
);
create index if not exists esc_writing_activity_month_idx
  on public.esc_writing_activity_days(activity_date, author_id);

alter table public.esc_writing_goals enable row level security;
alter table public.esc_writing_documents enable row level security;
alter table public.esc_writing_activity_days enable row level security;
revoke all on public.esc_writing_goals, public.esc_writing_documents, public.esc_writing_activity_days from public, anon, authenticated;
grant select on public.esc_writing_goals, public.esc_writing_activity_days to authenticated;
create policy esc_writing_goals_read_own on public.esc_writing_goals for select to authenticated using (user_id = (select auth.uid()));
create policy esc_writing_activity_read_own on public.esc_writing_activity_days for select to authenticated using (author_id = (select auth.uid()));

-- Establish a baseline for existing work so an edit to an old text does not earn
-- sparks for characters written before this feature was introduced.
insert into public.esc_writing_documents(author_id,source_kind,source_id,max_chars)
select user_id,'post',id::text,char_length(coalesce(body,'')) from public.esc_public_posts where char_length(coalesce(body,''))>0 on conflict do nothing;
insert into public.esc_writing_documents(author_id,source_kind,source_id,max_chars)
select author_id,'chapter',id::text,char_length(coalesce(body,'')) from public.esc_book_chapters where char_length(coalesce(body,''))>0 on conflict do nothing;
insert into public.esc_writing_documents(author_id,source_kind,source_id,max_chars)
select author_id,'article',id::text,char_length(coalesce(body,'')) from public.esc_literary_articles where char_length(coalesce(body,''))>0 on conflict do nothing;
insert into public.esc_writing_documents(author_id,source_kind,source_id,max_chars)
select author_id,'community_post',id::text,char_length(coalesce(body,'')) from public.esc_lit_group_posts where char_length(coalesce(body,''))>0 on conflict do nothing;
insert into public.esc_writing_documents(author_id,source_kind,source_id,max_chars)
select s.user_id,'notebook',coalesce(x->>'id',md5(s.user_id::text||':'||coalesce(x->>'title','')||':'||coalesce(x->>'text',''))),char_length(coalesce(x->>'text',''))
from public.author_state s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.content->'creations')='array' then s.content->'creations' else '[]'::jsonb end) x
where char_length(coalesce(x->>'text',''))>0 on conflict do nothing;

-- Each saved document contributes only the increase beyond its previous maximum.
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
    v_ref := (substr(md5(p_author::text || ':' || v_day::text),1,8)||'-'||substr(md5(p_author::text || ':' || v_day::text),9,4)||'-'||substr(md5(p_author::text || ':' || v_day::text),13,4)||'-'||substr(md5(p_author::text || ':' || v_day::text),17,4)||'-'||substr(md5(p_author::text || ':' || v_day::text),21,12))::uuid;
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
end $$;

revoke all on function public.esc_writing_record(uuid,text,text,integer) from public, anon, authenticated;

create or replace function public.esc_writing_capture_content()
returns trigger language plpgsql security definer set search_path = '' as $$
declare u uuid; k text; rid text; chars integer;
begin
  if tg_table_name='esc_public_posts' then
    u:=new.user_id; k:='post'; rid:=new.id::text; chars:=char_length(coalesce(new.body,''));
  elsif tg_table_name='esc_book_chapters' then
    u:=new.author_id; k:='chapter'; rid:=new.id::text; chars:=char_length(coalesce(new.body,''));
  elsif tg_table_name='esc_literary_articles' then
    u:=new.author_id; k:='article'; rid:=new.id::text; chars:=char_length(coalesce(new.body,''));
  elsif tg_table_name='esc_lit_group_posts' then
    u:=new.author_id; k:='community_post'; rid:=new.id::text; chars:=char_length(coalesce(new.body,''));
  elsif tg_table_name='author_state' then
    u:=new.user_id;
    for rid,chars in
      select coalesce(x->>'id',md5(u::text||':'||coalesce(x->>'title','')||':'||coalesce(x->>'text',''))),
             char_length(coalesce(x->>'text',''))
      from jsonb_array_elements(case when jsonb_typeof(new.content->'creations')='array' then new.content->'creations' else '[]'::jsonb end) x
      where char_length(coalesce(x->>'text',''))>0
    loop perform public.esc_writing_record(u,'notebook',rid,chars); end loop;
    return new;
  else return new;
  end if;
  if char_length(coalesce(new.body,''))>0 then perform public.esc_writing_record(u,k,rid,chars); end if;
  return new;
end $$;
revoke all on function public.esc_writing_capture_content() from public, anon, authenticated;

drop trigger if exists esc_writing_public_post_capture on public.esc_public_posts;
create trigger esc_writing_public_post_capture after insert or update of body on public.esc_public_posts for each row execute function public.esc_writing_capture_content();
drop trigger if exists esc_writing_chapter_capture on public.esc_book_chapters;
create trigger esc_writing_chapter_capture after insert or update of body on public.esc_book_chapters for each row execute function public.esc_writing_capture_content();
drop trigger if exists esc_writing_article_capture on public.esc_literary_articles;
create trigger esc_writing_article_capture after insert or update of body on public.esc_literary_articles for each row execute function public.esc_writing_capture_content();
drop trigger if exists esc_writing_state_capture on public.author_state;
create trigger esc_writing_state_capture after insert or update of content on public.author_state for each row execute function public.esc_writing_capture_content();
do $$ begin
  if to_regclass('public.esc_lit_group_posts') is not null then
    execute 'drop trigger if exists esc_writing_group_post_capture on public.esc_lit_group_posts';
    execute 'create trigger esc_writing_group_post_capture after insert or update of body on public.esc_lit_group_posts for each row execute function public.esc_writing_capture_content()';
  end if;
end $$;

-- Goal changes may unlock today's already-written symbols; settle them safely in the same ledger.
create or replace function public.esc_writing_set_daily_goal(p_goal integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid(); result integer; v_day date:=(now() at time zone 'Europe/Kyiv')::date; v_chars integer; v_paid integer; v_wanted integer; v_ref uuid; h text;
begin
  if u is null then raise exception 'sign in required'; end if;
  if p_goal is null or p_goal not between 100 and 50000 then raise exception 'goal must be between 100 and 50000'; end if;
  insert into public.esc_writing_goals(user_id,daily_goal) values(u,p_goal)
  on conflict(user_id) do update set daily_goal=excluded.daily_goal,updated_at=now();
  select chars_added,sparks_awarded into v_chars,v_paid from public.esc_writing_activity_days where author_id=u and activity_date=v_day for update;
  if found then
    v_wanted:=greatest(v_paid,least(floor(v_chars/100.0)::integer,floor(p_goal/100.0)::integer));
    if v_wanted>v_paid then
      h:=md5(u::text||':'||v_day::text); v_ref:=(substr(h,1,8)||'-'||substr(h,9,4)||'-'||substr(h,13,4)||'-'||substr(h,17,4)||'-'||substr(h,21,12))::uuid;
      perform public.esc_spark_change(u,(v_wanted-v_paid)::bigint,'writing_daily',v_ref);
      update public.esc_writing_activity_days set sparks_awarded=v_wanted where author_id=u and activity_date=v_day;
    end if;
  end if;
  select daily_goal into result from public.esc_writing_goals where user_id=u;
  return result;
end $$;

create or replace function public.esc_writing_progress()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Kyiv')::date; goal integer; chars integer; earned integer; streak integer; month_total bigint; writing_total bigint;
begin
  if u is null then raise exception 'sign in required'; end if;
  select coalesce((select daily_goal from public.esc_writing_goals where user_id=u),500) into goal;
  select coalesce(chars_added,0),coalesce(sparks_awarded,0) into chars,earned from public.esc_writing_activity_days where author_id=u and activity_date=today;
  chars:=coalesce(chars,0); earned:=coalesce(earned,0);
  with days as (select activity_date,row_number() over(order by activity_date desc) rn from public.esc_writing_activity_days where author_id=u and chars_added>0 and activity_date<=today)
  select count(*) into streak from days where activity_date=today-(rn::integer-1);
  select coalesce(sum(chars_added),0) into month_total from public.esc_writing_activity_days where activity_date>=date_trunc('month',today)::date and activity_date<(date_trunc('month',today)+interval '1 month')::date;
  select coalesce(sum(amount),0) into writing_total from public.esc_spark_ledger where user_id=u and reason in ('writing_daily','writing_monthly') and amount>0;
  return jsonb_build_object('daily_goal',goal,'today_chars',chars,'today_sparks',earned,'writing_earned_total',writing_total,'streak',coalesce(streak,0),'monthly_chars',month_total,'monthly_goal',100000,'balance',public.esc_my_spark_balance());
end $$;
revoke all on function public.esc_writing_set_daily_goal(integer) from public,anon;
revoke all on function public.esc_writing_progress() from public,anon;
grant execute on function public.esc_writing_set_daily_goal(integer),public.esc_writing_progress() to authenticated;

commit;
