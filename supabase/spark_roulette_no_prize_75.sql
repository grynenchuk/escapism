-- Raise no-prize chance to 75% and halve every prize outcome while preserving tier proportions.
create or replace function public.esc_spark_roulette_spin(p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); old public.esc_spark_roulette_spins%rowtype;
 entropy uuid; roll numeric; rarity text; prize text; badge smallint;
 promotion uuid; premium_order uuid; premium_until timestamptz; balance bigint;
 low_id integer; high_id integer; spark_amount integer:=0;
begin
 if u is null or p_request is null then raise exception 'invalid request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into old from public.esc_spark_roulette_spins where request_id=p_request;
 if found then
  if old.user_id<>u then raise exception 'request conflict'; end if;
  return jsonb_build_object('rarity',old.rarity,'prize_code',old.prize_code,'badge_id',old.badge_id,
   'premium_until',(select active_until from public.esc_premium_memberships where user_id=u),
   'promotion_hours',(select duration_hours from public.esc_promotion_credits where id=old.promotion_id),
   'balance',public.esc_my_spark_balance());
 end if;
 perform public.esc_my_achievements();
 perform public.esc_spark_change(u,-50,'spark_roulette_spin',p_request);
 entropy:=pg_catalog.gen_random_uuid();
 roll:=(('x'||pg_catalog.substr(entropy::text,1,6))::bit(24)::integer)::numeric/16777216.0;
 if roll<0.0025 then
  rarity:='legendary';
  if roll<0.00125 then
   prize:='premium_90';
   select ids.badge_id::smallint into badge from pg_catalog.generate_series(300,305) as ids(badge_id)
   where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
   order by pg_catalog.gen_random_uuid() limit 1;
   if badge is not null then
    insert into public.esc_badge_purchases(user_id,badge_id) values(u,badge);
    prize:='premium_90_unique';
   end if;
   premium_order:=pg_catalog.gen_random_uuid();
   select active_until into premium_until from public.esc_premium_memberships where user_id=u for update;
   premium_until:=greatest(coalesce(premium_until,pg_catalog.clock_timestamp()),pg_catalog.clock_timestamp())+interval '90 days';
   insert into public.esc_premium_memberships(user_id,active_until) values(u,premium_until)
    on conflict(user_id) do update set active_until=excluded.active_until,updated_at=pg_catalog.clock_timestamp();
   insert into public.esc_premium_orders(order_id,user_id,active_until) values(premium_order,u,premium_until);
  else prize:='spark_2000';spark_amount:=2000; end if;
 elsif roll<0.025 then
  rarity:='rare';
  if roll<0.01375 then prize:='spark_1000';spark_amount:=1000;
  else
   prize:='unique_badge';
   select ids.badge_id::smallint into badge from pg_catalog.generate_series(301,305) as ids(badge_id)
   where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
   order by pg_catalog.gen_random_uuid() limit 1;
   if badge is not null then insert into public.esc_badge_purchases(user_id,badge_id) values(u,badge);
   else prize:='promotion_24'; end if;
  end if;
 elsif roll<0.05 then
  rarity:='epic';
  if roll<0.0333334 then prize:='promotion_24';
  elsif roll<0.0416667 then
   prize:='random_animated_badge';low_id:=200;high_id:=223;
   select ids.badge_id::smallint into badge from pg_catalog.generate_series(low_id,high_id) as ids(badge_id)
   where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
   order by pg_catalog.gen_random_uuid() limit 1;
   if badge is not null then insert into public.esc_badge_purchases(user_id,badge_id) values(u,badge);
   else prize:='promotion_24'; end if;
  else prize:='spark_500';spark_amount:=500; end if;
 elsif roll<0.125 then
  rarity:='uncommon';
  if roll<0.075 then prize:='promotion_12';
  elsif roll<0.10 then
   prize:='random_color_badge';low_id:=100;high_id:=131;
   select ids.badge_id::smallint into badge from pg_catalog.generate_series(low_id,high_id) as ids(badge_id)
   where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
   order by pg_catalog.gen_random_uuid() limit 1;
   if badge is not null then insert into public.esc_badge_purchases(user_id,badge_id) values(u,badge);
   else prize:='promotion_12'; end if;
  else prize:='spark_200';spark_amount:=200; end if;
 elsif roll<0.25 then
  rarity:='common';
  if roll<0.15625 then
   prize:='random_simple_badge';low_id:=0;high_id:=35;
   select ids.badge_id::smallint into badge from pg_catalog.generate_series(low_id,high_id) as ids(badge_id)
   where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
   order by pg_catalog.gen_random_uuid() limit 1;
   if badge is not null then insert into public.esc_badge_purchases(user_id,badge_id) values(u,badge);
   else prize:='promotion_6'; end if;
  elsif roll<0.1875 then prize:='spark_100';spark_amount:=100;
  elsif roll<0.21875 then prize:='spark_50';spark_amount:=50;
  else prize:='promotion_6'; end if;
 else rarity:='none';prize:='no_prize';
 end if;
 if prize in ('promotion_24','promotion_12','promotion_6') then
  insert into public.esc_promotion_credits(user_id,purchase_request,duration_hours)
  values(u,pg_catalog.gen_random_uuid(),case prize when 'promotion_24' then 24 when 'promotion_12' then 12 else 6 end)
  returning id into promotion;
 end if;
 if spark_amount>0 then
  perform public.esc_spark_change(u,spark_amount,'spark_roulette_prize',pg_catalog.gen_random_uuid());
 end if;
 insert into public.esc_spark_roulette_spins(request_id,user_id,rarity,prize_code,badge_id,promotion_id,premium_order_id)
 values(p_request,u,rarity,prize,badge,promotion,premium_order);
 if rarity in ('rare','legendary') then perform public.esc_achievement_record(u,'roulette_rare',p_request); end if;
 select public.esc_my_spark_balance() into balance;
 return jsonb_build_object('rarity',rarity,'prize_code',prize,'badge_id',badge,
  'premium_until',premium_until,'promotion_hours',case prize when 'promotion_24' then 24 when 'promotion_12' then 12 when 'promotion_6' then 6 else null end,
  'balance',balance);
end $$;
revoke all on function public.esc_spark_roulette_spin(uuid) from public,anon,authenticated;
grant execute on function public.esc_spark_roulette_spin(uuid) to authenticated;
