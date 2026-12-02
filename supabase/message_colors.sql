begin;
create table if not exists public.esc_message_colors(user_id uuid primary key references auth.users(id) on delete cascade,color text not null check(color in ('burgundy','olive','blue','violet','amber')));
alter table public.esc_message_colors enable row level security;
revoke all on public.esc_message_colors from public,anon,authenticated;
create or replace function public.esc_my_message_color() returns text language sql stable security definer set search_path='' as $$select coalesce((select color from public.esc_message_colors where user_id=auth.uid()),'burgundy') where auth.uid() is not null$$;
create or replace function public.esc_set_message_color(p_color text) returns void language plpgsql security definer set search_path='' as $$begin if auth.uid() is null or p_color not in ('burgundy','olive','blue','violet','amber') or p_color is null then raise exception 'invalid color';end if;insert into public.esc_message_colors(user_id,color) values(auth.uid(),p_color) on conflict(user_id) do update set color=excluded.color;end$$;
create or replace function public.esc_chat_message_colors(p_kind text,p_chat uuid) returns table(user_id uuid,color text) language plpgsql stable security definer set search_path='' as $$begin
 if auth.uid() is null then raise exception 'not authenticated';end if;
 if p_kind='group' then if not exists(select 1 from public.esc_group_chat_members gm where gm.chat_id=p_chat and gm.user_id=auth.uid()) then raise exception 'not a member';end if;return query select m.user_id,coalesce(c.color,'burgundy') from public.esc_group_chat_members m left join public.esc_message_colors c on c.user_id=m.user_id where m.chat_id=p_chat;
 elsif p_kind='direct' then if p_chat is null or p_chat=auth.uid() or not exists(select 1 from public.esc_direct_messages m where (m.sender=auth.uid() and m.recipient=p_chat) or (m.recipient=auth.uid() and m.sender=p_chat)) then raise exception 'conversation unavailable';end if;return query select v.uid,coalesce(c.color,'burgundy') from (values(auth.uid()),(p_chat)) v(uid) left join public.esc_message_colors c on c.user_id=v.uid;
 else raise exception 'invalid conversation';end if;end$$;
revoke all on function public.esc_my_message_color(),public.esc_set_message_color(text),public.esc_chat_message_colors(text,uuid) from public,anon;
grant execute on function public.esc_my_message_color(),public.esc_set_message_color(text),public.esc_chat_message_colors(text,uuid) to authenticated;
commit;
