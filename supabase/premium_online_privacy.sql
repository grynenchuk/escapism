begin;
create table if not exists public.esc_premium_privacy(user_id uuid primary key references auth.users(id) on delete cascade,hide_online boolean not null default false,updated_at timestamptz not null default now());
alter table public.esc_premium_privacy enable row level security;
revoke all on public.esc_premium_privacy from public,anon,authenticated;
create or replace function public.esc_premium_online_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); expiry timestamptz; h boolean;
begin
 if u is null then raise exception 'sign in required'; end if;
 select active_until into expiry from public.esc_premium_memberships where user_id=u;
 select hide_online into h from public.esc_premium_privacy where user_id=u;
 return jsonb_build_object('active',coalesce(expiry>now(),false),'hidden',coalesce(expiry>now(),false) and coalesce(h,false),'active_until',expiry);
end $$;
create or replace function public.esc_premium_set_online_hidden(p_hidden boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or p_hidden is null then raise exception 'invalid request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 if p_hidden and not exists(select 1 from public.esc_premium_memberships where user_id=u and active_until>now()) then raise exception 'premium required'; end if;
 insert into public.esc_premium_privacy(user_id,hide_online) values(u,p_hidden) on conflict(user_id) do update set hide_online=excluded.hide_online,updated_at=now();
 return public.esc_premium_online_state();
end $$;
revoke all on function public.esc_premium_online_state(),public.esc_premium_set_online_hidden(boolean) from public,anon,authenticated;
grant execute on function public.esc_premium_online_state(),public.esc_premium_set_online_hidden(boolean) to authenticated;
commit;
