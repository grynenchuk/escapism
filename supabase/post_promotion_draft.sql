-- DRAFT: do not deploy until queue, refunds, and feed UI are integration-tested.
-- Paid promotion must never crowd out organic posts; only one promotion can be active.
begin;
create table public.esc_post_promotion_queue (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 post_id uuid references public.esc_public_posts(id) on delete set null,
 request_id uuid not null unique,
 created_at timestamptz not null default now(),
 started_at timestamptz,
 ends_at timestamptz,
 refunded_at timestamptz,
 check ((started_at is null and ends_at is null) or (started_at is not null and ends_at>started_at))
);
alter table public.esc_post_promotion_queue enable row level security;
revoke all on public.esc_post_promotion_queue from public,anon,authenticated;
create unique index esc_one_queued_promotion_per_post on public.esc_post_promotion_queue(post_id) where started_at is null and refunded_at is null and post_id is not null;
-- The request UUID is supplied by the browser and kept across retries to prevent duplicate charges.
create function public.esc_post_promotion_buy(p_post uuid,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); old public.esc_post_promotion_queue%rowtype; q uuid; b bigint;
begin
 if u is null or p_post is null or p_request is null then raise exception 'invalid request';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,779004));
 select * into old from public.esc_post_promotion_queue where request_id=p_request;
 if found then
  if old.user_id<>u or old.post_id is distinct from p_post then raise exception 'invalid request';end if;
  return jsonb_build_object('id',old.id,'balance',public.esc_my_spark_balance());
 end if;
 if not exists(select 1 from public.esc_public_posts p join public.esc_public_profiles a on a.user_id=p.user_id where p.id=p_post and p.user_id=u and a.is_public) then raise exception 'post unavailable';end if;
 if exists(select 1 from public.esc_post_promotion_queue where post_id=p_post and refunded_at is null and (started_at is null or ends_at>now())) then raise exception 'already queued';end if;
 perform public.esc_my_achievements();
 b:=public.esc_spark_change(u,-200,'post_promotion',p_request);
 insert into public.esc_post_promotion_queue(user_id,post_id,request_id) values(u,p_post,p_request) returning id into q;
 return jsonb_build_object('id',q,'balance',b);
end $$;
revoke all on function public.esc_post_promotion_buy(uuid,uuid) from public,anon,authenticated;
-- Intentionally not granted: consumer ordering, cancellation/refunds, hidden profiles, and
-- end-to-end tests must be completed before paid promotion can be enabled.
commit;
