-- Requires spark_ledger.sql; badges are bought once and may be equipped or removed for free.
begin;
create table if not exists public.esc_badge_purchases(
 user_id uuid not null references auth.users(id) on delete cascade,
 badge_id smallint not null check((badge_id between 0 and 35 or badge_id between 100 and 131 or badge_id between 200 and 223)),
 purchased_at timestamptz not null default now(),
 primary key(user_id,badge_id)
);
create table if not exists public.esc_badge_equipped(
 user_id uuid primary key references auth.users(id) on delete cascade,
 badge_id smallint not null check((badge_id between 0 and 35 or badge_id between 100 and 131 or badge_id between 200 and 223)),
 foreign key(user_id,badge_id) references public.esc_badge_purchases(user_id,badge_id) on delete cascade
);
alter table public.esc_badge_purchases enable row level security;
alter table public.esc_badge_equipped enable row level security;
revoke all on public.esc_badge_purchases,public.esc_badge_equipped from public,anon,authenticated;
create or replace function public.esc_badge_shop_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); b bigint; owned jsonb; chosen smallint;
begin
 if u is null then raise exception 'sign in required'; end if;
 b:=public.esc_my_spark_balance();
 select coalesce(jsonb_agg(badge_id order by badge_id),'[]'::jsonb) into owned from public.esc_badge_purchases where user_id=u;
 select badge_id into chosen from public.esc_badge_equipped where user_id=u;
 return jsonb_build_object('balance',b,'owned',owned,'equipped',chosen,'prices',jsonb_build_object('simple',300,'color',500,'animated',1000));
end $$;
create or replace function public.esc_badge_buy(p_badge smallint) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ref uuid; price integer;
begin
 if u is null or p_badge is null or not (p_badge between 0 and 35 or p_badge between 100 and 131 or p_badge between 200 and 207) then raise exception 'invalid badge'; end if;
 price:=case when p_badge<100 then 300 when p_badge<200 then 500 else 1000 end;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 perform public.esc_my_achievements();
 if not exists(select 1 from public.esc_badge_purchases where user_id=u and badge_id=p_badge) then
  ref:=pg_catalog.gen_random_uuid();
  perform public.esc_spark_change(u,-price,'badge_purchase',ref);
  insert into public.esc_badge_purchases(user_id,badge_id) values(u,p_badge);
 end if;
 insert into public.esc_badge_equipped(user_id,badge_id) values(u,p_badge) on conflict(user_id) do update set badge_id=excluded.badge_id;
 return public.esc_badge_shop_state();
end $$;
create or replace function public.esc_badge_select(p_badge smallint) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'sign in required'; end if;
 if p_badge is null then delete from public.esc_badge_equipped where user_id=u;
 elsif not exists(select 1 from public.esc_badge_purchases where user_id=u and badge_id=p_badge) then raise exception 'badge not owned';
 else insert into public.esc_badge_equipped(user_id,badge_id) values(u,p_badge) on conflict(user_id) do update set badge_id=excluded.badge_id; end if;
 return public.esc_badge_shop_state();
end $$;
create or replace function public.esc_badges_for_profiles(p_users uuid[]) returns table(user_id uuid,badge_id smallint) language sql stable security definer set search_path='' as $$
 select b.user_id,b.badge_id from public.esc_badge_equipped b join public.esc_public_profiles p on p.user_id=b.user_id where p.is_public and b.user_id=any(p_users) limit 100
$$;
revoke all on function public.esc_badge_shop_state(),public.esc_badge_buy(smallint),public.esc_badge_select(smallint),public.esc_badges_for_profiles(uuid[]) from public,anon;
grant execute on function public.esc_badge_shop_state(),public.esc_badge_buy(smallint),public.esc_badge_select(smallint),public.esc_badges_for_profiles(uuid[]) to authenticated;
commit;
