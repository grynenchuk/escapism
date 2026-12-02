begin;

alter table public.esc_premium_profile_appearance
 add column background_path text;

alter table public.esc_premium_profile_appearance
 drop constraint esc_premium_profile_appearance_check,
 drop constraint esc_premium_profile_appearance_check1,
 drop constraint esc_premium_profile_appearance_texture_check,
 add constraint esc_premium_profile_appearance_cover_path_check
  check (cover_path is null or cover_path ~ ('^'||user_id::text||'/[0-9a-f-]{36}\.jpg$')),
 add constraint esc_premium_profile_appearance_background_path_check
  check (background_path is null or background_path ~ ('^'||user_id::text||'/[0-9a-f-]{36}\.jpg$')),
 add constraint esc_premium_profile_appearance_cover_path_required_check
  check ((cover='custom')=(cover_path is not null)),
 add constraint esc_premium_profile_appearance_background_path_required_check
  check ((texture='custom')=(background_path is not null)),
 add constraint esc_premium_profile_appearance_texture_check
  check (texture in ('plain','paper','lines','stars','custom'));

create function public.esc_profile_appearance_save_v2(
 p_palette text,p_cover text,p_frame text,p_texture text,p_cover_path text,p_background_path text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 previous_cover text;
 previous_background text;
begin
 if u is null then raise exception 'Premium required' using errcode='42501'; end if;
 perform 1 from public.esc_premium_memberships where user_id=u and active_until>now() for update;
 if not found then raise exception 'Premium required' using errcode='42501'; end if;

 if p_cover_path is not null and (p_cover_path !~ ('^'||u::text||'/[0-9a-f-]{36}\.jpg$') or not exists(
  select 1 from storage.objects where bucket_id='esc-profile-covers' and name=p_cover_path))
 then raise exception 'Invalid cover'; end if;
 if p_background_path is not null and (p_background_path !~ ('^'||u::text||'/[0-9a-f-]{36}\.jpg$') or not exists(
  select 1 from storage.objects where bucket_id='esc-profile-covers' and name=p_background_path))
 then raise exception 'Invalid profile background'; end if;

 select cover_path,background_path into previous_cover,previous_background
 from public.esc_premium_profile_appearance where user_id=u;

 if (p_palette,p_cover,p_frame,p_texture)=('wine','none','none','plain')
   and p_cover_path is null and p_background_path is null then
  delete from public.esc_premium_profile_appearance where user_id=u;
 else
  insert into public.esc_premium_profile_appearance(user_id,palette,cover,frame,texture,cover_path,background_path)
  values(u,p_palette,p_cover,p_frame,p_texture,p_cover_path,p_background_path)
  on conflict(user_id) do update set palette=excluded.palette,cover=excluded.cover,frame=excluded.frame,
   texture=excluded.texture,cover_path=excluded.cover_path,background_path=excluded.background_path;
 end if;

 return jsonb_build_object(
  'cover_path',case when previous_cover is distinct from p_cover_path then previous_cover else null end,
  'background_path',case when previous_background is distinct from p_background_path then previous_background else null end
 );
end $$;

create or replace function public.esc_profile_cover_access(p_name text,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and case p_action
 when 'upload' then p_name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\.jpg$')
  and exists(select 1 from public.esc_premium_memberships where user_id=auth.uid() and active_until>now())
 when 'delete' then p_name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\.jpg$')
  and not exists(select 1 from public.esc_premium_profile_appearance a where a.user_id=auth.uid()
   and (a.cover_path=p_name or a.background_path=p_name))
 when 'read' then p_name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\.jpg$') or exists(
  select 1 from public.esc_premium_profile_appearance a
  join public.esc_premium_memberships m using(user_id)
  join public.esc_public_profiles p using(user_id)
  where (a.cover_path=p_name or a.background_path=p_name) and p.is_public and m.active_until>now())
 else false end
$$;

revoke all on function public.esc_profile_appearance_save_v2(text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.esc_profile_appearance_save_v2(text,text,text,text,text,text) to authenticated;
grant execute on function public.esc_profile_cover_access(text,text) to authenticated;

commit;
