-- Foundation for spendable sparks. No client can directly write transactions.
begin;
create table if not exists public.esc_spark_ledger (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 amount bigint not null check (amount <> 0),
 reason text not null check (char_length(reason) between 1 and 100),
 reference_id uuid not null,
 created_at timestamptz not null default now(),
 unique (user_id, reason, reference_id)
);
create index if not exists esc_spark_ledger_user_idx on public.esc_spark_ledger(user_id,created_at desc);
alter table public.esc_spark_ledger enable row level security;
revoke all on public.esc_spark_ledger from public, anon, authenticated;
revoke all on sequence public.esc_spark_ledger_id_seq from public, anon, authenticated;
-- Lock the owner before looking at their balance so two simultaneous purchases cannot overspend.
-- This helper is deliberately not executable by clients; trusted transaction functions call it.
create or replace function public.esc_spark_change(p_user uuid,p_amount bigint,p_reason text,p_ref uuid)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_balance bigint; v_previous bigint;
begin
 if p_user is null or p_ref is null or p_amount is null or p_amount=0 or p_reason is null or char_length(p_reason) not between 1 and 100 then raise exception 'invalid spark transaction'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,779004));
 select amount into v_previous from public.esc_spark_ledger where user_id=p_user and reason=p_reason and reference_id=p_ref;
 if found then
  if v_previous<>p_amount then raise exception 'transaction conflict'; end if;
 else
  select coalesce((select sum(reward) from public.esc_achievement_awards where user_id=p_user),0)+coalesce((select sum(amount) from public.esc_spark_ledger where user_id=p_user),0) into v_balance;
  if v_balance+p_amount<0 then raise exception 'insufficient sparks'; end if;
  insert into public.esc_spark_ledger(user_id,amount,reason,reference_id) values(p_user,p_amount,p_reason,p_ref);
 end if;
 select coalesce((select sum(reward) from public.esc_achievement_awards where user_id=p_user),0)+coalesce((select sum(amount) from public.esc_spark_ledger where user_id=p_user),0) into v_balance;
 return v_balance;
end $$;
revoke all on function public.esc_spark_change(uuid,bigint,text,uuid) from public,anon,authenticated;
-- Includes newly earned awards before reporting spendable balance.
create or replace function public.esc_my_spark_balance() returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result bigint;
begin
 if u is null then raise exception 'sign in required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 perform public.esc_my_achievements();
 select coalesce((select sum(reward) from public.esc_achievement_awards where user_id=u),0)+coalesce((select sum(amount) from public.esc_spark_ledger where user_id=u),0) into result;
 return result;
end $$;
revoke all on function public.esc_my_spark_balance() from public,anon;
grant execute on function public.esc_my_spark_balance() to authenticated;
commit;
