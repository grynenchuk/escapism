begin;
alter table public.esc_direct_messages add column if not exists reply_to_id uuid references public.esc_direct_messages(id) on delete set null;
alter table public.esc_group_chat_messages add column if not exists reply_to_id uuid references public.esc_group_chat_messages(id) on delete set null;
grant insert(reply_to_id) on public.esc_direct_messages to authenticated;
create or replace function public.esc_validate_direct_reply() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.reply_to_id is not null and not exists(select 1 from public.esc_direct_messages m where m.id=new.reply_to_id and ((m.sender=new.sender and m.recipient=new.recipient) or (m.sender=new.recipient and m.recipient=new.sender)) and m.created_at>coalesce((select p.cleared_before from public.esc_conversation_preferences p where p.user_id=new.sender and p.peer_id=new.recipient),'-infinity'::timestamptz)) then raise exception 'reply unavailable'; end if; return new;
end $$;
revoke all on function public.esc_validate_direct_reply() from public,anon,authenticated;
create or replace trigger esc_direct_reply_validation before insert on public.esc_direct_messages for each row execute function public.esc_validate_direct_reply();
create or replace function public.esc_group_chat_send_v3(p_chat uuid,p_body text,p_path text default null,p_name text default null,p_mime text default null,p_size integer default null,p_reply uuid default null) returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;begin
 if auth.uid() is null or not exists(select 1 from public.esc_group_chat_members where chat_id=p_chat and user_id=auth.uid()) then raise exception 'not a member'; end if;
 if p_reply is not null and not exists(select 1 from public.esc_group_chat_messages where id=p_reply and chat_id=p_chat) then raise exception 'reply unavailable'; end if;
 mid:=public.esc_group_chat_send_v2(p_chat,p_body,p_path,p_name,p_mime,p_size);
 if p_reply is not null then update public.esc_group_chat_messages set reply_to_id=p_reply where id=mid;end if;return mid;
end $$;
create or replace function public.esc_group_chat_history_v3(p_chat uuid,p_before timestamptz default null) returns table(id uuid,sender uuid,body text,created_at timestamptz,alias text,attachment_path text,attachment_name text,attachment_mime text,attachment_size integer,reply_to_id uuid) language sql stable security definer set search_path='' as $$
 select h.id,h.sender,h.body,h.created_at,h.alias,h.attachment_path,h.attachment_name,h.attachment_mime,h.attachment_size,m.reply_to_id from public.esc_group_chat_history_v2(p_chat,p_before) h join public.esc_group_chat_messages m on m.id=h.id and m.chat_id=p_chat
$$;
revoke all on function public.esc_group_chat_send_v3(uuid,text,text,text,text,integer,uuid),public.esc_group_chat_history_v3(uuid,timestamptz) from public,anon;
grant execute on function public.esc_group_chat_send_v3(uuid,text,text,text,text,integer,uuid),public.esc_group_chat_history_v3(uuid,timestamptz) to authenticated;
commit;
