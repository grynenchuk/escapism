begin;
create table if not exists public.esc_share_links (
 kind text not null check(kind in ('author','community')),
 target_id uuid not null,
 slug text not null check(slug ~ '^[a-z0-9][a-z0-9_-]{2,39}$' and slug !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 primary key(kind,target_id), unique(kind,slug)
);
alter table public.esc_share_links enable row level security;
revoke all on public.esc_share_links from public, anon, authenticated;
create or replace function public.esc_set_share_slug(p_kind text,p_id uuid,p_slug text) returns void
language plpgsql security definer set search_path='' as $$
declare v_slug text:=lower(trim(coalesce(p_slug,'')));
begin
 if auth.uid() is null then raise exception 'sign in required'; end if;
 if p_kind='author' then
  if p_id<>auth.uid() or not exists(select 1 from public.esc_public_profiles p where p.user_id=p_id and p.is_public) then raise exception 'profile unavailable'; end if;
 elsif p_kind='community' then
  if not exists(select 1 from public.esc_literary_communities c where c.id=p_id and c.owner_id=auth.uid()) then raise exception 'community unavailable'; end if;
 else raise exception 'invalid kind'; end if;
 if v_slug='' then delete from public.esc_share_links where kind=p_kind and target_id=p_id; return; end if;
 if v_slug !~ '^[a-z0-9][a-z0-9_-]{2,39}$' or v_slug ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid address'; end if;
 insert into public.esc_share_links(kind,target_id,slug) values(p_kind,p_id,v_slug) on conflict(kind,target_id) do update set slug=excluded.slug;
end $$;
create or replace function public.esc_resolve_share(p_kind text,p_value text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_id uuid; v_result jsonb;
begin
 if p_kind not in ('author','community') or length(coalesce(p_value,''))>80 then return null; end if;
 if p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_id:=p_value::uuid;
 else select target_id into v_id from public.esc_share_links where kind=p_kind and slug=lower(p_value); end if;
 if v_id is null then return null; end if;
 if p_kind='author' then
  select jsonb_build_object('id',p.user_id,'name',p.name,'alias',p.alias,'city',p.city,'story',p.story,'direction',p.direction,'social',p.social,'photo',p.photo,'slug',(select l.slug from public.esc_share_links l where l.kind='author' and l.target_id=p.user_id)) into v_result from public.esc_public_profiles p where p.user_id=v_id and p.is_public;
 else
  select jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'city',c.city,'kind',c.kind,'photo',c.photo,'community_type',c.community_type,'social_url',c.social_url,'slug',(select l.slug from public.esc_share_links l where l.kind='community' and l.target_id=c.id)) into v_result from public.esc_literary_communities c join public.esc_public_profiles p on p.user_id=c.owner_id and p.is_public where c.id=v_id;
 end if;
 return v_result;
end $$;
revoke all on function public.esc_set_share_slug(text,uuid,text) from public,anon;
revoke all on function public.esc_resolve_share(text,text) from public;
grant execute on function public.esc_set_share_slug(text,uuid,text) to authenticated;
grant execute on function public.esc_resolve_share(text,text) to anon,authenticated;
commit;
