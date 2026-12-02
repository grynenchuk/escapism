-- Private group chats. All access is mediated by member-checked RPCs.
begin;
create table if not exists public.esc_group_chats (
 id uuid primary key default gen_random_uuid(),
 title text not null check(char_length(trim(title)) between 1 and 80),
 creator uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table if not exists public.esc_group_chat_members (
 chat_id uuid not null references public.esc_group_chats(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(),
 last_read_at timestamptz not null default now(),
 primary key(chat_id,user_id)
);
create table if not exists public.esc_group_chat_messages (
 id uuid primary key default gen_random_uuid(),
 chat_id uuid not null references public.esc_group_chats(id) on delete cascade,
 sender uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(trim(body)) between 1 and 4000),
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists esc_group_chat_messages_order on public.esc_group_chat_messages(chat_id,created_at desc,id desc);
create index if not exists esc_group_chat_members_user on public.esc_group_chat_members(user_id,chat_id);
alter table public.esc_group_chats enable row level security;
alter table public.esc_group_chat_members enable row level security;
alter table public.esc_group_chat_messages enable row level security;
revoke all on public.esc_group_chats, public.esc_group_chat_members, public.esc_group_chat_messages from public,anon,authenticated;

create or replace function public.esc_create_group_chat(p_title text,p_users uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v_id uuid; v_users uuid[]; n integer;
begin
 if u is null or length(trim(coalesce(p_title,''))) not between 1 and 80 then raise exception 'invalid chat'; end if;
 select coalesce(array_agg(distinct x),'{}'::uuid[]) into v_users from unnest(coalesce(p_users,'{}'::uuid[])) x where x is not null and x<>u;
 n:=cardinality(v_users); if n<2 or n>29 then raise exception 'select between 2 and 29 people'; end if;
 if exists(select 1 from unnest(v_users) x where not public.esc_can_message(x)) then raise exception 'a participant does not allow messages'; end if;
 insert into public.esc_group_chats(title,creator) values(trim(p_title),u) returning id into v_id;
 insert into public.esc_group_chat_members(chat_id,user_id) select v_id,x from unnest(array_append(v_users,u)) x;
 return v_id;
end $$;
create or replace function public.esc_group_chat_list() returns table(id uuid,title text,created_at timestamptz,last_body text,last_sender uuid,last_at timestamptz,unread bigint,member_count bigint) language sql stable security definer set search_path='' as $$
 select c.id,c.title,c.created_at,m.body,m.sender,m.created_at,
  (select count(*) from public.esc_group_chat_messages unread where unread.chat_id=c.id and unread.sender<>auth.uid() and unread.created_at>mine.last_read_at),
  (select count(*) from public.esc_group_chat_members mm where mm.chat_id=c.id)
 from public.esc_group_chat_members mine join public.esc_group_chats c on c.id=mine.chat_id
 left join lateral(select x.body,x.sender,x.created_at from public.esc_group_chat_messages x where x.chat_id=c.id order by x.created_at desc,x.id desc limit 1) m on true
 where mine.user_id=auth.uid() order by coalesce(m.created_at,c.created_at) desc,c.id;
$$;
create or replace function public.esc_group_chat_history(p_chat uuid,p_before timestamptz default null) returns table(id uuid,sender uuid,body text,created_at timestamptz,alias text) language sql stable security definer set search_path='' as $$
 select m.id,m.sender,m.body,m.created_at,case when p.is_public then coalesce(nullif(p.alias,''),p.name) else null end
 from public.esc_group_chat_messages m left join public.esc_public_profiles p on p.user_id=m.sender
 where m.chat_id=p_chat and (p_before is null or m.created_at<p_before)
 and exists(select 1 from public.esc_group_chat_members member where member.chat_id=p_chat and member.user_id=auth.uid())
 order by m.created_at desc,m.id desc limit 100;
$$;
create or replace function public.esc_group_chat_people(p_chat uuid) returns table(user_id uuid,alias text,photo text) language sql stable security definer set search_path='' as $$
 select m.user_id,case when p.is_public then coalesce(nullif(p.alias,''),p.name) else null end,case when p.is_public then p.photo else null end
 from public.esc_group_chat_members m left join public.esc_public_profiles p on p.user_id=m.user_id
 where m.chat_id=p_chat and exists(select 1 from public.esc_group_chat_members own where own.chat_id=p_chat and own.user_id=auth.uid()) order by m.joined_at,m.user_id;
$$;
create or replace function public.esc_group_chat_send(p_chat uuid,p_body text) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); mid uuid;
begin
 if u is null or not exists(select 1 from public.esc_group_chat_members where chat_id=p_chat and user_id=u) then raise exception 'not a member'; end if;
 if length(trim(coalesce(p_body,''))) not between 1 and 4000 then raise exception 'invalid message'; end if;
 insert into public.esc_group_chat_messages(chat_id,sender,body) values(p_chat,u,trim(p_body)) returning id into mid;return mid;
end $$;
create or replace function public.esc_group_chat_read(p_chat uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 update public.esc_group_chat_members set last_read_at=clock_timestamp() where chat_id=p_chat and user_id=auth.uid();
 if not found then raise exception 'not a member'; end if;
 update public.esc_push_queue set delivered_at=now(),locked_until=null where recipient=auth.uid() and event_key like 'esc_group_message:'||p_chat::text||':%' and delivered_at is null;
end $$;
create or replace function public.esc_group_chat_leave(p_chat uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.esc_group_chat_members where chat_id=p_chat and user_id=auth.uid();
 if not found then raise exception 'not a member'; end if;
 update public.esc_push_queue set delivered_at=now(),locked_until=null where recipient=auth.uid() and event_key like 'esc_group_message:'||p_chat::text||':%' and delivered_at is null;
end $$;
create or replace function public.esc_group_chat_notify() returns trigger language plpgsql security definer set search_path='' as $$
declare msg text; title text;
begin
 select c.title into title from public.esc_group_chats c where c.id=new.chat_id;
 select coalesce(nullif(trim(p.alias),''),nullif(trim(p.name),''),'Автор') into msg from public.esc_public_profiles p where p.user_id=new.sender;
 insert into public.esc_push_queue(recipient,category,event_key,body,page)
 select m.user_id,'messages','esc_group_message:'||new.chat_id::text||':'||new.id::text||':'||m.user_id::text,left(coalesce(title,'Груповий чат')||' · '||coalesce(msg,'Автор')||': '||regexp_replace(regexp_replace(new.body,':esc_[0-9]{2}:','☺','g'),'[[:space:]]+',' ','g'),160),'messages'
 from public.esc_group_chat_members m where m.chat_id=new.chat_id and m.user_id<>new.sender and exists(select 1 from public.esc_push_devices d where d.user_id=m.user_id)
 on conflict(event_key) do nothing;
 return new;
exception when others then raise warning 'group message notification failed: %',sqlerrm;return new;
end $$;
create or replace trigger esc_group_chat_message_push after insert on public.esc_group_chat_messages for each row execute function public.esc_group_chat_notify();
revoke all on function public.esc_create_group_chat(text,uuid[]),public.esc_group_chat_list(),public.esc_group_chat_history(uuid,timestamptz),public.esc_group_chat_people(uuid),public.esc_group_chat_send(uuid,text),public.esc_group_chat_read(uuid),public.esc_group_chat_leave(uuid),public.esc_group_chat_notify() from public,anon,authenticated;
grant execute on function public.esc_create_group_chat(text,uuid[]),public.esc_group_chat_list(),public.esc_group_chat_history(uuid,timestamptz),public.esc_group_chat_people(uuid),public.esc_group_chat_send(uuid,text),public.esc_group_chat_read(uuid),public.esc_group_chat_leave(uuid) to authenticated;
commit;
