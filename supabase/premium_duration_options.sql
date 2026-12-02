-- Offer both seven-day and thirty-day Premium purchases with server-side pricing.
create or replace function public.esc_premium_buy(p_order uuid, p_days integer, p_price integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); existing public.esc_premium_orders%rowtype; expiry timestamptz;
begin
 if u is null or p_order is null or not ((p_days=7 and p_price=500) or (p_days=30 and p_price=1000)) then raise exception 'invalid order'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into existing from public.esc_premium_orders where order_id=p_order;
 if found then
  if existing.user_id<>u then raise exception 'invalid order'; end if;
  return jsonb_build_object('active',existing.active_until>now(),'active_until',existing.active_until,'balance',public.esc_my_spark_balance());
 end if;
 perform public.esc_my_achievements();
 select active_until into expiry from public.esc_premium_memberships where user_id=u;
 if expiry>now() then raise exception 'premium already active'; end if;
 perform public.esc_spark_change(u,-p_price,'premium_order',p_order);
 expiry:=now()+pg_catalog.make_interval(days=>p_days);
 insert into public.esc_premium_memberships(user_id,active_until) values(u,expiry) on conflict(user_id) do update set active_until=excluded.active_until,updated_at=now();
 insert into public.esc_premium_orders(order_id,user_id,active_until) values(p_order,u,expiry);
 return jsonb_build_object('active',true,'active_until',expiry,'balance',public.esc_my_spark_balance());
end $$;
revoke all on function public.esc_premium_buy(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.esc_premium_buy(uuid,integer,integer) to authenticated;
