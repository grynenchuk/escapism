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
    values(author_id,'reactions','poetic_discovery:'||u::text||':'||p_post::text,left(coalesce((select nullif(pr.alias,'') from public.esc_public_profiles pr where pr.user_id=u),'Читач Escapism'),70)||' вподобав твій твір у Літературному Тіндері.','notifications')
    on conflict(event_key) do nothing;
  end if;
  return jsonb_build_object('accepted', coalesce(did_insert,false), 'progress', liked_count % 20, 'liked_total', liked_count, 'rewarded', rewarded);
end $$;

commit;
