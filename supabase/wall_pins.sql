begin;
create table if not exists public.esc_wall_pins (
  kind text not null check (kind in ('person','group')),
  wall_id uuid not null,
  post_id uuid not null,
  primary key (kind, wall_id)
);
alter table public.esc_wall_pins enable row level security;
drop policy if exists wall_pins_read on public.esc_wall_pins;
create policy wall_pins_read on public.esc_wall_pins for select to authenticated using ((kind='person' and exists(select 1 from public.esc_public_posts p where p.id=post_id and p.user_id=wall_id)) or (kind='group' and exists(select 1 from public.esc_lit_group_posts p where p.id=post_id and p.community_id=wall_id))); 
grant select on public.esc_wall_pins to authenticated;
create or replace function public.esc_set_wall_pin(p_kind text,p_wall uuid,p_post uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'not signed in'; end if;
 if p_kind='person' then
  if p_wall<>auth.uid() then raise exception 'not wall owner'; end if;
  if p_post is not null and not exists(select 1 from public.esc_public_posts where id=p_post and user_id=auth.uid()) then raise exception 'post unavailable'; end if;
 elsif p_kind='group' then
  if not exists(select 1 from public.esc_literary_communities where id=p_wall and owner_id=auth.uid()) then raise exception 'not community owner'; end if;
  if p_post is not null and not exists(select 1 from public.esc_lit_group_posts where id=p_post and community_id=p_wall) then raise exception 'post unavailable'; end if;
 else raise exception 'invalid kind'; end if;
 if p_post is null then delete from public.esc_wall_pins where kind=p_kind and wall_id=p_wall;
 else insert into public.esc_wall_pins(kind,wall_id,post_id) values(p_kind,p_wall,p_post) on conflict(kind,wall_id) do update set post_id=excluded.post_id; end if;
end $$;
revoke all on function public.esc_set_wall_pin(text,uuid,uuid) from public;
grant execute on function public.esc_set_wall_pin(text,uuid,uuid) to authenticated;
commit;
