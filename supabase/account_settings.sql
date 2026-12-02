-- Account privacy and private feedback; apply as one transaction.
begin;
create table public.esc_account_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 messages_from text not null default 'everyone' check(messages_from in ('everyone','friends','nobody')),
 updated_at timestamptz not null default now()
);
alter table public.esc_account_settings enable row level security;
revoke all on public.esc_account_settings from public,anon,authenticated;
create function public.esc_get_message_privacy() returns text language sql stable security definer set search_path='' as $$
 select coalesce((select messages_from from public.esc_account_settings where user_id=auth.uid()),'everyone') where auth.uid() is not null
$$;
create function public.esc_set_message_privacy(p_value text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_value is null or p_value not in ('everyone','friends','nobody') then raise exception 'invalid privacy setting'; end if;
 insert into public.esc_account_settings(user_id,messages_from) values(auth.uid(),p_value) on conflict(user_id) do update set messages_from=excluded.messages_from,updated_at=now();
end $$;
create function public.esc_can_message(p_recipient uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and p_recipient<>auth.uid()
 and exists(select 1 from public.esc_public_profiles p where p.user_id=auth.uid() and p.is_public)
 and exists(select 1 from public.esc_public_profiles p where p.user_id=p_recipient and p.is_public)
 and case coalesce((select messages_from from public.esc_account_settings s where s.user_id=p_recipient),'everyone')
 when 'everyone' then true when 'friends' then exists(select 1 from public.esc_friendships f where f.status='accepted' and ((f.requester=auth.uid() and f.addressee=p_recipient) or (f.addressee=auth.uid() and f.requester=p_recipient))) else false end,false)
$$;
revoke all on function public.esc_get_message_privacy(),public.esc_set_message_privacy(text),public.esc_can_message(uuid) from public,anon;
grant execute on function public.esc_get_message_privacy(),public.esc_set_message_privacy(text),public.esc_can_message(uuid) to authenticated;
alter policy message_send on public.esc_direct_messages with check (sender=(select auth.uid()) and read_at is null and public.esc_can_message(recipient));
create table public.esc_support_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('bug','idea')),
 body text not null check(char_length(trim(body)) between 1 and 3000),
 created_at timestamptz not null default now()
);
alter table public.esc_support_requests enable row level security;
revoke all on public.esc_support_requests from public,anon,authenticated;
create function public.esc_support_send(p_kind text,p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_kind is null or p_kind not in ('bug','idea') or p_body is null or char_length(trim(p_body)) not between 1 and 3000 then raise exception 'invalid request'; end if;
 if (select count(*) from public.esc_support_requests where user_id=auth.uid() and created_at>now()-interval '1 hour')>=5 then raise exception 'rate limit'; end if;
 insert into public.esc_support_requests(user_id,kind,body) values(auth.uid(),p_kind,trim(p_body));
end $$;
create function public.esc_support_inbox() returns table(id uuid,kind text,body text,created_at timestamptz,author_id uuid,alias text) language sql stable security definer set search_path='' as $$
 select r.id,r.kind,r.body,r.created_at,r.user_id,p.alias from public.esc_support_requests r left join public.esc_public_profiles p on p.user_id=r.user_id where auth.uid()='5cbbb5f9-52b7-45fc-997e-7579d2270c60'::uuid order by r.created_at desc limit 200
$$;
revoke all on function public.esc_support_send(text,text),public.esc_support_inbox() from public,anon;
grant execute on function public.esc_support_send(text,text),public.esc_support_inbox() to authenticated;
create function public.esc_my_sessions() returns table(device text,created_at timestamptz,last_seen timestamptz,is_current boolean) language sql stable security definer set search_path='' as $$
 select case when s.user_agent ilike '%android%' then 'Android' when s.user_agent ilike '%iphone%' then 'iPhone' when s.user_agent ilike '%ipad%' then 'iPad' when s.user_agent ilike '%windows%' then 'Windows' when s.user_agent ilike '%macintosh%' or s.user_agent ilike '%mac os%' then 'Mac' when s.user_agent ilike '%linux%' then 'Linux' else 'Пристрій не визначено' end,
 s.created_at,coalesce(s.refreshed_at at time zone 'UTC',s.updated_at,s.created_at), s.id::text=coalesce(auth.jwt()->>'session_id','')
 from auth.sessions s where s.user_id=auth.uid() and auth.uid() is not null order by coalesce(s.refreshed_at at time zone 'UTC',s.updated_at,s.created_at) desc limit 100
$$;
revoke all on function public.esc_my_sessions() from public,anon;
grant execute on function public.esc_my_sessions() to authenticated;
commit;
