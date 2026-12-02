begin;
alter table public.esc_feedback_replies add column if not exists reply_to_id uuid;
alter table public.esc_feedback_replies add constraint esc_feedback_replies_id_feedback_unique unique(id,feedback_id);
alter table public.esc_feedback_replies add constraint esc_feedback_replies_same_thread_fk foreign key(reply_to_id,feedback_id) references public.esc_feedback_replies(id,feedback_id) on delete cascade;
create table public.esc_friendships (
 id uuid primary key default gen_random_uuid(),
 requester uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 addressee uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','accepted')),
 created_at timestamptz not null default now(),
 check(requester<>addressee)
);
create unique index esc_friendships_pair on public.esc_friendships (least(requester,addressee),greatest(requester,addressee));
alter table public.esc_friendships enable row level security;
revoke all on public.esc_friendships from anon,authenticated;
grant select,delete on public.esc_friendships to authenticated;
grant insert(requester,addressee) on public.esc_friendships to authenticated;
grant update(status) on public.esc_friendships to authenticated;
create policy friendship_read on public.esc_friendships for select to authenticated using ((select auth.uid()) in (requester,addressee));
create policy friendship_request on public.esc_friendships for insert to authenticated with check (requester=(select auth.uid()) and status='pending' and exists(select 1 from public.esc_public_profiles p where p.user_id=requester and p.is_public) and exists(select 1 from public.esc_public_profiles p where p.user_id=addressee and p.is_public));
create policy friendship_accept on public.esc_friendships for update to authenticated using (addressee=(select auth.uid()) and status='pending') with check (addressee=(select auth.uid()) and status='accepted');
create policy friendship_delete on public.esc_friendships for delete to authenticated using ((select auth.uid()) in (requester,addressee));
create table public.esc_direct_messages (
 id uuid primary key default gen_random_uuid(),
 sender uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 recipient uuid not null references public.esc_public_profiles(user_id) on delete cascade,
 body text not null check(char_length(trim(body)) between 1 and 4000),
 created_at timestamptz not null default now(),
 read_at timestamptz,
 check(sender<>recipient)
);
alter table public.esc_direct_messages enable row level security;
revoke all on public.esc_direct_messages from anon,authenticated;
grant select on public.esc_direct_messages to authenticated;
grant insert(sender,recipient,body) on public.esc_direct_messages to authenticated;
grant update(read_at) on public.esc_direct_messages to authenticated;
create policy message_read on public.esc_direct_messages for select to authenticated using ((select auth.uid()) in (sender,recipient));
create policy message_send on public.esc_direct_messages for insert to authenticated with check (sender=(select auth.uid()) and read_at is null and exists(select 1 from public.esc_public_profiles p where p.user_id=sender and p.is_public) and exists(select 1 from public.esc_public_profiles p where p.user_id=recipient and p.is_public));
create policy message_mark_read on public.esc_direct_messages for update to authenticated using (recipient=(select auth.uid())) with check (recipient=(select auth.uid()));
create index esc_message_sender on public.esc_direct_messages(sender,created_at desc);
create index esc_message_recipient on public.esc_direct_messages(recipient,created_at desc);
commit;
begin;
create or replace function public.esc_public_friend_count(author_id uuid) returns bigint language sql stable security definer set search_path='' as $$ select case when exists(select 1 from public.esc_public_profiles p where p.user_id=author_id and p.is_public) then (select count(*) from public.esc_friendships f where f.status='accepted' and (f.requester=author_id or f.addressee=author_id)) else null end $$;
revoke all on function public.esc_public_friend_count(uuid) from public,anon;
grant execute on function public.esc_public_friend_count(uuid) to authenticated;
commit;
