begin;
create table if not exists public.esc_direct_message_likes(message_id uuid not null references public.esc_direct_messages(id) on delete cascade,user_id uuid not null references auth.users(id) on delete cascade,primary key(message_id,user_id));
create table if not exists public.esc_group_message_likes(message_id uuid not null references public.esc_group_chat_messages(id) on delete cascade,user_id uuid not null references auth.users(id) on delete cascade,primary key(message_id,user_id));
alter table public.esc_direct_message_likes enable row level security;
alter table public.esc_group_message_likes enable row level security;
revoke all on public.esc_direct_message_likes,public.esc_group_message_likes from public,anon,authenticated;
create or replace function public.esc_message_likes(p_kind text,p_chat uuid) returns table(message_id uuid,user_id uuid) language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'not authenticated';end if;
 if p_kind='group' then
  if not exists(select 1 from public.esc_group_chat_members gm where gm.chat_id=p_chat and gm.user_id=auth.uid()) then raise exception 'not a member';end if;
  return query select l.message_id,l.user_id from public.esc_group_message_likes l join public.esc_group_chat_messages m on m.id=l.message_id where m.chat_id=p_chat;
 elsif p_kind='direct' then
  if p_chat is null or p_chat=auth.uid() then raise exception 'invalid conversation';end if;
  return query select l.message_id,l.user_id from public.esc_direct_message_likes l join public.esc_visible_messages(p_chat,null,500) m on m.id=l.message_id;
 else raise exception 'invalid conversation';end if;
end $$;
create or replace function public.esc_message_like_set(p_kind text,p_chat uuid,p_message uuid,p_like boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_like is null then raise exception 'not authenticated';end if;
 if p_kind='group' then
  if not exists(select 1 from public.esc_group_chat_members gm where gm.chat_id=p_chat and gm.user_id=auth.uid()) or not exists(select 1 from public.esc_group_chat_messages where id=p_message and chat_id=p_chat) then raise exception 'message unavailable';end if;
  if p_like then insert into public.esc_group_message_likes(message_id,user_id) values(p_message,auth.uid()) on conflict do nothing;else delete from public.esc_group_message_likes where message_id=p_message and user_id=auth.uid();end if;
 elsif p_kind='direct' then
  if p_chat is null or p_chat=auth.uid() or not exists(select 1 from public.esc_visible_messages(p_chat,null,500) where id=p_message) then raise exception 'message unavailable';end if;
  if p_like then insert into public.esc_direct_message_likes(message_id,user_id) values(p_message,auth.uid()) on conflict do nothing;else delete from public.esc_direct_message_likes where message_id=p_message and user_id=auth.uid();end if;
 else raise exception 'invalid conversation';end if;
end $$;
revoke all on function public.esc_message_likes(text,uuid),public.esc_message_like_set(text,uuid,uuid,boolean) from public,anon;
grant execute on function public.esc_message_likes(text,uuid),public.esc_message_like_set(text,uuid,uuid,boolean) to authenticated;
commit;
