-- A promotion credit is bought independently of the post.
begin;
create table if not exists public.esc_promotion_credits (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 purchase_request uuid not null unique,
 use_request uuid unique,
 post_id uuid references public.esc_public_posts(id) on delete set null,
 purchased_at timestamptz not null default now(),
 queued_at timestamptz,
 served_at timestamptz,
 check ((use_request is null and queued_at is null) or (use_request is not null and queued_at is not null))
);
create index if not exists esc_promotion_credits_user on public.esc_promotion_credits(user_id,purchased_at);
create index if not exists esc_promotion_credits_queue on public.esc_promotion_credits(queued_at) where queued_at is not null and served_at is null;
alter table public.esc_promotion_credits enable row level security;
revoke all on public.esc_promotion_credits from public,anon,authenticated;

create or replace function public.esc_promotion_credit_buy(p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); old public.esc_promotion_credits%rowtype; balance bigint;
begin
 if u is null or p_request is null then raise exception 'invalid request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into old from public.esc_promotion_credits where purchase_request=p_request;
 if found then
  if old.user_id<>u then raise exception 'request conflict'; end if;
  return jsonb_build_object('id',old.id,'balance',public.esc_my_spark_balance());
 end if;
 perform public.esc_my_achievements();
 balance:=public.esc_spark_change(u,-200,'promotion_credit',p_request);
 insert into public.esc_promotion_credits(user_id,purchase_request) values(u,p_request) returning * into old;
 return jsonb_build_object('id',old.id,'balance',balance);
end $$;

create or replace function public.esc_promotion_credit_use(p_post uuid,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); credit public.esc_promotion_credits%rowtype;
begin
 if u is null or p_post is null or p_request is null then raise exception 'invalid request'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into credit from public.esc_promotion_credits where use_request=p_request;
 if found then
  if credit.user_id<>u or credit.post_id is distinct from p_post then raise exception 'request conflict'; end if;
  return jsonb_build_object('id',credit.id,'queued_at',credit.queued_at);
 end if;
 if not exists(select 1 from public.esc_public_posts p join public.esc_public_profiles a on a.user_id=p.user_id where p.id=p_post and p.user_id=u and a.is_public) then raise exception 'post unavailable'; end if;
 if exists(select 1 from public.esc_promotion_credits where post_id=p_post and queued_at is not null and served_at is null) then raise exception 'already queued'; end if;
 select * into credit from public.esc_promotion_credits where user_id=u and use_request is null order by purchased_at,id for update limit 1;
 if not found then raise exception 'no promotion credits'; end if;
 update public.esc_promotion_credits set post_id=p_post,use_request=p_request,queued_at=clock_timestamp() where id=credit.id returning * into credit;
 return jsonb_build_object('id',credit.id,'queued_at',credit.queued_at);
end $$;
revoke all on function public.esc_promotion_credit_buy(uuid),public.esc_promotion_credit_use(uuid,uuid) from public,anon,authenticated;
commit;

-- The scheduler advances lazily when a reader opens the feed. One promotion is
-- visible at a time for 24 hours, preserving the rest of the organic feed.
begin;
create or replace function public.esc_promotion_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); available integer;
begin
 if u is null then raise exception 'sign in required'; end if;
 select count(*) into available from public.esc_promotion_credits where user_id=u and use_request is null;
 return jsonb_build_object('available',available,'balance',public.esc_my_spark_balance());
end $$;
create or replace function public.esc_promotion_current() returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if auth.uid() is null then return null; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('esc-promotion-scheduler',779004));
 -- A deleted or hidden post returns its credit to its owner before display.
 update public.esc_promotion_credits c set post_id=null,use_request=null,queued_at=null
 where c.queued_at is not null and c.served_at is null and not exists
 (select 1 from public.esc_public_posts p join public.esc_public_profiles a on a.user_id=p.user_id where p.id=c.post_id and a.is_public);
 select c.post_id into result from public.esc_promotion_credits c
 join public.esc_public_posts p on p.id=c.post_id join public.esc_public_profiles a on a.user_id=p.user_id and a.is_public
 where c.served_at>clock_timestamp()-interval '24 hours' order by c.served_at desc limit 1;
 if result is null then
  update public.esc_promotion_credits set served_at=clock_timestamp() where id=(select c.id from public.esc_promotion_credits c join public.esc_public_posts p on p.id=c.post_id join public.esc_public_profiles a on a.user_id=p.user_id and a.is_public where c.queued_at is not null and c.served_at is null order by c.queued_at,c.id limit 1 for update of c skip locked) returning post_id into result;
 end if;
 return result;
end $$;
revoke all on function public.esc_promotion_state(),public.esc_promotion_current() from public,anon,authenticated;
grant execute on function public.esc_promotion_state(),public.esc_promotion_current(),public.esc_promotion_credit_buy(uuid),public.esc_promotion_credit_use(uuid,uuid) to authenticated;
commit;
