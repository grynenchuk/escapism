-- DRAFT. Not deployable: old contest mutation endpoints must be audited and restricted,
-- currency/format UI and result rules must be integrated, and tests must pass first.
begin;
create table public.esc_spark_contest_funds(
 contest_id uuid primary key references public.esc_community_contests(id) on delete cascade,
 organizer uuid not null references auth.users(id),
 initial_prize bigint not null check(initial_prize>=0),
 entry_fee bigint not null check(entry_fee>=0),
 fund bigint not null check(fund>=0),
 state text not null default 'open' check(state in ('open','paid','cancelled')),
 winner uuid references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.esc_spark_contest_payments(
 id uuid primary key default gen_random_uuid(),
 contest_id uuid not null references public.esc_community_contests(id) on delete cascade,
 user_id uuid not null references auth.users(id),
 amount bigint not null check(amount>=0),
 paid_at timestamptz not null default now(),
 refunded_at timestamptz
);
create unique index esc_spark_contest_one_active_payment on public.esc_spark_contest_payments(contest_id,user_id) where refunded_at is null;
alter table public.esc_spark_contest_funds enable row level security;
alter table public.esc_spark_contest_payments enable row level security;
revoke all on public.esc_spark_contest_funds,public.esc_spark_contest_payments from public,anon,authenticated;
-- Caller must lock the contest first; all balance movements are transactional.
create function public.esc_spark_contest_reserve(p_contest uuid,p_prize bigint,p_fee bigint) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or p_prize<0 or p_fee<0 or p_prize>100000000 or p_fee>100000000 or not exists(select 1 from public.esc_community_contests where id=p_contest and owner_id=u) then raise exception 'invalid contest fund';end if;
 perform 1 from public.esc_community_contests where id=p_contest for update;
 if p_prize>0 then perform public.esc_my_achievements();perform public.esc_spark_change(u,-p_prize,'contest_prize_reserve',p_contest);end if;
 insert into public.esc_spark_contest_funds(contest_id,organizer,initial_prize,entry_fee,fund) values(p_contest,u,p_prize,p_fee,p_prize);
end $$;
create function public.esc_spark_contest_take_entry(p_contest uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare f public.esc_spark_contest_funds%rowtype; payment uuid:=gen_random_uuid();
begin
 select * into f from public.esc_spark_contest_funds where contest_id=p_contest for update;
 if not found or f.state<>'open' then raise exception 'contest fund unavailable';end if;
 if exists(select 1 from public.esc_spark_contest_payments where contest_id=p_contest and user_id=p_user and refunded_at is null) then return;end if;
 if auth.uid() is distinct from p_user then raise exception 'invalid participant';end if;
 if f.entry_fee>0 then perform public.esc_my_achievements();perform public.esc_spark_change(p_user,-f.entry_fee,'contest_entry',payment);end if;
 insert into public.esc_spark_contest_payments(id,contest_id,user_id,amount) values(payment,p_contest,p_user,f.entry_fee);
 update public.esc_spark_contest_funds set fund=fund+f.entry_fee where contest_id=p_contest;
end $$;
create function public.esc_spark_contest_return_entry(p_contest uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare f public.esc_spark_contest_funds%rowtype; payment public.esc_spark_contest_payments%rowtype;
begin
 select * into f from public.esc_spark_contest_funds where contest_id=p_contest for update;
 if not found or f.state<>'open' then return;end if;
 select * into payment from public.esc_spark_contest_payments where contest_id=p_contest and user_id=p_user and refunded_at is null for update;
 if not found then return;end if;
 if payment.amount>0 then perform public.esc_spark_change(p_user,payment.amount,'contest_entry_refund',payment.id);end if;
 update public.esc_spark_contest_payments set refunded_at=now() where id=payment.id;
 update public.esc_spark_contest_funds set fund=fund-payment.amount where contest_id=p_contest;
end $$;
create function public.esc_spark_contest_payout(p_contest uuid,p_winner uuid) returns void language plpgsql security definer set search_path='' as $$
declare f public.esc_spark_contest_funds%rowtype;
begin
 select * into f from public.esc_spark_contest_funds where contest_id=p_contest for update;
 if not found or f.state<>'open' then raise exception 'contest fund unavailable';end if;
 if not exists(select 1 from public.esc_contest_submissions s where s.contest_id=p_contest and s.author_id=p_winner) then raise exception 'winner not participant';end if;
 if f.fund>0 then perform public.esc_spark_change(p_winner,f.fund,'contest_payout',p_contest);end if;
 update public.esc_spark_contest_funds set fund=0,state='paid',winner=p_winner where contest_id=p_contest;
end $$;
revoke all on function public.esc_spark_contest_reserve(uuid,bigint,bigint),public.esc_spark_contest_take_entry(uuid,uuid),public.esc_spark_contest_return_entry(uuid,uuid),public.esc_spark_contest_payout(uuid,uuid) from public,anon,authenticated;
commit;
