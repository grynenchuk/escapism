begin;
create or replace function public.esc_group_post_edit(p_id uuid,p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or char_length(trim(coalesce(p_body,''))) not between 1 and 12000 then raise exception 'invalid post'; end if;
 update public.esc_lit_group_posts set body=trim(p_body) where id=p_id and author_id=auth.uid();
 if not found then raise exception 'post unavailable'; end if;
end$$;
create or replace function public.esc_event_edit(p_id uuid,p_group boolean,p_title text,p_details text,p_location text,p_starts timestamptz,p_category text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_group is null or p_starts is null or char_length(trim(coalesce(p_title,''))) not between 2 and 120 or char_length(coalesce(p_details,''))>3000 or char_length(trim(coalesce(p_location,''))) not between 1 and 250 or p_category not in ('slam','literary','reading','workshop','meeting','other') or p_category is null then raise exception 'invalid event'; end if;
 if p_group then
  update public.esc_lit_group_events e set title=trim(p_title),details=coalesce(p_details,''),location=trim(p_location),starts_at=p_starts,category=p_category where e.id=p_id and exists(select 1 from public.esc_literary_communities g where g.id=e.community_id and g.owner_id=auth.uid());
 else
  update public.esc_public_events e set title=trim(p_title),details=coalesce(p_details,''),location=trim(p_location),starts_at=p_starts,category=p_category where e.id=p_id and e.creator_id=auth.uid();
 end if;
 if not found then raise exception 'event unavailable'; end if;
end$$;
create or replace function public.esc_event_delete(p_id uuid,p_group boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_group is null then raise exception 'event unavailable'; end if;
 if p_group then
  delete from public.esc_lit_group_events e where e.id=p_id and exists(select 1 from public.esc_literary_communities g where g.id=e.community_id and g.owner_id=auth.uid());
 else
  delete from public.esc_public_events e where e.id=p_id and e.creator_id=auth.uid();
 end if;
 if not found then raise exception 'event unavailable'; end if;
end$$;
revoke all on function public.esc_group_post_edit(uuid,text),public.esc_event_edit(uuid,boolean,text,text,text,timestamptz,text),public.esc_event_delete(uuid,boolean) from public,anon;
grant execute on function public.esc_group_post_edit(uuid,text),public.esc_event_edit(uuid,boolean,text,text,text,timestamptz,text),public.esc_event_delete(uuid,boolean) to authenticated;
commit;
