begin;

create or replace function public.esc_poetic_discovery_choose(p_post uuid, p_like boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare u uuid := auth.uid(); author_id uuid; did_insert boolean := false; liked_count integer; rewarded boolean := false;
begin
  if u is null then raise exception 'Sign in required'; end if;
  if p_post is null or p_like is null then raise exception 'Invalid choice'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text, 920146));
  select user_id into author_id from public.esc_public_posts where id=p_post and coalesce(post_type,'general') <> 'personal' and nullif(pg_catalog.btrim(body),'') is not null;
  if author_id is null or author_id=u then raise exception 'This text is not available'; end if;
  insert into public.esc_poetic_discovery_actions(user_id,post_id,liked) values(u,p_post,p_like) on conflict do nothing returning true into did_insert;
  select count(*) into liked_count from public.esc_poetic_discovery_actions where user_id=u and liked;
  if did_insert and p_like and liked_count % 20 = 0 then
    perform public.esc_spark_change(u,50,'poetic_discovery_20',p_post);
    rewarded := true;
  end if;
  if did_insert and p_like and exists(select 1 from public.esc_premium_memberships m where m.user_id=author_id and m.active_until>now())
    and exists(select 1 from public.esc_push_devices d where d.user_id=author_id) then
    insert into public.esc_push_queue(recipient,category,event_key,body,page)
    values(author_id,'reactions','poetic_discovery:'||u::text||':'||p_post::text,'Твій твір вподобали в Літературному Тіндері.','notifications')
    on conflict(event_key) do nothing;
  end if;
  return jsonb_build_object('accepted', coalesce(did_insert,false), 'progress', liked_count % 20, 'liked_total', liked_count, 'rewarded', rewarded);
end $$;

create or replace function public.esc_poetic_discovery_author_stats()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare u uuid := auth.uid(); result jsonb;
begin
  if u is null then raise exception 'Sign in required'; end if;
  if not exists(select 1 from public.esc_premium_memberships m where m.user_id=u and m.active_until>now()) then
    raise exception 'Premium required';
  end if;
  select jsonb_build_object(
    'shown', count(*),
    'liked', count(*) filter(where a.liked),
    'skipped', count(*) filter(where not a.liked),
    'posts', coalesce((select jsonb_agg(jsonb_build_object('post_id',x.post_id,'excerpt',x.excerpt,'shown',x.shown,'liked',x.liked,'skipped',x.skipped) order by x.liked desc,x.shown desc) from (
      select a2.post_id,left(p2.body,95) excerpt,count(*) shown,count(*) filter(where a2.liked) liked,count(*) filter(where not a2.liked) skipped
      from public.esc_poetic_discovery_actions a2 join public.esc_public_posts p2 on p2.id=a2.post_id where p2.user_id=u group by a2.post_id,p2.body
    ) x),'[]'::jsonb)
  ) into result
  from public.esc_poetic_discovery_actions a join public.esc_public_posts p on p.id=a.post_id where p.user_id=u;
  return result;
end $$;

create or replace function public.esc_poetic_discovery_notices()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare u uuid := auth.uid(); result jsonb;
begin
  if u is null then raise exception 'Sign in required'; end if;
  if not exists(select 1 from public.esc_premium_memberships m where m.user_id=u and m.active_until>now()) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('kind','poetic_like','post_id',x.post_id,'user_id',x.user_id,'created_at',x.created_at,'post',jsonb_build_object('body',x.body),'esc_public_profiles',jsonb_build_object('alias',x.alias,'photo',x.photo)) order by x.created_at desc),'[]'::jsonb)
  into result from (
    select a.post_id,a.user_id,a.created_at,p.body,pr.alias,pr.photo
    from public.esc_poetic_discovery_actions a
    join public.esc_public_posts p on p.id=a.post_id
    left join public.esc_public_profiles pr on pr.user_id=a.user_id
    where p.user_id=u and a.liked order by a.created_at desc limit 100
  ) x;
  return result;
end $$;

revoke all on function public.esc_poetic_discovery_author_stats(),public.esc_poetic_discovery_notices() from public,anon;
grant execute on function public.esc_poetic_discovery_author_stats(),public.esc_poetic_discovery_notices() to authenticated;
commit;
