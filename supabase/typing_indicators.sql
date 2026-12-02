-- Short-lived typing state; no message contents are stored.
begin;
create table if not exists public.esc_typing_state (
 kind text not null check(kind in ('direct','group')),
 conversation_key text not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null,
 primary key(kind,conversation_key,user_id)
);
alter table public.esc_typing_state enable row level security;
revoke all on public.esc_typing_state from public,anon,authenticated;
create or replace function public.esc_typing_key(p_kind text,p_id uuid) returns text language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or p_id is null then return null;end if;
 if p_kind='group' then
  if not exists(select 1 from public.esc_group_chat_members where chat_id=p_id and user_id=u) then return null;end if;
  return p_id::text;
 elsif p_kind='direct' and p_id<>u then
  return least(u,p_id)::text||':'||greatest(u,p_id)::text;
 end if;
 return null;
end $$;
create or replace function public.esc_typing_set(p_kind text,p_id uuid,p_active boolean) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();k text:=public.esc_typing_key(p_kind,p_id);
begin
 if k is null then raise exception 'invalid conversation';end if;
 if coalesce(p_active,false) then
  if p_kind='direct' and not public.esc_can_message(p_id) then raise exception 'messages unavailable';end if;
  insert into public.esc_typing_state(kind,conversation_key,user_id,expires_at) values(p_kind,k,u,now()+interval '8 seconds') on conflict(kind,conversation_key,user_id) do update set expires_at=excluded.expires_at;
 else update public.esc_typing_state set expires_at=now() where kind=p_kind and conversation_key=k and user_id=u;end if;
end $$;
create or replace function public.esc_typing_list(p_kind text,p_id uuid) returns table(user_id uuid,alias text) language sql stable security definer set search_path='' as $$
 select t.user_id,case when p.is_public then coalesce(nullif(trim(p.alias),''),nullif(trim(p.name),'')) else null end
 from public.esc_typing_state t left join public.esc_public_profiles p on p.user_id=t.user_id
 where t.kind=p_kind and t.conversation_key=public.esc_typing_key(p_kind,p_id) and t.user_id<>auth.uid() and t.expires_at>now()
 and (p_kind<>'group' or exists(select 1 from public.esc_group_chat_members m where m.chat_id=p_id and m.user_id=t.user_id));
$$;
revoke all on function public.esc_typing_key(text,uuid),public.esc_typing_set(text,uuid,boolean),public.esc_typing_list(text,uuid) from public,anon;
grant execute on function public.esc_typing_set(text,uuid,boolean),public.esc_typing_list(text,uuid) to authenticated;
commit;
