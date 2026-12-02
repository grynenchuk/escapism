-- Group chat capabilities, stored privately and checked for every operation.
begin;
alter table public.esc_group_chats add column if not exists cover_path text;
alter table public.esc_group_chat_members add column if not exists pinned boolean not null default false;
alter table public.esc_group_chat_messages add column if not exists attachment_path text, add column if not exists attachment_name text, add column if not exists attachment_mime text, add column if not exists attachment_size integer;
create table if not exists public.esc_group_chat_pins (
 chat_id uuid not null references public.esc_group_chats(id) on delete cascade,
 message_id uuid not null references public.esc_group_chat_messages(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 shared boolean not null default false, pinned_at timestamptz not null default now(),
 primary key(chat_id,message_id,owner_id)
);
alter table public.esc_group_chat_pins enable row level security;
revoke all on public.esc_group_chat_pins from public,anon,authenticated;
create or replace function public.esc_group_chat_file_member(p_name text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.esc_group_chat_members m where m.user_id=auth.uid() and m.chat_id::text=split_part(p_name,'/',2))
$$;
revoke all on function public.esc_group_chat_file_member(text) from public,anon;
grant execute on function public.esc_group_chat_file_member(text) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('esc-group-chat-files','esc-group-chat-files',false,10485760,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','audio/mpeg','audio/mp4','audio/ogg','audio/webm','audio/wav','audio/x-wav','video/mp4','video/webm']) on conflict(id) do nothing;
create policy esc_group_file_insert on storage.objects for insert to authenticated with check(bucket_id='esc-group-chat-files' and (storage.foldername(name))[1]=auth.uid()::text and public.esc_group_chat_file_member(name));
create policy esc_group_file_select on storage.objects for select to authenticated using(bucket_id='esc-group-chat-files' and public.esc_group_chat_file_member(name));
create or replace function public.esc_group_chat_list_v2() returns table(id uuid,title text,created_at timestamptz,last_body text,last_sender uuid,last_at timestamptz,unread bigint,member_count bigint,creator uuid,cover_path text,pinned boolean) language sql stable security definer set search_path='' as $$
 select c.id,c.title,c.created_at,m.body,m.sender,m.created_at,(select count(*) from public.esc_group_chat_messages x where x.chat_id=c.id and x.sender<>auth.uid() and x.created_at>mine.last_read_at),(select count(*) from public.esc_group_chat_members x where x.chat_id=c.id),c.creator,c.cover_path,mine.pinned
 from public.esc_group_chat_members mine join public.esc_group_chats c on c.id=mine.chat_id left join lateral(select x.body,x.sender,x.created_at from public.esc_group_chat_messages x where x.chat_id=c.id order by x.created_at desc,x.id desc limit 1) m on true where mine.user_id=auth.uid() order by mine.pinned desc,coalesce(m.created_at,c.created_at) desc,c.id;
$$;
create or replace function public.esc_group_chat_history_v2(p_chat uuid,p_before timestamptz default null) returns table(id uuid,sender uuid,body text,created_at timestamptz,alias text,attachment_path text,attachment_name text,attachment_mime text,attachment_size integer) language sql stable security definer set search_path='' as $$
 select m.id,m.sender,m.body,m.created_at,case when p.is_public then coalesce(nullif(p.alias,''),p.name) else null end,m.attachment_path,m.attachment_name,m.attachment_mime,m.attachment_size from public.esc_group_chat_messages m left join public.esc_public_profiles p on p.user_id=m.sender where m.chat_id=p_chat and (p_before is null or m.created_at<p_before) and exists(select 1 from public.esc_group_chat_members own where own.chat_id=p_chat and own.user_id=auth.uid()) order by m.created_at desc,m.id desc limit 100;
$$;
create or replace function public.esc_group_chat_people_v2(p_chat uuid) returns table(user_id uuid,alias text,photo text,is_creator boolean) language sql stable security definer set search_path='' as $$
 select m.user_id,case when p.is_public then coalesce(nullif(p.alias,''),p.name) else null end,case when p.is_public then p.photo else null end,m.user_id=c.creator from public.esc_group_chat_members m join public.esc_group_chats c on c.id=m.chat_id left join public.esc_public_profiles p on p.user_id=m.user_id where m.chat_id=p_chat and exists(select 1 from public.esc_group_chat_members own where own.chat_id=p_chat and own.user_id=auth.uid()) order by (m.user_id=c.creator) desc,m.joined_at,m.user_id;
$$;
create or replace function public.esc_group_chat_send_v2(p_chat uuid,p_body text,p_path text default null,p_name text default null,p_mime text default null,p_size integer default null) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); mid uuid; meta jsonb;
begin
 if u is null or not exists(select 1 from public.esc_group_chat_members where chat_id=p_chat and user_id=u) then raise exception 'not a member'; end if;
 if length(trim(coalesce(p_body,''))) not between 1 and 4000 then raise exception 'invalid message'; end if;
 if p_path is not null then
  if p_path not like u::text||'/'||p_chat::text||'/%' or length(p_path)>200 or length(coalesce(p_name,'')) not between 1 and 160 or p_size is null or p_size not between 1 and 10485760 or p_mime is null or p_mime not in ('image/jpeg','image/png','image/webp','image/gif','application/pdf','text/plain','audio/mpeg','audio/mp4','audio/ogg','audio/webm','audio/wav','audio/x-wav','video/mp4','video/webm') then raise exception 'invalid attachment'; end if;
  select metadata into meta from storage.objects where bucket_id='esc-group-chat-files' and name=p_path;
  if meta is null or (meta->>'size')::bigint<>p_size or meta->>'mimetype'<>p_mime then raise exception 'file unavailable'; end if;
 elsif p_name is not null or p_mime is not null or p_size is not null then raise exception 'invalid attachment'; end if;
 insert into public.esc_group_chat_messages(chat_id,sender,body,attachment_path,attachment_name,attachment_mime,attachment_size) values(p_chat,u,trim(p_body),p_path,p_name,p_mime,p_size) returning id into mid;return mid;
end $$;
create or replace function public.esc_group_chat_cover(p_chat uuid,p_path text) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();meta jsonb;
begin
 if not exists(select 1 from public.esc_group_chats c join public.esc_group_chat_members m on m.chat_id=c.id and m.user_id=u where c.id=p_chat and c.creator=u) then raise exception 'founder only'; end if;
 if p_path is not null then
  if p_path not like u::text||'/'||p_chat::text||'/%' then raise exception 'invalid path';end if;
  select metadata into meta from storage.objects where bucket_id='esc-group-chat-files' and name=p_path;
  if meta is null or meta->>'mimetype' not in ('image/jpeg','image/png','image/webp','image/gif') then raise exception 'invalid image'; end if;
 end if;
 update public.esc_group_chats set cover_path=p_path where id=p_chat;
end $$;
create or replace function public.esc_group_chat_thread_pin(p_chat uuid,p_pin boolean) returns void language plpgsql security definer set search_path='' as $$
begin update public.esc_group_chat_members set pinned=coalesce(p_pin,false) where chat_id=p_chat and user_id=auth.uid();if not found then raise exception 'not a member';end if;end $$;
create or replace function public.esc_group_chat_pins_list(p_chat uuid) returns table(id uuid,body text,sender uuid,created_at timestamptz,pinned_at timestamptz,attachment_mime text,attachment_name text,attachment_path text,shared boolean,owner_id uuid) language sql stable security definer set search_path='' as $$
 select m.id,m.body,m.sender,m.created_at,p.pinned_at,m.attachment_mime,m.attachment_name,m.attachment_path,p.shared,p.owner_id from public.esc_group_chat_pins p join public.esc_group_chat_messages m on m.id=p.message_id and m.chat_id=p.chat_id where p.chat_id=p_chat and (p.shared or p.owner_id=auth.uid()) and exists(select 1 from public.esc_group_chat_members x where x.chat_id=p_chat and x.user_id=auth.uid()) order by p.pinned_at desc;
$$;
create or replace function public.esc_group_chat_pin_message(p_chat uuid,p_message uuid,p_pin boolean,p_shared boolean default false) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.esc_group_chat_members where chat_id=p_chat and user_id=u) or not exists(select 1 from public.esc_group_chat_messages where id=p_message and chat_id=p_chat) then raise exception 'not a member or missing message';end if;
 if p_pin then insert into public.esc_group_chat_pins(chat_id,message_id,owner_id,shared) values(p_chat,p_message,u,coalesce(p_shared,false)) on conflict(chat_id,message_id,owner_id) do update set shared=excluded.shared,pinned_at=now();
 else delete from public.esc_group_chat_pins where chat_id=p_chat and message_id=p_message and owner_id=u;end if;
end $$;
revoke all on function public.esc_group_chat_list_v2(),public.esc_group_chat_history_v2(uuid,timestamptz),public.esc_group_chat_people_v2(uuid),public.esc_group_chat_send_v2(uuid,text,text,text,text,integer),public.esc_group_chat_cover(uuid,text),public.esc_group_chat_thread_pin(uuid,boolean),public.esc_group_chat_pins_list(uuid),public.esc_group_chat_pin_message(uuid,uuid,boolean,boolean) from public,anon;
grant execute on function public.esc_group_chat_list_v2(),public.esc_group_chat_history_v2(uuid,timestamptz),public.esc_group_chat_people_v2(uuid),public.esc_group_chat_send_v2(uuid,text,text,text,text,integer),public.esc_group_chat_cover(uuid,text),public.esc_group_chat_thread_pin(uuid,boolean),public.esc_group_chat_pins_list(uuid),public.esc_group_chat_pin_message(uuid,uuid,boolean,boolean) to authenticated;
commit;
