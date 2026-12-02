begin;
create table if not exists public.esc_activity_days (
 user_id uuid not null references auth.users(id) on delete cascade,
 activity_date date not null,
 primary key(user_id, activity_date)
);
alter table public.esc_activity_days enable row level security;
revoke all on public.esc_activity_days from public, anon, authenticated;
create or replace function public.esc_record_activity_day() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'sign in required' using errcode='42501'; end if;
 insert into public.esc_activity_days(user_id,activity_date) values(auth.uid(),(now() at time zone 'Europe/Kyiv')::date) on conflict do nothing;
end $$;
create or replace function public.esc_admin_activity_stats() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is distinct from '5cbbb5f9-52b7-45fc-997e-7579d2270c60'::uuid then raise exception 'access denied' using errcode='42501'; end if;
 select jsonb_build_object('total',count(*),'today',count(*) filter(where (created_at at time zone 'Europe/Kyiv')::date=(now() at time zone 'Europe/Kyiv')::date),'week',count(*) filter(where created_at>=now()-interval '7 days'),'month',count(*) filter(where created_at>=now()-interval '30 days')) into result from auth.users;
 return result || (select jsonb_build_object('tracked',count(*),'returned',count(*) filter(where days>1),'one_day',count(*) filter(where days=1),'active_today',count(*) filter(where last_day=(now() at time zone 'Europe/Kyiv')::date)) from (select count(*) days,max(activity_date) last_day from public.esc_activity_days group by user_id) x);
end $$;
revoke all on function public.esc_record_activity_day(),public.esc_admin_activity_stats() from public,anon;
grant execute on function public.esc_record_activity_day(),public.esc_admin_activity_stats() to authenticated;
commit;
