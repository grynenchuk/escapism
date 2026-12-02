begin;
create or replace function public.esc_group_chat_add_members(p_chat uuid,p_users uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();v_users uuid[];existing_count integer;begin
 if u is null then raise exception 'authentication required';end if;
 perform 1 from public.esc_group_chats c where c.id=p_chat and c.creator=u and exists(select 1 from public.esc_group_chat_members own where own.chat_id=c.id and own.user_id=u) for update;
 if not found then raise exception 'only the founder can add members';end if;
 select coalesce(array_agg(distinct x),'{}'::uuid[]) into v_users from unnest(coalesce(p_users,'{}'::uuid[])) x where x is not null and x<>u and not exists(select 1 from public.esc_group_chat_members m where m.chat_id=p_chat and m.user_id=x);
 if cardinality(v_users)=0 then raise exception 'no new members';end if;
 select count(*) into existing_count from public.esc_group_chat_members where chat_id=p_chat;
 if existing_count+cardinality(v_users)>30 then raise exception 'group full';end if;
 if exists(select 1 from unnest(v_users) x where not public.esc_can_message(x)) then raise exception 'a participant does not allow messages';end if;
 insert into public.esc_group_chat_members(chat_id,user_id) select p_chat,x from unnest(v_users) x;
 return cardinality(v_users);
end $$;
revoke all on function public.esc_group_chat_add_members(uuid,uuid[]) from public,anon;
grant execute on function public.esc_group_chat_add_members(uuid,uuid[]) to authenticated;
commit;
