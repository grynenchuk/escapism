-- Referral rewards and peer-to-peer spark gifts.
-- All balances continue to use esc_spark_ledger / esc_spark_change.
begin;

create table if not exists public.esc_referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique check (code ~ '^[A-F0-9]{10}$'),
  created_at timestamptz not null default now()
);
alter table public.esc_referral_codes enable row level security;
revoke all on public.esc_referral_codes from public, anon, authenticated;

create table if not exists public.esc_referral_claims (
  id uuid primary key default gen_random_uuid(),
  invited_user uuid not null unique references auth.users(id) on delete cascade,
  inviter_user uuid not null references auth.users(id) on delete cascade,
  referral_code text not null,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  check (invited_user <> inviter_user)
);
create index if not exists esc_referral_claims_inviter_idx on public.esc_referral_claims(inviter_user, rewarded_at);
alter table public.esc_referral_claims enable row level security;
revoke all on public.esc_referral_claims from public, anon, authenticated;

create table if not exists public.esc_spark_gifts (
  request_id uuid primary key,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create index if not exists esc_spark_gifts_monthly_idx on public.esc_spark_gifts(sender_id, recipient_id, created_at desc);
alter table public.esc_spark_gifts enable row level security;
revoke all on public.esc_spark_gifts from public, anon, authenticated;

create or replace function public.esc_referral_my_code()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); code_value text; invite_count bigint;
begin
  if u is null then raise exception 'sign in required'; end if;
  select code into code_value from public.esc_referral_codes where user_id=u;
  if code_value is null then
    for attempt in 1..8 loop
      code_value:=upper(substr(replace(pg_catalog.gen_random_uuid()::text,'-',''),1,10));
      begin
        insert into public.esc_referral_codes(user_id,code) values(u,code_value)
        on conflict(user_id) do nothing;
      exception when unique_violation then
        code_value:=null;
      end;
      if code_value is null then
        select code into code_value from public.esc_referral_codes where user_id=u;
        if code_value is not null then exit; end if;
        continue;
      end if;
      if exists(select 1 from public.esc_referral_codes where user_id=u and code=code_value) then exit; end if;
      select code into code_value from public.esc_referral_codes where user_id=u;
      if code_value is not null then exit; end if;
    end loop;
  end if;
  select count(*) into invite_count from public.esc_referral_claims where inviter_user=u and rewarded_at is not null;
  return jsonb_build_object('code',code_value,'rewarded_invites',invite_count);
end $$;

create or replace function public.esc_referral_claim(p_code text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); inviter uuid; existing public.esc_referral_claims%rowtype;
begin
  if u is null then raise exception 'sign in required'; end if;
  if p_code is null or char_length(trim(p_code)) not between 6 and 20 then raise exception 'invalid referral code'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779006));
  select * into existing from public.esc_referral_claims where invited_user=u;
  if found then
    if existing.referral_code=upper(trim(p_code)) then return jsonb_build_object('status',case when existing.rewarded_at is null then 'pending' else 'rewarded' end); end if;
    raise exception 'referral already applied';
  end if;
  if exists(select 1 from public.esc_public_profiles where user_id=u and is_public) then raise exception 'profile already public'; end if;
  select user_id into inviter from public.esc_referral_codes where code=upper(trim(p_code));
  if inviter is null or inviter=u then raise exception 'invalid referral code'; end if;
  insert into public.esc_referral_claims(invited_user,inviter_user,referral_code) values(u,inviter,upper(trim(p_code)));
  return jsonb_build_object('status','pending');
end $$;

create or replace function public.esc_referral_reward_on_publish()
returns trigger language plpgsql security definer set search_path=''
as $$
declare claim_row public.esc_referral_claims%rowtype; lock_id uuid;
begin
  if new.is_public and (tg_op='INSERT' or not old.is_public) then
    select * into claim_row from public.esc_referral_claims where invited_user=new.user_id and rewarded_at is null for update;
    if found then
      for lock_id in select x from (values(claim_row.inviter_user),(claim_row.invited_user)) as ids(x) order by x loop
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(lock_id::text,779004));
      end loop;
      update public.esc_referral_claims set rewarded_at=pg_catalog.clock_timestamp() where id=claim_row.id and rewarded_at is null;
      if found then
        perform public.esc_spark_change(claim_row.inviter_user,500,'referral_bonus',claim_row.id);
        perform public.esc_spark_change(claim_row.invited_user,500,'referral_bonus',claim_row.id);
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists esc_referral_reward_after_profile_publish on public.esc_public_profiles;
create trigger esc_referral_reward_after_profile_publish
after insert or update of is_public on public.esc_public_profiles
for each row execute function public.esc_referral_reward_on_publish();

create or replace function public.esc_spark_gift_state(p_recipient uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); premium boolean; spent bigint; month_start timestamptz;
begin
  if u is null then raise exception 'sign in required'; end if;
  if p_recipient is null or p_recipient=u or not exists(select 1 from public.esc_public_profiles where user_id=p_recipient and is_public) then raise exception 'recipient unavailable'; end if;
  month_start:=date_trunc('month',now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv';
  select exists(select 1 from public.esc_premium_memberships where user_id=u and active_until>pg_catalog.clock_timestamp()) into premium;
  select coalesce(sum(amount),0) into spent from public.esc_spark_gifts where sender_id=u and recipient_id=p_recipient and created_at>=month_start;
  return jsonb_build_object('balance',public.esc_my_spark_balance(),'premium',premium,'gifted_this_month',spent,'monthly_limit',case when premium then null else 500 end,'remaining',case when premium then null else greatest(0,500-spent) end);
end $$;

create or replace function public.esc_spark_gift(p_recipient uuid,p_amount bigint,p_request uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); old_gift public.esc_spark_gifts%rowtype; premium boolean; spent bigint; month_start timestamptz; lock_id uuid; sender_balance bigint; recipient_balance bigint;
begin
  if u is null then raise exception 'sign in required'; end if;
  if p_recipient is null or p_request is null or p_amount is null or p_amount<=0 or p_recipient=u then raise exception 'invalid gift'; end if;
  perform 1 from public.esc_public_profiles where user_id=p_recipient and is_public for share;
  if not found then raise exception 'recipient unavailable'; end if;
  -- Acquire the same account locks in stable order before touching either balance.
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

revoke all on function public.esc_referral_my_code(),public.esc_referral_claim(text),public.esc_spark_gift_state(uuid),public.esc_spark_gift(uuid,bigint,uuid) from public,anon;
revoke all on function public.esc_referral_reward_on_publish() from public,anon,authenticated;
grant execute on function public.esc_referral_my_code(),public.esc_referral_claim(text),public.esc_spark_gift_state(uuid),public.esc_spark_gift(uuid,bigint,uuid) to authenticated;
commit;
