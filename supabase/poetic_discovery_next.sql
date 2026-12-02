begin;

create or replace function public.esc_poetic_discovery_next(p_candidates uuid[])
returns uuid language plpgsql security definer set search_path = ''
as $$
declare u uuid := auth.uid(); chosen uuid;
begin
  if u is null then raise exception 'Sign in required'; end if;
  if coalesce(array_length(p_candidates,1),0) > 100 then raise exception 'Too many candidates'; end if;
  select p.id into chosen
  from public.esc_public_posts p
  left join lateral (
    select count(*)::integer as likes from public.esc_poetic_discovery_actions a where a.post_id=p.id and a.liked
  ) score on true
  where p.id = any(p_candidates)
    and p.user_id <> u and coalesce(p.post_type,'general') <> 'personal'
    and nullif(pg_catalog.btrim(p.body),'') is not null
    and not exists(select 1 from public.esc_poetic_discovery_actions seen where seen.user_id=u and seen.post_id=p.id)
  order by -ln(greatest(random(),0.0000001)) / sqrt(1+score.likes),p.created_at desc
  limit 1;
  return chosen;
end $$;

revoke all on function public.esc_poetic_discovery_next(uuid[]) from public,anon;
grant execute on function public.esc_poetic_discovery_next(uuid[]) to authenticated;
commit;
