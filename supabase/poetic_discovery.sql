begin;

create table if not exists public.esc_poetic_discovery_actions (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.esc_public_posts(id) on delete cascade,
  liked boolean not null,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists esc_poetic_discovery_actions_post on public.esc_poetic_discovery_actions(post_id);
alter table public.esc_poetic_discovery_actions enable row level security;
revoke all on public.esc_poetic_discovery_actions from anon, authenticated;

create or replace function public.esc_poetic_discovery_state()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare u uuid := auth.uid(); liked_count integer;
begin
  if u is null then raise exception 'Sign in required'; end if;
  select count(*) into liked_count from public.esc_poetic_discovery_actions where user_id=u and liked;
  return jsonb_build_object('seen', coalesce((select jsonb_agg(post_id) from public.esc_poetic_discovery_actions where user_id=u),'[]'::jsonb), 'progress', liked_count % 20, 'liked_total', liked_count);
end $$;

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
  if did_insert and p_like then
    insert into public.esc_post_likes(post_id,user_id) values(p_post,u) on conflict do nothing;
  end if;
  select count(*) into liked_count from public.esc_poetic_discovery_actions where user_id=u and liked;
  if did_insert and p_like and liked_count % 20 = 0 then
    perform public.esc_spark_change(u,50,'poetic_discovery_20',p_post);
    rewarded := true;
  end if;
  return jsonb_build_object('accepted', did_insert, 'progress', liked_count % 20, 'liked_total', liked_count, 'rewarded', rewarded);
end $$;

revoke all on function public.esc_poetic_discovery_state(), public.esc_poetic_discovery_choose(uuid,boolean) from public,anon;
grant execute on function public.esc_poetic_discovery_state(), public.esc_poetic_discovery_choose(uuid,boolean) to authenticated;
commit;
