begin;

alter table public.esc_promotion_credits
 add column duration_hours integer not null default 24
 check (duration_hours in (6,12,24));

create function public.esc_promotion_credit_buy_v2(p_request uuid,p_hours integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 old public.esc_promotion_credits%rowtype;
 balance bigint;
 price integer;
begin
 if u is null or p_request is null then raise exception 'invalid request'; end if;
 price:=case p_hours when 6 then 200 when 12 then 500 when 24 then 1000 else null end;
 if price is null then raise exception 'invalid promotion duration'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into old from public.esc_promotion_credits where purchase_request=p_request;
 if found then
  if old.user_id<>u or old.duration_hours<>p_hours then raise exception 'request conflict'; end if;
  return jsonb_build_object('id',old.id,'hours',old.duration_hours,'balance',public.esc_my_spark_balance());
 end if;
 perform public.esc_my_achievements();
 balance:=public.esc_spark_change(u,-price,'promotion_credit',p_request);
 insert into public.esc_promotion_credits(user_id,purchase_request,duration_hours)
 values(u,p_request,p_hours) returning * into old;
 return jsonb_build_object('id',old.id,'hours',old.duration_hours,'balance',balance);
end $$;

-- Old clients can still purchase a credit, but the legacy call is limited to the
-- least expensive tier so it cannot bypass the new duration pricing.
create or replace function public.esc_promotion_credit_buy(p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return public.esc_promotion_credit_buy_v2(p_request,6);
end $$;

create or replace function public.esc_promotion_state()
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); available integer; by_hours jsonb;
begin
 if u is null then raise exception 'sign in required'; end if;
 select count(*) into available from public.esc_promotion_credits where user_id=u and use_request is null;
 select coalesce(jsonb_object_agg(duration_hours,quantity),'{}'::jsonb) into by_hours
 from (select duration_hours,count(*) as quantity from public.esc_promotion_credits
       where user_id=u and use_request is null group by duration_hours) tiers;
 return jsonb_build_object('available',available,'by_hours',by_hours,'balance',public.esc_my_spark_balance());
end $$;

create or replace function public.esc_promotion_current()
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if auth.uid() is null then return null; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('esc-promotion-scheduler',779004));
 update public.esc_promotion_credits c set post_id=null,use_request=null,queued_at=null
 where c.queued_at is not null and c.served_at is null and not exists
 (select 1 from public.esc_public_posts p join public.esc_public_profiles a on a.user_id=p.user_id
  where p.id=c.post_id and a.is_public);
 select c.post_id into result from public.esc_promotion_credits c
 join public.esc_public_posts p on p.id=c.post_id
 join public.esc_public_profiles a on a.user_id=p.user_id and a.is_public
 where c.served_at>clock_timestamp()-pg_catalog.make_interval(hours=>c.duration_hours)
 order by c.served_at desc limit 1;
 if result is null then
  update public.esc_promotion_credits set served_at=clock_timestamp()
  where id=(select c.id from public.esc_promotion_credits c
   join public.esc_public_posts p on p.id=c.post_id
   join public.esc_public_profiles a on a.user_id=p.user_id and a.is_public
   where c.queued_at is not null and c.served_at is null
   order by c.queued_at,c.id limit 1 for update of c skip locked)
  returning post_id into result;
 end if;
 return result;
end $$;

revoke all on function public.esc_promotion_credit_buy_v2(uuid,integer) from public,anon,authenticated;
grant execute on function public.esc_promotion_credit_buy_v2(uuid,integer) to authenticated;
grant execute on function public.esc_promotion_credit_buy(uuid),public.esc_promotion_state(),public.esc_promotion_current() to authenticated;

commit;
