begin;
create table public.esc_premium_profile_appearance(
 user_id uuid primary key references auth.users(id) on delete cascade,
 palette text not null check(palette in ('wine','forest','ink','plum')),
 cover text not null check(cover in ('none','paper','dusk','forest','custom')),
 frame text not null check(frame in ('none','manuscript','stardust','binding','quill')),
 texture text not null check(texture in ('plain','paper','lines','stars')),
 cover_path text,
 check ((cover='custom')=(cover_path is not null)),
 check (cover_path is null or cover_path ~ ('^'||user_id::text||'/[0-9a-f-]{36}\.jpg$'))
);
alter table public.esc_premium_profile_appearance enable row level security;
revoke all on public.esc_premium_profile_appearance from public,anon,authenticated;

create function public.esc_profile_appearance(p_user uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('active',coalesce(m.active_until>now(),false),'expiresAt',
  case when m.active_until>now() then m.active_until end,'appearance',
  case when auth.uid()=p_user or m.active_until>now() then to_jsonb(a)-'user_id' end)
 from (select p_user as user_id) u
 left join public.esc_premium_memberships m using(user_id)
 left join public.esc_premium_profile_appearance a using(user_id)
 where auth.uid() is not null and (auth.uid()=p_user or exists(
  select 1 from public.esc_public_profiles p where p.user_id=p_user and p.is_public))
$$;

create function public.esc_profile_appearance_save(p_palette text,p_cover text,p_frame text,p_texture text,p_path text)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); previous text;
begin
 if u is null then raise exception 'Premium required' using errcode='42501'; end if;
 perform 1 from public.esc_premium_memberships where user_id=u and active_until>now() for update;
 if not found then raise exception 'Premium required' using errcode='42501'; end if;
 if p_path is not null and (p_path !~ ('^'||u::text||'/[0-9a-f-]{36}\.jpg$') or not exists(
  select 1 from storage.objects where bucket_id='esc-profile-covers' and name=p_path))
 then raise exception 'Invalid cover'; end if;
 select cover_path into previous from public.esc_premium_profile_appearance where user_id=u;
 if (p_palette,p_cover,p_frame,p_texture)=('wine','none','none','plain') and p_path is null then
  delete from public.esc_premium_profile_appearance where user_id=u;
 else
  insert into public.esc_premium_profile_appearance(user_id,palette,cover,frame,texture,cover_path)
  values(u,p_palette,p_cover,p_frame,p_texture,p_path)
  on conflict(user_id) do update set palette=excluded.palette,cover=excluded.cover,frame=excluded.frame,
     texture=excluded.texture,cover_path=excluded.cover_path;
 end if;
 return case when previous is distinct from p_path then previous end;
end $$;

create function public.esc_profile_cover_access(p_name text,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and case p_action
 when 'upload' then p_name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\.jpg$')
   and exists(select 1 from public.esc_premium_memberships where user_id=auth.uid() and active_until>now())
 when 'delete' then p_name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\.jpg$')
   and not exists(select 1 from public.esc_premium_profile_appearance a where a.user_id=auth.uid() and a.cover_path=p_name)
 when 'read' then p_name ~ ('^'||auth.uid()::text||'/[0-9a-f-]{36}\.jpg$') or exists(
  select 1 from public.esc_premium_profile_appearance a
  join public.esc_premium_memberships m using(user_id)
  join public.esc_public_profiles p using(user_id)
  where a.cover_path=p_name and p.is_public and m.active_until>now())
 else false end
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('esc-profile-covers','esc-profile-covers',false,500000,array['image/jpeg']);
create policy premium_cover_read on storage.objects for select to authenticated using (
 bucket_id='esc-profile-covers' and public.esc_profile_cover_access(name,'read'));
create policy premium_cover_upload on storage.objects for insert to authenticated with check (
 bucket_id='esc-profile-covers' and public.esc_profile_cover_access(name,'upload'));
create policy premium_cover_cleanup on storage.objects for delete to authenticated using (
 bucket_id='esc-profile-covers' and public.esc_profile_cover_access(name,'delete'));
revoke all on function public.esc_profile_appearance(uuid),public.esc_profile_appearance_save(text,text,text,text,text),public.esc_profile_cover_access(text,text) from public,anon,authenticated;
grant execute on function public.esc_profile_appearance(uuid),public.esc_profile_appearance_save(text,text,text,text,text),public.esc_profile_cover_access(text,text) to authenticated;
commit;
