-- Adds 16 new animated Escapism badges at the existing 1,000-spark price.
begin;
alter table public.esc_badge_purchases drop constraint if exists esc_badge_purchases_badge_id_check;
alter table public.esc_badge_purchases add constraint esc_badge_purchases_badge_id_check
 check((badge_id between 0 and 35 or badge_id between 100 and 131 or badge_id between 200 and 223));
alter table public.esc_badge_equipped drop constraint if exists esc_badge_equipped_badge_id_check;
alter table public.esc_badge_equipped add constraint esc_badge_equipped_badge_id_check
 check((badge_id between 0 and 35 or badge_id between 100 and 131 or badge_id between 200 and 223));
create or replace function public.esc_badge_buy(p_badge smallint) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ref uuid; price integer;
begin
 if u is null or p_badge is null or not (p_badge between 0 and 35 or p_badge between 100 and 131 or p_badge between 200 and 223) then raise exception 'invalid badge'; end if;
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
commit;
