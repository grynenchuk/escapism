-- Development only. Do not grant these functions until tally, rankings,
-- achievements and the client consume paid votes and are integration-tested.
begin;
create table if not exists public.esc_duel_vote_credits (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 purchase_request uuid not null unique,
 price integer not null check(price in (50,100)),
 purchased_at timestamptz not null default now(),
 use_request uuid unique,
 duel_id uuid references public.esc_duels(id) on delete restrict,
 choice uuid references public.esc_public_profiles(user_id),
 used_at timestamptz,
 check ((use_request is null and duel_id is null and choice is null and used_at is null)
     or (use_request is not null and duel_id is not null and choice is not null and used_at is not null))
);
create index if not exists esc_vote_credit_owner on public.esc_duel_vote_credits(user_id,purchased_at);
create index if not exists esc_vote_credit_tally on public.esc_duel_vote_credits(duel_id,choice) where used_at is not null;
alter table public.esc_duel_vote_credits enable row level security;
revoke all on public.esc_duel_vote_credits from public,anon,authenticated;

create or replace function public.esc_duel_vote_credit_buy(p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); credit public.esc_duel_vote_credits%rowtype; cost integer; balance bigint;
begin
 if u is null or p_request is null then raise exception 'invalid request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into credit from public.esc_duel_vote_credits where purchase_request=p_request;
 if found then
  if credit.user_id<>u then raise exception 'request conflict'; end if;
  return jsonb_build_object('id',credit.id,'price',credit.price,'balance',public.esc_my_spark_balance());
 end if;
 cost:=case when exists(select 1 from public.esc_premium_memberships where user_id=u and active_until>clock_timestamp()) then 50 else 100 end;
 perform public.esc_my_achievements();
 balance:=public.esc_spark_change(u,-cost,'duel_vote_credit',p_request);
 insert into public.esc_duel_vote_credits(user_id,purchase_request,price) values(u,p_request,cost) returning * into credit;
 return jsonb_build_object('id',credit.id,'price',cost,'balance',balance);
end $$;

create or replace function public.esc_duel_vote_credit_use(p_duel uuid,p_choice uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d public.esc_duels%rowtype; credit public.esc_duel_vote_credits%rowtype; cap integer; used integer;
begin
 if u is null or p_duel is null or p_choice is null or p_request is null then raise exception 'invalid request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into credit from public.esc_duel_vote_credits where use_request=p_request;
 if found then
  if credit.user_id<>u or credit.duel_id<>p_duel or credit.choice<>p_choice then raise exception 'request conflict'; end if;
  return jsonb_build_object('id',credit.id,'used_at',credit.used_at);
 end if;
 select * into d from public.esc_duels where id=p_duel for update;
 if not found or d.status<>'active' or d.ends_at is null or d.ends_at<=clock_timestamp()
    or u in(d.challenger,d.opponent) or p_choice not in(d.challenger,d.opponent)
    or not exists(select 1 from public.esc_public_profiles where user_id=u and is_public)
    or not exists(select 1 from public.esc_public_profiles where user_id=d.challenger and is_public)
    or not exists(select 1 from public.esc_public_profiles where user_id=d.opponent and is_public)
 then raise exception 'vote unavailable'; end if;
 cap:=case when exists(select 1 from public.esc_premium_memberships where user_id=u and active_until>clock_timestamp()) then 5 else 3 end;
 select count(*) into used from public.esc_duel_vote_credits where user_id=u and duel_id=p_duel;
 if used>=cap then raise exception 'vote limit reached'; end if;
 select * into credit from public.esc_duel_vote_credits where user_id=u and use_request is null order by purchased_at,id for update limit 1;
 if not found then raise exception 'no vote credits'; end if;
 update public.esc_duel_vote_credits set use_request=p_request,duel_id=p_duel,choice=p_choice,used_at=clock_timestamp() where id=credit.id returning * into credit;
 return jsonb_build_object('id',credit.id,'used_at',credit.used_at,'used',used+1,'limit',cap);
end $$;
revoke all on function public.esc_duel_vote_credit_buy(uuid),public.esc_duel_vote_credit_use(uuid,uuid) from public,anon,authenticated;
commit;
