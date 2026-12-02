-- Development only: do not enable purchases until all duel results, rankings,
-- achievement totals and the client use these votes and integration tests pass.
begin;
create table if not exists public.esc_duel_paid_votes (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null unique,
 duel_id uuid not null references public.esc_duels(id) on delete restrict,
 voter uuid not null references auth.users(id) on delete restrict,
 choice uuid not null references public.esc_public_profiles(user_id),
 price integer not null check (price in (50,100)),
 created_at timestamptz not null default now()
);
create index if not exists esc_paid_duel_vote_tally on public.esc_duel_paid_votes(duel_id,choice);
create index if not exists esc_paid_duel_vote_user on public.esc_duel_paid_votes(duel_id,voter);
alter table public.esc_duel_paid_votes enable row level security;
revoke all on public.esc_duel_paid_votes from public,anon,authenticated;

-- The user and duel locks serialize simultaneous purchases and interaction
-- with the existing voting/closing functions. A retry returns the same receipt.
create or replace function public.esc_duel_paid_vote(p_duel uuid,p_choice uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); d public.esc_duels%rowtype; old public.esc_duel_paid_votes%rowtype;
 premium boolean; n integer; cap integer; cost integer; balance bigint;
begin
 if u is null or p_duel is null or p_choice is null or p_request is null then raise exception 'invalid request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into old from public.esc_duel_paid_votes where request_id=p_request;
 if found then
  if old.voter<>u or old.duel_id<>p_duel or old.choice<>p_choice then raise exception 'request conflict'; end if;
  return jsonb_build_object('id',old.id,'price',old.price,'balance',public.esc_my_spark_balance());
 end if;
 select * into d from public.esc_duels where id=p_duel for update;
 if not found or d.status<>'active' or d.ends_at is null or d.ends_at<=clock_timestamp()
    or u in(d.challenger,d.opponent) or p_choice not in(d.challenger,d.opponent)
    or not exists(select 1 from public.esc_public_profiles where user_id=u and is_public)
    or not exists(select 1 from public.esc_public_profiles where user_id=d.challenger and is_public)
    or not exists(select 1 from public.esc_public_profiles where user_id=d.opponent and is_public)
 then raise exception 'vote unavailable'; end if;
 premium:=exists(select 1 from public.esc_premium_memberships where user_id=u and active_until>clock_timestamp());
 cap:=case when premium then 5 else 3 end;
 cost:=case when premium then 50 else 100 end;
 select count(*) into n from public.esc_duel_paid_votes where duel_id=p_duel and voter=u;
 if n>=cap then raise exception 'vote limit reached'; end if;
 perform public.esc_my_achievements();
 balance:=public.esc_spark_change(u,-cost,'duel_paid_vote',p_request);
 insert into public.esc_duel_paid_votes(request_id,duel_id,voter,choice,price)
 values(p_request,p_duel,u,p_choice,cost) returning * into old;
 return jsonb_build_object('id',old.id,'price',cost,'balance',balance,'used',n+1,'limit',cap);
end $$;
revoke all on function public.esc_duel_paid_vote(uuid,uuid,uuid) from public,anon,authenticated;
commit;
