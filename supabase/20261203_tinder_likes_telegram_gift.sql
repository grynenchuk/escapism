-- Keep Literary Tinder likes visible on the original post and celebrate
-- the first 100 Telegram subscribers with one gift per registered account.
begin;

create or replace function public.esc_poetic_discovery_choose(p_post uuid, p_like boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  u uuid := auth.uid();
  author_id uuid;
  did_insert boolean := false;
  liked_count integer;
  rewarded boolean := false;
begin
  if u is null then raise exception 'Sign in required'; end if;
  if p_post is null or p_like is null then raise exception 'Invalid choice'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text, 920146));
  select user_id into author_id
  from public.esc_public_posts
  where id = p_post
    and coalesce(post_type, 'general') <> 'personal'
    and nullif(pg_catalog.btrim(body), '') is not null;
  if author_id is null or author_id = u then raise exception 'This text is not available'; end if;

  insert into public.esc_poetic_discovery_actions(user_id, post_id, liked)
  values(u, p_post, p_like)
  on conflict do nothing
  returning true into did_insert;

  if did_insert and p_like then
    insert into public.esc_post_likes(post_id, user_id)
    values(p_post, u)
    on conflict do nothing;
  end if;

  select count(*) into liked_count
  from public.esc_poetic_discovery_actions
  where user_id = u and liked;
  if did_insert and p_like and liked_count % 20 = 0 then
    perform public.esc_spark_change(u, 50, 'poetic_discovery_20', p_post);
    rewarded := true;
  end if;
  if did_insert and p_like
    and exists(select 1 from public.esc_premium_memberships m where m.user_id = author_id and m.active_until > now())
    and exists(select 1 from public.esc_push_devices d where d.user_id = author_id) then
    insert into public.esc_push_queue(recipient, category, event_key, body, page)
    values(author_id, 'reactions', 'poetic_discovery:' || u::text || ':' || p_post::text,
      left(coalesce((select nullif(pr.alias, '') from public.esc_public_profiles pr where pr.user_id = u), 'Читач Escapism'), 70)
      || ' вподобав твій твір у Літературному Тіндері.', 'notifications')
    on conflict(event_key) do nothing;
  end if;
  return jsonb_build_object('accepted', coalesce(did_insert, false), 'progress', liked_count % 20,
    'liked_total', liked_count, 'rewarded', rewarded);
end $$;

revoke all on function public.esc_poetic_discovery_choose(uuid, boolean) from public, anon;
grant execute on function public.esc_poetic_discovery_choose(uuid, boolean) to authenticated;

-- Historical likes keep their original time. Skip only immediate push delivery;
-- ordinary like rewards and achievements still run for these old choices.
alter table public.esc_post_likes disable trigger esc_push_like;
insert into public.esc_post_likes(post_id, user_id, created_at)
select a.post_id, a.user_id, a.created_at
from public.esc_poetic_discovery_actions a
where a.liked
on conflict (post_id, user_id) do nothing;
alter table public.esc_post_likes enable trigger esc_push_like;

-- The existing client already displays rows from this notice function.
create or replace function public.esc_community_200_gift_notice()
returns table(notice_id uuid, title text, message text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select l.reference_id,
         '500 іскор від засновника Escapism'::text,
         'Ми перетнули 200 реєстрацій! Дякую, що ти з нами. Від мене тобі подарунок — 500 іскор, уже на твоєму балансі.'::text,
         l.created_at
  from public.esc_spark_ledger l
  where l.user_id = (select auth.uid())
    and l.reason = 'community_200_milestone'
    and l.reference_id = '3ff3f8d8-3d0d-4d81-8f67-88b2bf7ff507'::uuid
    and l.amount = 500
  union all
  select l.reference_id,
         '100 іскор для тебе'::text,
         'Нас уже 100 у Telegram-каналі! Дякуємо, що ти з Escapism. На честь цієї події даруємо тобі 100 іскор — вони вже на твоєму балансі.'::text,
         l.created_at
  from public.esc_spark_ledger l
  where l.user_id = (select auth.uid())
    and l.reason = 'telegram_100_followers_2026_12'
    and l.reference_id = pg_catalog.md5('telegram-100-followers-2026-12-03')::uuid
    and l.amount = 100;
$$;

revoke all on function public.esc_community_200_gift_notice() from public, anon;
grant execute on function public.esc_community_200_gift_notice() to authenticated;

commit;
