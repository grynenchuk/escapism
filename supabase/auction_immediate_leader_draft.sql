-- DRAFT ONLY. Rollout must first pause old bidding and verify no unprocessed bids.
-- Existing bidders agreed to refunds; never change their terms retroactively.
begin;
lock table public.esc_author_auction_bids in access exclusive mode;
do $$ begin
 if exists(select 1 from public.esc_author_auction_bids where settled_at is null) then
  raise exception 'existing bids require previous refundable terms';
 end if;
end $$;
create or replace function public.esc_author_auction_settle(p_week date) returns void language plpgsql security definer set search_path='' as $$
declare win uuid; winning_amount bigint;
begin
 if p_week is null or p_week>date_trunc('week',now() at time zone 'Europe/Kyiv')::date or extract(isodow from p_week)<>1 then raise exception 'week not closed';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('auction:'||p_week::text,779004));
 if exists(select 1 from public.esc_author_auction_results where week_start=p_week) then return;end if;
 select b.user_id,b.amount into win,winning_amount from public.esc_author_auction_bids b join public.esc_public_profiles p on p.user_id=b.user_id and p.is_public where b.week_start=p_week order by b.amount desc,b.bid_at,b.id limit 1;
 update public.esc_author_auction_bids set settled_at=now(),is_winner=(user_id=win) where week_start=p_week;
 insert into public.esc_author_auction_results(week_start,winner_id,amount) values(p_week,win,coalesce(winning_amount,0));
end $$;
create or replace function public.esc_author_auction_winner() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('user_id',p.user_id,'alias',p.alias,'name',p.name,'photo',p.photo)
 from public.esc_author_auction_bids b join public.esc_public_profiles p on p.user_id=b.user_id
 where auth.uid() is not null and p.is_public and b.week_start=public.esc_auction_next_week()
 order by b.amount desc,b.bid_at,b.id limit 1
$$;
create or replace function public.esc_author_auction_view() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();wk date:=public.esc_auction_next_week();highest bigint;mine bigint;leader jsonb;
begin
 if u is null then raise exception 'sign in required';end if;
 perform public.esc_author_auction_settle(wk-7);
 select coalesce(max(amount),0),coalesce(max(amount) filter(where user_id=u),0) into highest,mine from public.esc_author_auction_bids where week_start=wk;
 leader:=public.esc_author_auction_winner();
 return jsonb_build_object('week_start',wk,'highest',highest,'my_bid',mine,'current_winner',leader,'balance',public.esc_my_spark_balance());
end $$;
-- grant/revocation deliberately omitted: needs coordinated deployment and explicit approval.
commit;
