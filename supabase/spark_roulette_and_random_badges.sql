-- Spark shop: random badge purchases and a transparent, server-determined prize roulette.
begin;

-- Six collectible badges are awarded only by the roulette and can be equipped in the profile.
alter table public.esc_badge_purchases drop constraint if exists esc_badge_purchases_badge_id_check;
alter table public.esc_badge_purchases add constraint esc_badge_purchases_badge_id_check
 check((badge_id between 0 and 35 or badge_id between 100 and 131 or badge_id between 200 and 223 or badge_id between 300 and 305));
alter table public.esc_badge_equipped drop constraint if exists esc_badge_equipped_badge_id_check;
alter table public.esc_badge_equipped add constraint esc_badge_equipped_badge_id_check
 check((badge_id between 0 and 35 or badge_id between 100 and 131 or badge_id between 200 and 223 or badge_id between 300 and 305));

create table if not exists public.esc_random_badge_orders(
 request_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 category text not null check(category in ('simple','color','animated')),
 badge_id smallint not null,
 price integer not null check(price>0),
 created_at timestamptz not null default now(),
 foreign key(user_id,badge_id) references public.esc_badge_purchases(user_id,badge_id)
);
alter table public.esc_random_badge_orders enable row level security;
revoke all on public.esc_random_badge_orders from public,anon,authenticated;

create table if not exists public.esc_spark_roulette_spins(
 request_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 rarity text not null check(rarity in ('none','common','uncommon','epic','rare','legendary')),
 prize_code text not null,
 badge_id smallint,
 promotion_id uuid references public.esc_promotion_credits(id),
 premium_order_id uuid references public.esc_premium_orders(order_id),
 cost integer not null default 50 check(cost=50),
 created_at timestamptz not null default now(),
 foreign key(user_id,badge_id) references public.esc_badge_purchases(user_id,badge_id)
);
create index if not exists esc_spark_roulette_spins_user_time on public.esc_spark_roulette_spins(user_id,created_at desc);
alter table public.esc_spark_roulette_spins enable row level security;
revoke all on public.esc_spark_roulette_spins from public,anon,authenticated;

insert into public.esc_achievement_defs(id,kind,activity,target,reward,title,description,icon,sort_order)
values('w_roulette_rare','weekly','roulette_rare',1,50,'Зоряна удача','Вибий рідкісний або легендарний приз у рулетці цього тижня.','✧',99)
on conflict(id) do nothing;

create or replace function public.esc_badge_buy_random(p_request uuid,p_category text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); old public.esc_random_badge_orders%rowtype;
 low_id integer; high_id integer; price integer; picked smallint; balance bigint;
begin
 if u is null or p_request is null then raise exception 'invalid request'; end if;
 if p_category='simple' then low_id:=0;high_id:=35;price:=200;
 elsif p_category='color' then low_id:=100;high_id:=131;price:=350;
 elsif p_category='animated' then low_id:=200;high_id:=223;price:=700;
 else raise exception 'invalid badge category'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into old from public.esc_random_badge_orders where request_id=p_request;
 if found then
  if old.user_id<>u or old.category<>p_category then raise exception 'request conflict'; end if;
  return jsonb_build_object('badge_id',old.badge_id,'category',old.category,'price',old.price,'balance',public.esc_my_spark_balance());
 end if;
 select ids.badge_id::smallint into picked
 from pg_catalog.generate_series(low_id,high_id) as ids(badge_id)
 where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
 order by pg_catalog.gen_random_uuid() limit 1;
 if picked is null then raise exception 'collection complete'; end if;
 perform public.esc_my_achievements();
 balance:=public.esc_spark_change(u,-price,'random_badge_purchase',p_request);
 insert into public.esc_badge_purchases(user_id,badge_id) values(u,picked);
 insert into public.esc_badge_equipped(user_id,badge_id) values(u,picked)
 on conflict(user_id) do update set badge_id=excluded.badge_id;
 insert into public.esc_random_badge_orders(request_id,user_id,category,badge_id,price)
 values(p_request,u,p_category,picked,price);
 return jsonb_build_object('badge_id',picked,'category',p_category,'price',price,'balance',balance);
end $$;

create or replace function public.esc_spark_roulette_spin(p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); old public.esc_spark_roulette_spins%rowtype;
 entropy uuid; roll numeric; rarity text; prize text; badge smallint;
 promotion uuid; premium_order uuid; premium_until timestamptz; balance bigint;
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
 if roll<0.005 then
  rarity:='legendary';prize:='premium_90';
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
 elsif roll<0.05 then
  rarity:='rare';prize:='unique_badge';
  select ids.badge_id::smallint into badge from pg_catalog.generate_series(301,305) as ids(badge_id)
  where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
  order by pg_catalog.gen_random_uuid() limit 1;
  if badge is not null then insert into public.esc_badge_purchases(user_id,badge_id) values(u,badge);
  else rarity:='rare';prize:='promotion_24'; end if;
 elsif roll<0.10 then
  rarity:='epic';prize:='promotion_24';
 elsif roll<0.25 then
  rarity:='uncommon';prize:='promotion_12';
 elsif roll<0.55 then
  rarity:='common';prize:='random_animated_badge';
  select ids.badge_id::smallint into badge from pg_catalog.generate_series(200,223) as ids(badge_id)
  where not exists(select 1 from public.esc_badge_purchases b where b.user_id=u and b.badge_id=ids.badge_id)
  order by pg_catalog.gen_random_uuid() limit 1;
  if badge is not null then insert into public.esc_badge_purchases(user_id,badge_id) values(u,badge);
  else rarity:='common';prize:='promotion_6'; end if;
 else rarity:='none';prize:='no_prize';
 end if;
 if prize in ('promotion_24','promotion_12','promotion_6') then
  insert into public.esc_promotion_credits(user_id,purchase_request,duration_hours)
  values(u,pg_catalog.gen_random_uuid(),case prize when 'promotion_24' then 24 when 'promotion_12' then 12 else 6 end)
  returning id into promotion;
 end if;
 insert into public.esc_spark_roulette_spins(request_id,user_id,rarity,prize_code,badge_id,promotion_id,premium_order_id)
 values(p_request,u,rarity,prize,badge,promotion,premium_order);
 if rarity in ('rare','legendary') then perform public.esc_achievement_record(u,'roulette_rare',p_request); end if;
 select public.esc_my_spark_balance() into balance;
 return jsonb_build_object('rarity',rarity,'prize_code',prize,'badge_id',badge,
  'premium_until',premium_until,'promotion_hours',case prize when 'promotion_24' then 24 when 'promotion_12' then 12 when 'promotion_6' then 6 else null end,
  'balance',balance);
end $$;

revoke all on function public.esc_badge_buy_random(uuid,text),public.esc_spark_roulette_spin(uuid) from public,anon,authenticated;
grant execute on function public.esc_badge_buy_random(uuid,text),public.esc_spark_roulette_spin(uuid) to authenticated;

commit;
