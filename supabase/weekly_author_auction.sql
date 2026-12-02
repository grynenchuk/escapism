-- Weekly author auction: reserves bids and refunds everyone except the winner.
begin;
create table public.esc_author_auction_bids (
 id uuid primary key default gen_random_uuid(), week_start date not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 amount bigint not null check(amount>0), bid_at timestamptz not null default now(),
 settled_at timestamptz, is_winner boolean,
 unique(week_start,user_id)
);
create table public.esc_author_auction_requests (
 request_id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade,
 week_start date not null, amount bigint not null, created_at timestamptz not null default now()
);
create table public.esc_author_auction_results (
 week_start date primary key, winner_id uuid references auth.users(id) on delete set null,
 amount bigint not null check(amount>=0), settled_at timestamptz not null default now()
);
alter table public.esc_author_auction_bids enable row level security;
alter table public.esc_author_auction_requests enable row level security;
alter table public.esc_author_auction_results enable row level security;
revoke all on public.esc_author_auction_bids,public.esc_author_auction_requests,public.esc_author_auction_results from public,anon,authenticated;
-- An auction held this week chooses the additional author for the following Kyiv week.
create function public.esc_auction_next_week() returns date language sql stable set search_path='' as $$
 select (date_trunc('week',now() at time zone 'Europe/Kyiv')::date+7)
$$;
create function public.esc_author_auction_bid(p_amount bigint,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();wk date:=public.esc_auction_next_week();prior public.esc_author_auction_bids%rowtype; req public.esc_author_auction_requests%rowtype;top_bid bigint;bal bigint;
begin
 if u is null or p_request is null or p_amount is null or p_amount<1 or p_amount>100000000 then raise exception 'invalid bid';end if;
 -- Serialize the week first, then wallet; settlement uses the same lock order.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('auction:'||wk::text,779004));
 if wk<>(date_trunc('week',clock_timestamp() at time zone 'Europe/Kyiv')::date+7) or exists(select 1 from public.esc_author_auction_results where week_start=wk) then raise exception 'auction closed';end if;
 select * into req from public.esc_author_auction_requests where request_id=p_request;
 if found then
  if req.user_id<>u or req.week_start<>wk or req.amount<>p_amount then raise exception 'invalid request';end if;
  return jsonb_build_object('balance',public.esc_my_spark_balance(),'amount',p_amount,'week_start',wk);
 end if;
 if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then raise exception 'public profile required';end if;
 select coalesce(max(amount),0) into top_bid from public.esc_author_auction_bids where week_start=wk;
 select * into prior from public.esc_author_auction_bids where week_start=wk and user_id=u for update;
 if p_amount<=top_bid or p_amount<=coalesce(prior.amount,0) then raise exception 'bid must exceed current highest';end if;
 perform public.esc_my_achievements();
 bal:=public.esc_spark_change(u,-(p_amount-coalesce(prior.amount,0)),'auction_bid',p_request);
 insert into public.esc_author_auction_requests(request_id,user_id,week_start,amount) values(p_request,u,wk,p_amount);
 insert into public.esc_author_auction_bids(week_start,user_id,amount,bid_at) values(wk,u,p_amount,now()) on conflict(week_start,user_id) do update set amount=excluded.amount,bid_at=excluded.bid_at;
 return jsonb_build_object('balance',bal,'amount',p_amount,'week_start',wk);
end $$;
-- The closed week is settled once; any ineligible or losing bid is refunded atomically.
create function public.esc_author_auction_settle(p_week date) returns void language plpgsql security definer set search_path='' as $$
declare win uuid; winning_amount bigint; r record;
begin
 if p_week is null or p_week>date_trunc('week',now() at time zone 'Europe/Kyiv')::date or extract(isodow from p_week)<>1 then raise exception 'week not closed';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('auction:'||p_week::text,779004));
 if exists(select 1 from public.esc_author_auction_results where week_start=p_week) then return;end if;
 select b.user_id,b.amount into win,winning_amount from public.esc_author_auction_bids b join public.esc_public_profiles p on p.user_id=b.user_id and p.is_public where b.week_start=p_week order by b.amount desc,b.bid_at,b.id limit 1;
 -- Deterministic lock order avoids deadlocks with concurrent settlement of different weeks.
 for r in select * from public.esc_author_auction_bids where week_start=p_week and user_id is distinct from win order by user_id loop
  perform public.esc_spark_change(r.user_id,r.amount,'auction_refund',r.id);
 end loop;
 update public.esc_author_auction_bids set settled_at=now(),is_winner=(user_id=win) where week_start=p_week;
 insert into public.esc_author_auction_results(week_start,winner_id,amount) values(p_week,win,coalesce(winning_amount,0));
end $$;
create function public.esc_author_auction_view() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();wk date:=public.esc_auction_next_week();this_week date:=wk-7;highest bigint;mine bigint;winner jsonb;
begin
 if u is null then raise exception 'sign in required';end if;
 perform public.esc_author_auction_settle(this_week);
 select coalesce(max(amount),0),coalesce(max(amount) filter(where user_id=u),0) into highest,mine from public.esc_author_auction_bids where week_start=wk;
 select jsonb_build_object('user_id',p.user_id,'alias',p.alias,'name',p.name,'photo',p.photo) into winner from public.esc_author_auction_results r join public.esc_public_profiles p on p.user_id=r.winner_id and p.is_public where r.week_start=this_week;
 return jsonb_build_object('week_start',wk,'highest',highest,'my_bid',mine,'current_winner',winner,'balance',public.esc_my_spark_balance());
end $$;
create function public.esc_author_auction_settle_due() returns void language plpgsql security definer set search_path='' as $$
declare w date;
begin
 for w in select distinct b.week_start from public.esc_author_auction_bids b where b.week_start<=date_trunc('week',now() at time zone 'Europe/Kyiv')::date and not exists(select 1 from public.esc_author_auction_results r where r.week_start=b.week_start) order by b.week_start loop
  perform public.esc_author_auction_settle(w);
 end loop;
end $$;
create function public.esc_author_auction_winner() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('user_id',p.user_id,'alias',p.alias,'name',p.name,'photo',p.photo)
 from public.esc_author_auction_results r join public.esc_public_profiles p on p.user_id=r.winner_id
 where auth.uid() is not null and p.is_public and r.week_start=date_trunc('week',now() at time zone 'Europe/Kyiv')::date
$$;
revoke all on function public.esc_auction_next_week(),public.esc_author_auction_bid(bigint,uuid),public.esc_author_auction_settle(date),public.esc_author_auction_view(),public.esc_author_auction_settle_due(),public.esc_author_auction_winner() from public,anon,authenticated;
grant execute on function public.esc_author_auction_bid(bigint,uuid),public.esc_author_auction_view(),public.esc_author_auction_winner() to authenticated;
do $$ begin if exists(select 1 from cron.job where jobname='esc-author-auction-settle') then raise exception 'auction scheduler already exists';end if;end $$;
select cron.schedule('esc-author-auction-settle','0 * * * *',$job$select public.esc_author_auction_settle_due()$job$);
commit;
