begin;
create table if not exists public.esc_weekly_author_results (
 week_start date primary key, author_id uuid references public.esc_public_profiles(user_id) on delete set null,
 score bigint not null default 0, interactions bigint not null default 0
);
alter table public.esc_weekly_author_results enable row level security;
revoke all on public.esc_weekly_author_results from public,anon,authenticated;
create or replace function public.esc_featured_authors() returns jsonb language plpgsql security definer set search_path='' as $$
declare v_week date:=(date_trunc('week',now() at time zone 'Europe/Kyiv'))::date; v_start timestamptz; v_winner uuid; v_score bigint; v_interactions bigint; v_weekly jsonb; v_new jsonb;
begin
 if auth.uid() is null then raise exception 'sign in required'; end if;
 v_start:=v_week::timestamp at time zone 'Europe/Kyiv';
 if not exists(select 1 from public.esc_weekly_author_results where week_start=v_week) then
  with activity as (
   select p.user_id,l.user_id actor,1 points from public.esc_post_likes l join public.esc_public_posts p on p.id=l.post_id where l.user_id<>p.user_id and l.created_at>=((v_week-7)::timestamp at time zone 'Europe/Kyiv') and l.created_at<v_start
   union all select p.user_id,r.user_id,3 from public.esc_reposts r join public.esc_public_posts p on p.id=r.post_id where r.user_id<>p.user_id and r.created_at>=((v_week-7)::timestamp at time zone 'Europe/Kyiv') and r.created_at<v_start
  ) select a.user_id,sum(a.points),count(*) into v_winner,v_score,v_interactions from activity a join public.esc_public_profiles p on p.user_id=a.user_id and p.is_public group by a.user_id,p.created_at order by sum(a.points) desc,count(*) desc,p.created_at asc,a.user_id limit 1;
  insert into public.esc_weekly_author_results(week_start,author_id,score,interactions) values(v_week,v_winner,coalesce(v_score,0),coalesce(v_interactions,0)) on conflict(week_start) do nothing;
 end if;
 select jsonb_build_object('user_id',p.user_id,'alias',p.alias,'name',p.name,'photo',p.photo,'city',p.city) into v_weekly from public.esc_weekly_author_results w join public.esc_public_profiles p on p.user_id=w.author_id and p.is_public where w.week_start=v_week;
 with activity as (
  select p.user_id,l.user_id actor,1 points from public.esc_post_likes l join public.esc_public_posts p on p.id=l.post_id where l.user_id<>p.user_id and l.created_at>=now()-interval '7 days'
  union all select p.user_id,r.user_id,3 from public.esc_reposts r join public.esc_public_posts p on p.id=r.post_id where r.user_id<>p.user_id and r.created_at>=now()-interval '7 days'
 ), scores as (select user_id,sum(points) score,count(*) interactions from activity group by user_id)
 select jsonb_build_object('user_id',p.user_id,'alias',p.alias,'name',p.name,'photo',p.photo,'city',p.city) into v_new from scores s join public.esc_public_profiles p on p.user_id=s.user_id and p.is_public where p.created_at>=now()-interval '30 days' order by s.score desc,s.interactions desc,p.created_at desc,p.user_id limit 1;
 return jsonb_build_object('weekly',v_weekly,'new_voice',v_new,'week_start',v_week);
end $$;
revoke all on function public.esc_featured_authors() from public,anon;
grant execute on function public.esc_featured_authors() to authenticated;
commit;
