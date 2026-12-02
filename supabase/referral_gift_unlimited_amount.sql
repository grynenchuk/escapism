-- Keep Premium gifting limited by available balance, without an arbitrary transfer ceiling.
begin;
alter table public.esc_spark_gifts drop constraint if exists esc_spark_gifts_amount_check;
alter table public.esc_spark_gifts add constraint esc_spark_gifts_amount_check check (amount > 0);
create or replace function public.esc_spark_gift(p_recipient uuid,p_amount bigint,p_request uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); old_gift public.esc_spark_gifts%rowtype; premium boolean; spent bigint; month_start timestamptz; lock_id uuid; sender_balance bigint; recipient_balance bigint;
begin
  if u is null then raise exception 'sign in required'; end if;
  if p_recipient is null or p_request is null or p_amount is null or p_amount<=0 or p_recipient=u then raise exception 'invalid gift'; end if;
  perform 1 from public.esc_public_profiles where user_id=p_recipient and is_public for share;
  if not found then raise exception 'recipient unavailable'; end if;
  for lock_id in select x from (values(u),(p_recipient)) as ids(x) order by x loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(lock_id::text,779004));
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':'||p_recipient::text||':gift-month',779007));
  select * into old_gift from public.esc_spark_gifts where request_id=p_request;
  if found then
    if old_gift.sender_id<>u or old_gift.recipient_id<>p_recipient or old_gift.amount<>p_amount then raise exception 'gift request conflict'; end if;
    return jsonb_build_object('amount',old_gift.amount,'balance',public.esc_my_spark_balance(),'status','sent');
  end if;
  month_start:=date_trunc('month',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv';
  select exists(select 1 from public.esc_premium_memberships where user_id=u and active_until>pg_catalog.clock_timestamp()) into premium;
  if not premium then
    select coalesce(sum(amount),0) into spent from public.esc_spark_gifts where sender_id=u and recipient_id=p_recipient and created_at>=month_start;
    if spent+p_amount>500 then raise exception 'monthly gift limit exceeded'; end if;
  end if;
  perform public.esc_my_achievements();
  sender_balance:=public.esc_spark_change(u,-p_amount,'spark_gift_sent',p_request);
  recipient_balance:=public.esc_spark_change(p_recipient,p_amount,'spark_gift_received',p_request);
  insert into public.esc_spark_gifts(request_id,sender_id,recipient_id,amount) values(p_request,u,p_recipient,p_amount);
  return jsonb_build_object('amount',p_amount,'balance',sender_balance,'recipient_balance',recipient_balance,'status','sent');
end $$;
revoke all on function public.esc_spark_gift(uuid,bigint,uuid) from public,anon;
grant execute on function public.esc_spark_gift(uuid,bigint,uuid) to authenticated;
commit;
