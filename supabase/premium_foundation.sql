-- Premium membership and idempotent 30-day purchase.
begin;
create table if not exists public.esc_premium_memberships (
 user_id uuid primary key references auth.users(id) on delete cascade,
 active_until timestamptz not null,
 updated_at timestamptz not null default now()
);
alter table public.esc_premium_memberships enable row level security;
revoke all on public.esc_premium_memberships from public,anon,authenticated;
-- A stable purchase ID makes retries idempotent; lock ordering matches the shared spark ledger.
create table if not exists public.esc_premium_orders (
 order_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 active_until timestamptz not null,
 created_at timestamptz not null default now()
);
alter table public.esc_premium_orders enable row level security;
revoke all on public.esc_premium_orders from public,anon,authenticated;
create or replace function public.esc_premium_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); expires timestamptz;
begin
 if u is null then raise exception 'sign in required'; end if;
 select active_until into expires from public.esc_premium_memberships where user_id=u;
 return jsonb_build_object('active',coalesce(expires>now(),false),'active_until',expires,'price',1000,'days',30);
end $$;
create or replace function public.esc_premium_buy(p_order uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); existing public.esc_premium_orders%rowtype; expiry timestamptz;
begin
 if u is null or p_order is null then raise exception 'invalid order'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into existing from public.esc_premium_orders where order_id=p_order;
 if found then
  if existing.user_id<>u then raise exception 'invalid order'; end if;
  return jsonb_build_object('active',existing.active_until>now(),'active_until',existing.active_until,'balance',public.esc_my_spark_balance());
 end if;
 perform public.esc_my_achievements();
 select active_until into expiry from public.esc_premium_memberships where user_id=u;
 if expiry>now() then raise exception 'premium already active'; end if;
 perform public.esc_spark_change(u,-1000,'premium_order',p_order);
 expiry:=now()+interval '30 days';
 insert into public.esc_premium_memberships(user_id,active_until) values(u,expiry) on conflict(user_id) do update set active_until=excluded.active_until,updated_at=now();
 insert into public.esc_premium_orders(order_id,user_id,active_until) values(p_order,u,expiry);
 return jsonb_build_object('active',true,'active_until',expiry,'balance',public.esc_my_spark_balance());
end $$;
revoke all on function public.esc_premium_state(),public.esc_premium_buy(uuid) from public,anon,authenticated;
grant execute on function public.esc_premium_state(),public.esc_premium_buy(uuid) to authenticated;
commit;
