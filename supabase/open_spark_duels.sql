-- Open, joinable duels with matched spark stakes.
-- Existing direct duels remain unchanged (stake defaults to zero).

alter table public.esc_duels
  add column if not exists spark_stake integer not null default 0,
  add column if not exists stake_settled_at timestamptz;

do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.esc_duels'::regclass and conname='esc_duels_spark_stake_check') then
    alter table public.esc_duels add constraint esc_duels_spark_stake_check check (spark_stake between 0 and 200);
  end if;
end $$;

create table if not exists public.esc_open_duel_calls (
  id uuid primary key default gen_random_uuid(),
  creator uuid not null references public.esc_public_profiles(user_id) on delete cascade,
  topic text not null check (char_length(trim(topic)) between 1 and 250),
  creator_text text not null check (char_length(trim(creator_text)) between 1 and 12000),
  spark_stake integer not null default 0 check (spark_stake between 0 and 200),
  status text not null default 'open' check (status in ('open','paired','cancelled','expired')),
  joined_by uuid references public.esc_public_profiles(user_id) on delete set null,
  duel_id uuid references public.esc_duels(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '7 days')
);

create index if not exists esc_open_duel_calls_open_idx
  on public.esc_open_duel_calls(status,expires_at,created_at desc);

alter table public.esc_open_duel_calls enable row level security;
revoke all on public.esc_open_duel_calls from public,anon,authenticated;

create or replace function public.esc_duel_open_create(p_topic text,p_text text,p_stake integer default 0)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); call_id uuid:=gen_random_uuid();
begin
  if u is null or p_topic is null or char_length(trim(p_topic)) not between 1 and 250
     or p_text is null or char_length(trim(p_text)) not between 1 and 12000
     or p_stake is null or p_stake not between 0 and 200 then
    raise exception 'invalid duel';
  end if;
  if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then
    raise exception 'public profile required';
  end if;
  insert into public.esc_open_duel_calls(id,creator,topic,creator_text,spark_stake)
    values(call_id,u,trim(p_topic),trim(p_text),p_stake);
  if p_stake>0 then
    perform public.esc_spark_change(u,-p_stake,'duel_open_stake',call_id);
  end if;
  return call_id;
end $$;

create or replace function public.esc_duel_open_join(p_call uuid,p_text text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c public.esc_open_duel_calls%rowtype; d uuid;
begin
  if u is null or p_call is null or p_text is null or char_length(trim(p_text)) not between 1 and 12000 then
    raise exception 'invalid entry';
  end if;
  select * into c from public.esc_open_duel_calls where id=p_call for update;
  if not found or c.status<>'open' or c.expires_at<=now() or c.creator=u then
    raise exception 'duel unavailable';
  end if;
  if not exists(select 1 from public.esc_public_profiles where user_id=u and is_public)
     or not exists(select 1 from public.esc_public_profiles where user_id=c.creator and is_public) then
    raise exception 'public profiles required';
  end if;
  if c.spark_stake>0 then
    perform public.esc_spark_change(u,-c.spark_stake,'duel_open_stake',c.id);
  end if;
  insert into public.esc_duels(challenger,opponent,topic,challenger_text,opponent_text,status,starts_at,ends_at,spark_stake)
    values(c.creator,u,c.topic,c.creator_text,trim(p_text),'active',now(),now()+interval '24 hours',c.spark_stake)
    returning id into d;
  update public.esc_open_duel_calls set status='paired',joined_by=u,duel_id=d where id=c.id;
  return d;
end $$;

create or replace function public.esc_duel_open_cancel(p_call uuid)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c public.esc_open_duel_calls%rowtype;
begin
  if u is null or p_call is null then raise exception 'sign in required'; end if;
  select * into c from public.esc_open_duel_calls where id=p_call for update;
  if not found or c.creator<>u or c.status<>'open' then raise exception 'duel unavailable'; end if;
  update public.esc_open_duel_calls set status='cancelled' where id=c.id;
  if c.spark_stake>0 then
    perform public.esc_spark_change(u,c.spark_stake,'duel_open_refund',c.id);
  end if;
end $$;

create or replace function public.esc_duel_open_list()
returns table(id uuid,creator uuid,topic text,spark_stake integer,created_at timestamptz,expires_at timestamptz,is_mine boolean)
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c public.esc_open_duel_calls%rowtype;
begin
  if u is null then raise exception 'sign in required'; end if;
  for c in select * from public.esc_open_duel_calls x where x.status='open' and x.expires_at<=now() for update skip locked loop
    update public.esc_open_duel_calls set status='expired' where esc_open_duel_calls.id=c.id;
    if c.spark_stake>0 then perform public.esc_spark_change(c.creator,c.spark_stake,'duel_open_refund',c.id); end if;
  end loop;
  return query select x.id,x.creator,x.topic,x.spark_stake,x.created_at,x.expires_at,(x.creator=u)
    from public.esc_open_duel_calls x
    join public.esc_public_profiles p on p.user_id=x.creator and p.is_public
    where x.status='open' and x.expires_at>now()
    order by x.created_at desc limit 100;
end $$;

create or replace function public.esc_duel_settle_wagers()
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d public.esc_duels%rowtype; a bigint; b bigint;
begin
  if u is null then raise exception 'sign in required'; end if;
  for d in select * from public.esc_duels x
    where x.status='active' and x.ends_at<=now() and x.spark_stake>0 and x.stake_settled_at is null
    for update skip locked loop
    select count(*) filter(where v.choice=d.challenger),count(*) filter(where v.choice=d.opponent)
      into a,b from public.esc_duel_all_votes v where v.duel_id=d.id;
    if a>b then
      perform public.esc_spark_change(d.challenger,d.spark_stake*2,'duel_wager_win',d.id);
    elsif b>a then
      perform public.esc_spark_change(d.opponent,d.spark_stake*2,'duel_wager_win',d.id);
    else
      perform public.esc_spark_change(d.challenger,d.spark_stake,'duel_wager_refund',d.id);
      perform public.esc_spark_change(d.opponent,d.spark_stake,'duel_wager_refund',d.id);
    end if;
    update public.esc_duels set stake_settled_at=now() where id=d.id;
  end loop;
end $$;

create or replace function public.esc_duel_wagers()
returns table(duel_id uuid,spark_stake integer,stake_settled_at timestamptz)
language sql stable security definer set search_path='' as $$
  select d.id,d.spark_stake,d.stake_settled_at from public.esc_duels d
  where auth.uid() is not null and d.spark_stake>0 and (
    auth.uid() in(d.challenger,d.opponent) or
    (d.status='active' and exists(select 1 from public.esc_public_profiles p where p.user_id=d.challenger and p.is_public)
      and exists(select 1 from public.esc_public_profiles p where p.user_id=d.opponent and p.is_public))
  )
$$;

revoke all on function public.esc_duel_open_create(text,text,integer) from public,anon;
revoke all on function public.esc_duel_open_join(uuid,text) from public,anon;
revoke all on function public.esc_duel_open_cancel(uuid) from public,anon;
revoke all on function public.esc_duel_open_list() from public,anon;
revoke all on function public.esc_duel_settle_wagers() from public,anon;
revoke all on function public.esc_duel_wagers() from public,anon;
grant execute on function public.esc_duel_open_create(text,text,integer) to authenticated;
grant execute on function public.esc_duel_open_join(uuid,text) to authenticated;
grant execute on function public.esc_duel_open_cancel(uuid) to authenticated;
grant execute on function public.esc_duel_open_list() to authenticated;
grant execute on function public.esc_duel_settle_wagers() to authenticated;
grant execute on function public.esc_duel_wagers() to authenticated;
